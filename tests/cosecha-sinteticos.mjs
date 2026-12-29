/* Datos inventados para probar Cosecha: ninguna finca, lote, guía ni tonelada es real. Repite las formas de los archivos de trabajo. */
const serial = (day, hm = '00:00') => { const [h, m] = hm.split(':').map(Number); return Date.parse(day + 'T00:00:00Z') / 864e5 + 25569 + (h * 60 + m) / 1440; };
export const FARMS = {801: 'Finca Prueba Uno', 802: 'Finca Prueba Dos', 803: 'Finca Prueba Tres', 811: 'Finca Prueba Sur', 821: 'Finca Prueba Centro', 831: 'Finca Prueba Norte', 880: 'Ingenio Vecino'};
const HEAD = [null, 'Cod. Hacienda', 'Nombre Hacienda', 'Ste', 'Area Ha', 'Variedad', 'Nombre Destino del Cultivo', 'HACIENDA', 'ZONA', 'HHHSSS', 'Area Oct', 'TCH-Oct', 'Toneladas Oct', 'Diciembre Area', 'Diciembre TCH', 'Toneladas Dic', 'Clasificacion Dic', 'Frente', 'Semana', 'Fecha_Media_Corte 26-27', 'Edad_Media_Corte 26-27', 'Tipo de Corte', 'Condicion Corte'];
const START = '2026-12-21', mid = w => serial(START) + (w - 1) * 7 + 3;
// [hacienda, Ste, código, área oct, tch oct, área dic, tch dic, clasificación, frente, semana, zona si no es de productores]
export const LOTS = [
  [801, '01', 80101, 10, 60, 10, 50, 'Molienda', 'F1', 1], [801, '02', 80102, 20, 70, 18, 65, 'Molienda', 'F1', 1], [801, '09', 80109, 9, 70, 6, 55, 'Molienda', 'F1', 7], [801, '09', '80109A', 0, 0, 3, 40, 'Molienda', null, null],
  [802, '01', 80201, 12.37, 55, 12.37, 50, 'Molienda', 'F2', 11], [802, '02', 80202, 6, 40, 6, 0, 'No Apta para Cosecha', 'F2', 5], [802, '03', 80203, 4, 45, 4, '-', 'No Apta para Cosecha', 'F2', 5], [802, '04', 80204, 5, 40, 5, '-', 'Sin Caña', null, null],
  [803, '01', 80301, 3, 30, 3, 0, 'Molienda', 'F2', 2], [803, '02A', '80302A', 12, 55, 12, 60, 'Molienda', 'F3', 1]];
const lotRow = ([f, s, c, ao, to, ad, td, cl, fr, w, zone = '5-Productores']) => [null, f, FARMS[f], s, ad, 'CP PRUEBA', 'Molienda', `${FARMS[f]} (CODIGO: ${f})`, zone, c, ao, to, to === '-' ? null : ao * to, ad, td, td === '-' || !td ? null : ad * td, cl, fr, w, w ? mid(w) : null, 12.1, 'CORTE MECANICO', 'Verde'];
export const operativo = (lots = LOTS) => [{name: 'Cronologico', rows: [[null, 'DETALLE'], [null, null, null, null, 99], HEAD, ...lots.map(lotRow)]},
  {name: 'env_WhatsApp', rows: [['Elegí el productor'], ['Productor', 'X']]},
  {name: 'Logistica Zafra26-27', rows: [[null, null, 'Inicio Zafra:', serial(START)], ['Hda_lote', 'Hacienda', 'Zona', 'Variedad', 'Area Ha', 'TCH', 'Toneladas', 'Cap_tDia_Frente', 'Frente', 'Semana', 'Secuencia', 'Fecha_Media_Corte 26-27', 'Edad_Media_Corte 26-27', 'Tipo de Corte', 'Condicion Corte', 'Clasificacion'],
    ...PLAN.filter(p => p[1] !== 'Caña Intercambio').map(p => logistic(p)), logistic([80201, 'CASUR', 9.91499999998, 60, 147.3, 'F2', 11]), [null, null, null, null, null, null, null, null, null, null, null, serial('2027-02-18')]]}];
// [lote, categoría, área, tch, toneladas, frente, semana, zona si no es de productores]
const PLAN = [[80101, 'CASUR', 10, 65, 650, 'F1', 1], [80102, 'CASUR', 20, 75, 1500, 'F1', 1], [80109, 'CASUR', 9, 62, 558, 'F1', 7], [80201, 'CASUR', 9.91499999998, 60, 594.9, 'F2', 11], [80202, 'CASUR', 6, 42, 252, 'F2', 5], [80203, 'CASUR', 4, 47, 188, 'F2', 5],
  [80301, 'CASUR', 3, 30, 90, 'F2', 2], ['80302A', 'CASUR', 12, 57, 684, 'F3', 1], [80305, 'CASUR', 9, 80, 720, 'F3', 2], [88001, 'Caña Intercambio', 11, 90, 990, 'F4', 3]];
