/* Datos inventados para probar Cosecha: ninguna finca, lote, guía ni tonelada es real. Repite las formas de los archivos de trabajo. */
const serial = (day, hm = '00:00') => { const [h, m] = hm.split(':').map(Number); return Date.parse(day + 'T00:00:00Z') / 864e5 + 25569 + (h * 60 + m) / 1440; };
export const FARMS = {801: 'Finca Prueba Uno', 802: 'Finca Prueba Dos', 803: 'Finca Prueba Tres', 880: 'Ingenio Vecino'};
const HEAD = [null, 'Cod. Hacienda', 'Nombre Hacienda', 'Ste', 'Area Ha', 'Variedad', 'Nombre Destino del Cultivo', 'HACIENDA', 'ZONA', 'HHHSSS', 'Area Oct', 'TCH-Oct', 'Toneladas Oct', 'Diciembre Area', 'Diciembre TCH', 'Toneladas Dic', 'Clasificacion Dic', 'Frente', 'Semana', 'Fecha_Media_Corte 26-27', 'Edad_Media_Corte 26-27', 'Tipo de Corte', 'Condicion Corte'];
const START = '2026-12-21', mid = w => serial(START) + (w - 1) * 7 + 3;
// [hacienda, Ste, código, área oct, tch oct, área dic, tch dic, clasificación, frente, semana]
export const LOTS = [
  [801, '01', 80101, 10, 60, 10, 50, 'Molienda', 'F1', 1], [801, '02', 80102, 20, 70, 18, 65, 'Molienda', 'F1', 1], [801, '09', 80109, 9, 70, 6, 55, 'Molienda', 'F1', 7], [801, '09', '80109A', 0, 0, 3, 40, 'Molienda', null, null],
  [802, '01', 80201, 12.37, 55, 12.37, 50, 'Molienda', 'F2', 11], [802, '02', 80202, 6, 40, 6, 0, 'No Apta para Cosecha', 'F2', 5], [802, '03', 80203, 4, 45, 4, '-', 'No Apta para Cosecha', 'F2', 5], [802, '04', 80204, 5, 40, 5, '-', 'Sin Caña', null, null],
  [803, '01', 80301, 3, 30, 3, 0, 'Molienda', 'F2', 2], [803, '02A', '80302A', 12, 55, 12, 60, 'Molienda', 'F3', 1]];
const lotRow = ([f, s, c, ao, to, ad, td, cl, fr, w]) => [null, f, FARMS[f], s, ad, 'CP PRUEBA', 'Molienda', `${FARMS[f]} (CODIGO: ${f})`, '5-Productores', c, ao, to, to === '-' ? null : ao * to, ad, td, td === '-' || !td ? null : ad * td, cl, fr, w, w ? mid(w) : null, 12.1, 'CORTE MECANICO', 'Verde'];
export const operativo = (lots = LOTS) => [{name: 'Cronologico', rows: [[null, 'DETALLE'], [null, null, null, null, 99], HEAD, ...lots.map(lotRow)]},
  {name: 'env_WhatsApp', rows: [['Elegí el productor'], ['Productor', 'X']]},
  {name: 'Logistica Zafra26-27', rows: [[null, null, 'Inicio Zafra:', serial(START)], ['Hda_lote', 'Hacienda', 'Zona', 'Variedad', 'Area Ha', 'TCH', 'Toneladas', 'Cap_tDia_Frente', 'Frente', 'Semana', 'Secuencia', 'Fecha_Media_Corte 26-27', 'Edad_Media_Corte 26-27', 'Tipo de Corte', 'Condicion Corte', 'Clasificacion'],
    ...PLAN.filter(p => p[1] !== 'Caña Intercambio').map(p => logistic(p)), logistic([80201, 'CASUR', 9.91499999998, 60, 147.3, 'F2', 11]), [null, null, null, null, null, null, null, null, null, null, null, serial('2027-02-18')]]}];
// [lote, categoría, área, tch, toneladas, frente, semana]
const PLAN = [[80101, 'CASUR', 10, 65, 650, 'F1', 1], [80102, 'CASUR', 20, 75, 1500, 'F1', 1], [80109, 'CASUR', 9, 62, 558, 'F1', 7], [80201, 'CASUR', 9.91499999998, 60, 594.9, 'F2', 11], [80202, 'CASUR', 6, 42, 252, 'F2', 5], [80203, 'CASUR', 4, 47, 188, 'F2', 5],
  [80301, 'CASUR', 3, 30, 90, 'F2', 2], ['80302A', 'CASUR', 12, 57, 684, 'F3', 1], [80305, 'CASUR', 9, 80, 720, 'F3', 2], [88001, 'Caña Intercambio', 11, 90, 990, 'F4', 3]];
const nameOf = c => FARMS[String(c).slice(0, 3)], logistic = ([c, , a, t, q, fr, w]) => [c, nameOf(c), '5-Productores', 'CP PRUEBA', a, t, q, 100, fr, w, fr + '.1', mid(w), 12.1, 'CORTE MECANICO', 'Verde', 'Molienda'];
export const plan = () => [{name: 'Plan de cosecha', rows: [['Plan de cosecha · zafra 26/27'], ['Generado para pruebas'], [], ['Semana', 'Fecha media de corte', 'Frente', 'Secuencia', 'Lote', 'Hacienda', 'Zona', 'Categoría', 'Variedad', 'Área (ha)', 'TCH plan', 'Toneladas plan', 'Tipo de corte', 'Condición', 'Edad al corte (meses)', 'Cosechado'],
    ...PLAN.map(([c, cat, a, t, q, fr, w]) => [w, mid(w), fr, fr + '.1', String(c), nameOf(c), '5-Productores', cat, 'CP PRUEBA', Math.round(a * 100) / 100, Math.round(t), q, 'Mecánico', 'Verde', 12.1, null])]},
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
/** Maestro publicado inventado, con la estructura de cronologico.json. */
export function cronologico() {
  const add = (f, lot, area, tch) => ({code: String(f), suerte: lot, codLote: f + lot, name: FARMS[f], zona: '5-Productores', tenencia: 'Productor', area, inventoryArea: area, variedad: 'CP PRUEBA', tipoRiego: 'Gravedad', corte: '3', destino: 'Molienda', estado: 'Molienda', operationalState: 'Molienda', classification: 'Molienda', sourcePresence: 'present', fSiembra: '2020-05-01', fUltCte: '2026-01-10', tch: 61, forecast: {season: '26/27', tch, tons: area * tch}, dataVersion: 'prueba.1'});
  const rows = {801: [['01', 10, 60], ['02', 20, 70], ['09', 9, 70]], 802: [['01', 12.37, 55], ['02', 6, 40], ['03', 4, 45], ['04', 5, 40]], 803: [['01', 3, 30], ['02A', 12, 55], ['05', 9, 70], ['10', 5, 80]]};
  return {meta: {dataVersion: 'prueba.1', generated: '2026-10-26', estimateSeason: '26/27', tchEst2627EffectiveDate: '2026-10-25', source: 'Inventado', operationalContract: 1}, producers: Object.entries(rows).map(([f, l]) => ({code: f, name: FARMS[f], zone: '5-Productores', details: l.map(x => add(f, ...x))}))};
}
export const toXlsx = (sheets, XLSX) => { const wb = XLSX.utils.book_new(); for (const s of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s.rows), s.name); return XLSX.write(wb, {type: 'buffer', bookType: 'xlsx'}); };
