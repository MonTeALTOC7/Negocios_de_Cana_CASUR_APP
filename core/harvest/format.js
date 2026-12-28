/* Formatos y fechas de la cosecha. Toda fecha operativa es una fecha civil «AAAA-MM-DD»: nunca pasa por la zona horaria. */
const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const DAY = /^(\d{4})-(\d{2})-(\d{2})/, pad = n => String(n).padStart(2, '0');
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
const nf = new Map();
/** Número con decimales fijos; vacío («—») si falta. Un cero real se escribe como cero. */
export function num(v, digits = 2) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
  if (!nf.has(digits)) nf.set(digits, new Intl.NumberFormat('en-US', {minimumFractionDigits: digits, maximumFractionDigits: digits}));
  const s = nf.get(digits).format(v); return /^-0(\.0*)?$/.test(s) ? s.slice(1) : s;
}
export const signed = (v, digits = 2) => typeof v === 'number' && Number.isFinite(v) ? (v > 0 ? '+' : '') + num(v, digits) : '—';
export const pct = (v, digits = 1) => typeof v === 'number' && Number.isFinite(v) ? num(v * 100, digits) + ' %' : '—';
/** «24-Dic-2026». */
export const date = v => { const m = DAY.exec(String(v || '')); return m ? `${m[3]}-${MONTHS[+m[2] - 1]}-${m[1]}` : '—'; };
/** «24-Dic-2026 20:27» (la hora tal como viene en el reporte). */
export const dateTime = v => { const t = /T(\d{2}:\d{2})/.exec(String(v || '')); return t ? `${date(v)} ${t[1]}` : date(v); };
/** Ingreso de caña: su día y la hora de la báscula. Un reporte sin hora se guarda como 00:00: se muestra solo el día, sin inventar una hora. */
export const arrival = v => { const t = /T(\d{2}:\d{2})/.exec(String(v || ''))?.[1]; return {day: date(v), hour: t && t !== '00:00' ? t + ' h' : ''}; };
/** «27-Dic-2026 04:35 h». */
export const arrivalText = v => { const a = arrival(v); return a.hour ? `${a.day} ${a.hour}` : a.day; };
export const toDays = v => { const m = DAY.exec(String(v || '')); return m ? Date.UTC(+m[1], m[2] - 1, +m[3]) / 864e5 : NaN; };
export const fromDays = n => { const d = new Date(n * 864e5); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
export const addDays = (v, n) => fromDays(toDays(v) + n);
/** Días de calendario entre dos fechas civiles (b − a). */
export const daysBetween = (a, b) => toDays(b) - toDays(a);
/** Fecha civil de Managua de un instante (hoy, por omisión). */
export const civil = (d = new Date()) => new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Managua', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date(d));
/** Instante ISO → «25-Dic-2026 14:05» en hora de Managua. */
export const moment = iso => { if (!iso) return '—'; const p = new Intl.DateTimeFormat('en-GB', {timeZone: 'America/Managua', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).format(new Date(iso)); return `${date(civil(iso))} ${p}`; };
/** Zafra de una fecha: de noviembre a octubre. */
export const zafraOf = v => { const m = DAY.exec(String(v || '')); if (!m) return null; const y = +m[1] - (+m[2] >= 11 ? 0 : 1); return `${pad(y % 100)}/${pad((y + 1) % 100)}`; };
export const plural = (n, one, many = one + 's') => `${num(n, 0)} ${n === 1 ? one : many}`;
/** Una fecha con día, o solo su mes si el archivo no trae el día: «Diciembre 2026». */
export const dayOrMonth = v => /^\d{4}-\d{2}$/.test(v || '') ? `${['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'][Number(v.slice(5)) - 1]} ${v.slice(0, 4)}` : date(v);