const nameOf = c => FARMS[String(c).slice(0, 3)], logistic = ([c, , a, t, q, fr, w]) => [c, nameOf(c), '5-Productores', 'CP PRUEBA', a, t, q, 100, fr, w, fr + '.1', mid(w), 12.1, 'CORTE MECANICO', 'Verde', 'Molienda'];
export const plan = (rows = PLAN) => [{name: 'Plan de cosecha', rows: [['Plan de cosecha · zafra 26/27'], ['Generado para pruebas'], [], ['Semana', 'Fecha media de corte', 'Frente', 'Secuencia', 'Lote', 'Hacienda', 'Zona', 'Categoría', 'Variedad', 'Área (ha)', 'TCH plan', 'Toneladas plan', 'Tipo de corte', 'Condición', 'Edad al corte (meses)', 'Cosechado'],
    ...rows.map(([c, cat, a, t, q, fr, w, zone = '5-Productores']) => [w, mid(w), fr, fr + '.1', String(c), nameOf(c), zone, cat, 'CP PRUEBA', Math.round(a * 100) / 100, Math.round(t), q, 'Mecánico', 'Verde', 12.1, null])]},
  {name: 'Frentes', rows: [['Plan por frente'], [], [], ['Frente', 'Capacidad (t/día)', 'Lotes', 'Área (ha)', 'Toneladas total'], ['Frente 1', 200, 3, 39, 2708]]},
  {name: 'Montelimar', rows: [['Lotes que cosecha Montelimar (no CASUR)'], [], [], ['Lote', 'Hacienda', 'Zona', 'Área (ha)', 'Fecha programada', 'Toneladas estimadas', 'Cosechado'], ['80310', FARMS[803], '3-Norte', 5, serial('2027-01-19'), 400, null]]}];
/** Boleto: [guía, día, hora, hacienda, Ste, jaula, toneladas] */
export const TICKETS = [
  [5001, '2026-12-20', '08:10', '801', '01', 'JCPRU01', 30], [5002, '2026-12-20', '08:10', '801', '01', 'JCPRU01', 5], [5003, '2026-12-21', '09:00', '801', '01', 'JCPRU02', 28.5],
  [5004, '2026-12-22', '10:15', '801', '02', 'JCPRU01', 31.25], [5005, '2026-12-22', '11:00', '801', '02', 'CBPRU9', 2.4], [5006, '2026-12-24', '06:40', '803', '02A', 'JCPRU03', 29], [5007, '2026-12-24', '18:05', '803', '02A', 'JCPRU02', 27]];
const TH = ['Fch.Entr', 'Hr.Entr', 'Fecha de Movimiento', 'Tipo de Corte', 'Nombre T. Corte', 'Fecha de Corte', 'Nombre Contratista', 'Hda', 'Nombre Hda', 'Ste', 'area', 'Equipo', 'Op. Tractor', 'Nombre Op.Tractor', 'Nro.Guías', 'Nro.Vag/Can', 'Tiempo Transp', 'Ton.Cana'];
export const bascula = (tickets = TICKETS, {pivot = true, pivotOff = 0} = {}) => [
  ...(pivot ? [{name: 'TD', rows: [['Tabla dinámica'], [], ['Hda', 'Nombre Hda', 'Ste', 'Nro.Guías', 'Nro.Vag/Can', 'Suma de Ton.Cana'], ...tickets.map(([g, , , h, s, j, t], i) => [h, FARMS[h], s, g, j, t + (i ? 0 : pivotOff)]), ['Total general', null, null, null, null, 1]]}] : []),
  {name: 'REPORTE', rows: [TH, ...tickets.map(([g, d, hm, h, s, j, t]) => [d ? serial(d, hm) : null, hm, d ? serial(d) : null, '7', 'Mecanico Verde', d ? serial(d) : null, 'CONTRATISTA PRUEBA', h, FARMS[h] || 'Finca Desconocida', s, 9.99, 'EQPRU1', '1-0', 'OPERADOR INVENTADO', g, j, 0, t])]}];
