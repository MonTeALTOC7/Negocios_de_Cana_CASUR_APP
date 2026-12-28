/* Forma exacta de cada registro. Un paquete, o lo que llega del servicio, viene de afuera: lo que no calce se rechaza entero, antes de guardar.
   Vive en core/ para que la comprobación al abrir la app no dependa de que Cosecha ya esté preparada en el equipo. */
const str = v => typeof v === 'string' && v.length <= 400, text = v => str(v) && v !== '', opt = f => v => v === null || v === undefined || f(v), nn = v => typeof v === 'number' && Number.isFinite(v), re = r => v => typeof v === 'string' && r.test(v), day = re(/^\d{4}-\d{2}-\d{2}$/), iso = v => str(v) && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(v) && Number.isFinite(Date.parse(v)), season = re(/^\d{2}\/\d{2}$/);
const obj = v => !!v && typeof v === 'object' && !Array.isArray(v), list = f => v => Array.isArray(v) && v.every(f), dict = f => v => obj(v) && Object.values(v).every(f), flat = v => v === null || v === undefined || typeof v === 'boolean' || nn(v) || str(v), is = spec => v => obj(v) && Object.entries(spec).every(([k, f]) => f(v[k]));
const numbers = Object.fromEntries(['area', 'tch', 'tons', 'week', 'age'].map(k => [k, opt(nn)])), words = Object.fromEntries(['name', 'zone', 'variety', 'classification', 'category', 'front', 'sequence', 'cutType', 'condition'].map(k => [k, opt(str)]));
const row = {code: text, day: opt(day), ...numbers, ...words}, estimate = opt(is({area: opt(nn), tch: opt(nn), tons: opt(nn)}));
const PARTS = {maestro: is({...row, farm: text, lot: text, estimates: opt(dict(estimate))}), logistica: is(row), plan: is(row), montelimar: is(row)};
const ticket = is({guide: text, ts: re(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/), farm: text, lot: text, tons: nn, area: opt(nn), cut: opt(day), ...Object.fromEntries(['name', 'cage', 'truck', 'cutType', 'contractor'].map(k => [k, opt(str)]))});
const VALUE = {estado: v => ['final', 'cosecha'].includes(v), area: v => nn(v) && v > 0 && v <= 1e5, aptitud: v => ['incluir', 'excluir'].includes(v), division: v => v === 'separados', tramo: v => nn(v) && v > 0 && v <= 1e5, alias: text, bloque: is({name: str, lots: list(text), mixed: opt(v => typeof v === 'boolean')}), deshacer: v => typeof v === 'boolean', boleto: v => v === 'excluir'};
const file = {id: text, fileName: str, sha256: opt(str), loadedAt: iso, device: opt(str), zafra: season};
/** ¿El registro tiene la forma exacta de su clase? Vale igual para un paquete y para lo que llega al sincronizar. */
export const valid = (store, record) => Object.hasOwn(shape, store) && shape[store](record);
export const shape = {
  sources: is({...file, start: opt(day), parts: v => obj(v) && Object.entries(v).every(([k, rows]) => Object.hasOwn(PARTS, k) && list(PARTS[k])(rows))}),
  loads: is({...file, cut: is({date: day, incomplete: opt(v => typeof v === 'boolean'), confirmedAt: opt(iso)}), scope: v => ['completo', 'parcial'].includes(v), farms: opt(list(text)), counts: dict(nn), seen: opt(dict(v => typeof v === 'string' && /^(=[^ ]+|\d{1,15}(\+\d{1,6})?)( (=[^ ]+|\d{1,15}(\+\d{1,6})?))*$/.test(v))), absent: opt(list(text)), first: opt(str), last: opt(str), tons: opt(nn), tickets: list(ticket)}),
  decisions: d => is({id: text, type: text, target: text, at: iso, device: opt(str), zafra: opt(season), data: opt(dict(flat)), prev: opt(v => text(v) || (list(text)(v) && v.length <= 50))})(d) && Object.hasOwn(VALUE, d.type) && opt(VALUE[d.type])(d.value),
};
