/* Fechas OPERATIVAS de Visitas (1.6.3): siempre la fecha y hora civil de Nicaragua (America/Managua), sea cual sea la
   zona horaria del dispositivo. Corrige el uso de `toISOString().slice(0, 10)` (fecha UTC): después de las 6:00 p. m.
   de Managua la fecha UTC ya es la del día siguiente, y reservas, entregas, agendas e informes quedaban un día adelante.
   - Las marcas de tiempo técnicas (createdAt, updatedAt, observedAt…) se siguen guardando en ISO UTC: no cambian.
   - Lo que es una FECHA de negocio (fecha de reserva, de entrega, «hoy», rangos de informes) se calcula aquí.
   - Los registros existentes no se reescriben. Sin dependencias: lo usan la interfaz, las reglas y las pruebas. */
export const TZ = 'America/Managua';
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const partsFmt = new Intl.DateTimeFormat('en-US', {timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'});
const toDate = v => { if (v === null || v === undefined || v === '') return null; const d = v instanceof Date ? v : new Date(DAY_RE.test(v) ? v + 'T12:00:00Z' : v); return isNaN(d) ? null : d; };
/** Partes de la fecha y hora civil de Managua de un instante. */
export function civilParts(v = new Date()) {
  const d = toDate(v); if (!d) return null;
  const p = Object.fromEntries(partsFmt.formatToParts(d).filter(x => x.type !== 'literal').map(x => [x.type, Number(x.value)]));
  return {year: p.year, month: p.month, day: p.day, hour: p.hour === 24 ? 0 : p.hour, minute: p.minute, second: p.second};
}
const pad = n => String(n).padStart(2, '0');
/** Fecha civil de Managua «AAAA-MM-DD». Una fecha ya civil («AAAA-MM-DD») se devuelve tal cual. */
export function civilDate(v = new Date()) {
  if (typeof v === 'string' && DAY_RE.test(v)) return v;
  const p = civilParts(v); return p ? `${p.year}-${pad(p.month)}-${pad(p.day)}` : '';
}
export const civilToday = (now = new Date()) => civilDate(now);
/** Suma días a una fecha civil (sin pasar por la zona del dispositivo). */
export const civilAddDays = (day, n) => new Date(Date.parse(civilDate(day) + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
/** Valor para <input type="datetime-local"> con la hora civil de Managua. */
export function civilInput(v = new Date()) { const p = civilParts(v) || civilParts(new Date()); return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`; }
/** Diferencia (minutos) entre la hora civil de Managua y UTC en ese instante (−360: Nicaragua no usa horario de verano). */
const offsetMin = d => { const p = civilParts(d); return (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(d.getTime() / 1000) * 1000) / 60000; };
/** «AAAA-MM-DDTHH:mm» leído como hora civil de Managua → instante ISO UTC. */
export function fromCivilInput(s) {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/); if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]), off = offsetMin(new Date(guess));
  return new Date(guess - off * 60000).toISOString();
}
/** Inicio (00:00 de Managua) del día civil, como instante ISO. */
export const civilDayStart = day => fromCivilInput(civilDate(day) + 'T00:00');
/** Mismo día civil de Managua. */
export const sameCivilDay = (a, b) => !!a && !!b && civilDate(a) === civilDate(b);