const detail = (f, lot, area, tch, best, zona = '5-Productores', use = 'Molienda') => ({code: String(f), suerte: lot, codLote: f + lot, name: FARMS[f], zona, tenencia: zona === '5-Productores' ? 'Productor' : 'Propio', area, inventoryArea: area, variedad: 'CP PRUEBA', tipoRiego: 'Gravedad', corte: '3', destino: use, estado: use, operationalState: use, classification: use, sourcePresence: 'present', fSiembra: '2020-05-01', fUltCte: '2026-01-10', tch: 61, forecast: {season: '26/27', tch, tons: area * tch}, forecastOptimistic: best === null ? null : {season: '26/27', tch: best, tons: area * best, source: {file: 'Inventado', sheet: 'AFORO', row: 1}}, dataVersion: 'prueba.1'});
/** Maestro publicado inventado, con la estructura de cronologico.json. El optimista de cada lote es su octubre más 4 TCH: no coincide con el plan ni con diciembre. */
export function cronologico() {
  const add = (f, lot, area, tch) => detail(f, lot, area, tch, tch + 4);
  const rows = {801: [['01', 10, 60], ['02', 20, 70], ['09', 9, 70]], 802: [['01', 12.37, 55], ['02', 6, 40], ['03', 4, 45], ['04', 5, 40]], 803: [['01', 3, 30], ['02A', 12, 55], ['05', 9, 70], ['10', 5, 80]]};
  return {meta: {dataVersion: 'prueba.1', generated: '2026-10-26', estimateSeason: '26/27', tchEst2627EffectiveDate: '2026-10-25', source: 'Inventado', operationalContract: 1}, producers: Object.entries(rows).map(([f, l]) => ({code: f, name: FARMS[f], zone: '5-Productores', details: l.map(x => add(f, ...x))}))};
}
/** Los lotes de las zonas 1, 2 y 3 del escenario de cuatro zonas: [hacienda, Ste, zona, ha, TCH octubre, TCH optimista, TCH plan, frente, semana, destino].
    Las tres cifras de un lote son siempre distintas: una fuente tomada por otra cambia el total. `null`: esa fuente no trae el lote.
      811|02 y 831|02  tienen aforo y el plan no los programa          811|09  está en el plan y no es de molienda: no tiene estimado oficial
      821|01           el plan promete menos que octubre               821|02  el optimista es menor que octubre */
export const ZONAS = [
  [811, '01', '1-Sur', 10, 71, 77, 74, 'F1', 1], [811, '02', '1-Sur', 5, 40, 44, null], [811, '09', '1-Sur', 1.5, 63, null, 60, 'F4', 4, 'Investigación'],
  [821, '01', '2-Centro', 8, 62, 68, 59, 'F2', 2], [821, '02', '2-Centro', 4, 90, 88, 91, 'F2', 3],
  [831, '01', '3-Norte', 12, 83, 89, 80, 'F3', 5], [831, '02', '3-Norte', 6, 45, 49, null]];
/**
 * Escenario de cuatro zonas: los productores de siempre (801 a 803, zona 5) más tres fincas de las zonas 1, 2 y 3. Diciembre trae solo productores.
 * La caña de intercambio (88001: 11 ha, 990 t) está en el plan y en ninguna otra fuente. `exchange`: la zona que le pone el archivo, que no la vuelve de esa zona.
 * `trap`: el archivo de diciembre trae además un lote de la zona 3, con cifras propias. Devuelve el Maestro y las hojas de los dos Excel.
 */
export function cuatroZonas({exchange = 'Vecina', trap = false} = {}) {
  const maestro = cronologico(), farms = new Map(); for (const [f, lot, zone, ha, oct, best, , , , use] of ZONAS) { if (!farms.has(f)) farms.set(f, {code: String(f), name: FARMS[f], zone, details: []}); farms.get(f).details.push(detail(f, lot, ha, oct, best, zone, use)); }
  maestro.producers.push(...farms.values());
  const rows = PLAN.map(p => p[1] === 'Caña Intercambio' ? [...p, exchange] : p).concat(ZONAS.filter(z => z[6] !== null).map(([f, lot, zone, ha, , , tch, fr, w]) => [f + lot, 'CASUR', ha, tch, ha * tch, fr, w, zone]));
  return {maestro, plan: plan(rows), operativo: operativo(trap ? [...LOTS, [831, '01', 83101, 12, 83, 12, 33, 'Molienda', 'F3', 5, '3-Norte']] : LOTS)};
}
/** Báscula del mismo escenario: los boletos de productores más uno por zona (35.50, 24.80 y 27.10 t; el del norte, de un lote fuera del plan), uno de intercambio (12 t) y uno sin conciliar (9.30 t). */
export const TICKETS_ZONAS = [...TICKETS, [5101, '2026-12-22', '08:00', '811', '01', 'JCPRU11', 35.5], [5102, '2026-12-22', '09:00', '821', '01', 'JCPRU12', 24.8], [5103, '2026-12-23', '10:00', '831', '02', 'JCPRU13', 27.1], [5104, '2026-12-23', '11:00', '880', '01', 'JCPRU14', 12], [5105, '2026-12-24', '12:00', '811', '77', 'JCPRU15', 9.3]];
export const toXlsx = (sheets, XLSX) => { const wb = XLSX.utils.book_new(); for (const s of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s.rows), s.name); return XLSX.write(wb, {type: 'buffer', bookType: 'xlsx'}); };
