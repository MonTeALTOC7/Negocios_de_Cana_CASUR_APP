/* Cargar archivos (con revisión previa), conciliar códigos, respaldo y transferencia entre equipos. */
import {esc, num, date, dateTime, moment, plural, civil} from '../../../core/harvest/format.js';
import {resolveLot, isUndone, buildProgram, activeParts, currentDecisions, norm, sumReference, reference, conflictsOf} from '../../../core/harvest/program.js';
import {workbookSheets} from '../../../core/imports/workbook-reader.js';
import {referenceDate} from '../../../core/harvest/maestro-source.js';
import {recognize} from './excel.js';
import {reviewFile, contrastPivot, makeLoad, foldTickets, changes, holds, FIELDS} from './tickets.js';
import {pack, unpack, planMerge, joined, sha256} from './package.js';
import {S, uid, save, decision, markShared, sharing, backedUp, hooks, recompute, calculate, stamp, db} from './state.js';
import {$, grid, facts, toast, busy, download, seg, THEMES, theme, ICON} from './ui.js';
import {code, lotName, decisionText, seasonPicker, freshness, cutHour} from './views.js';

const PART = {maestro: 'Reestimado Dic. y octubre', logistica: 'Programación logística', plan: 'Plan de cosecha', montelimar: 'Programa de Montelimar'};
const t = v => num(v);
let pending = null;      // lo revisado y todavía sin guardar
export const hasPending = () => !!pending;
export const dropPending = () => { pending = null; };

let xlsx = null;
export const loadXlsx = () => xlsx ??= new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('../vendor/xlsx.bundle.js', import.meta.url).href; s.onload = () => ok(window.XLSX); s.onerror = () => { xlsx = null; no(Error('No se pudo abrir el lector de Excel.')); }; document.head.append(s); });

export async function readFile(file) {
  const bytes = await file.arrayBuffer(), head = new Uint8Array(bytes.slice(0, 1))[0];
  if (head === 0x7B) return {kind: 'paquete', file: file.name, pack: await unpack(new TextDecoder().decode(bytes))};
  let sheets; try { const X = await loadXlsx(); sheets = workbookSheets(X.read(bytes), X); } catch (e) { throw Error(`«${file.name}» no se pudo leer como Excel. ${e.message || ''}`); }
  const got = recognize(sheets); if (!got.kind) throw Error(`«${file.name}» no tiene una hoja que la app reconozca (REPORTE, Cronologico, Logistica o Plan de cosecha).`);
  return {...got, file: file.name, sha256: await sha256(bytes)};
}
export async function openFiles(files) {
  busy(true);
  try { const list = []; for (const f of files) list.push(await readFile(f)); pending = {list, cut: null}; for (const x of list) if (x.kind === 'bascula') prepareReport(x); else if (x.kind === 'paquete') prepareMerge(x); }
  catch (e) { pending = null; toast(e.message, 9000); } finally { busy(false); }
}
/** Calcula el resultado de unir antes de guardar: si algo no se puede usar, no se guarda nada. */
function prepareMerge(x) {
  x.merge = planMerge(S.data, x.pack.data, S.calc.program.canon); let next;
  try { next = calculate(joined(S.data, x.merge.missing)); } catch { throw Error('El paquete tiene datos que la app no puede usar. No se cambió nada.'); }
  x.merge.lost = [...S.calc.tickets.values()].filter(q => !next.tickets.has(q.guide)); x.merge.changed = compare(next.tickets).filter(c => c.old);
  x.merge.cut = S.calc.cut && !sameCut(S.calc.cut, next.cut) ? [S.calc.cut, next.cut] : null;
}
function prepareReport(x) {
  const program = S.calc.program; x.zafra = S.zafra; x.review = reviewFile(x.tickets, {current: S.calc.tickets, zafra: x.zafra, resolve: (f, l) => resolveLot(program, f, l)});
  x.contrast = contrastPivot(x.tickets, x.pivot);
  // El mismo archivo pudo cargarse en los dos equipos: se corrigen todas sus cargas y se muestra la que manda.
  x.copies = S.calc.active.filter(l => l.sha256 === x.sha256); x.same = x.copies.at(-1) || null; x.keep = new Set(x.copies.flatMap(l => [...holds(l)]));
  x.form ??= x.same ? {date: x.same.cut.date, incomplete: !!x.same.cut.incomplete, scope: x.same.scope, doubtful: false} : {date: x.review.lastDay, incomplete: false, scope: x.review.suggestedScope, doubtful: false};
}
const loadOf = (x, f, id = uid()) => makeLoad({id, review: x.review, zafra: x.zafra, fileName: x.file, sha256: x.sha256, loadedAt: stamp(), device: S.device, cut: {date: f.date, incomplete: !!f.incomplete, confirmedAt: new Date().toISOString()}, scope: f.scope, includeDoubtful: !!f.doubtful, keep: x.keep});
/** Si es el mismo archivo, la carga nueva ocupa el lugar de la anterior: así se corrige la fecha de corte sin duplicar. */
const recordsOf = (x, load) => ({loads: [load], decisions: x.copies.map(l => decision('deshacer', l.id, true))});
const sameCut = (a, b) => a?.date === b?.date && !!a?.incomplete === !!b?.incomplete, cutLabel = c => date(c.date) + (c.incomplete ? ' (día incompleto)' : '');
const tonsOf = (list, k) => t(list.reduce((n, c) => n + (k === 'old' ? c.old : c.ticket).tons, 0)), swap = list => `dejan de sumar ${tonsOf(list, 'old')} Ton y pasan a sumar ${tonsOf(list, 'new')} Ton`;
/** El mismo archivo se cargó otra vez, por ejemplo para corregir el corte: se ofrece volver a usar solo la última. */
const replaced = r => [...S.data.loads, ...S.data.sources].some(o => o.id !== r.id && o.sha256 === r.sha256 && (o.loadedAt > r.loadedAt || !isUndone(S.calc.program.decisions, o.id)));
/** Qué cambiaría de verdad con lo elegido en el formulario: se calcula igual que al guardar. */
const compare = next => { const out = []; for (const [g, q] of next) { const o = S.calc.tickets.get(g); if (!o || changes(o, q).length) out.push({old: o || null, ticket: q}); } return out; };
function effect(x, f) { const data = joined(S.data, {sources: [], ...recordsOf(x, loadOf(x, f, 'prueba'))}); return compare(foldTickets(data.loads, currentDecisions(data.decisions), x.zafra)); }
const formOf = form => { const f = Object.fromEntries(new FormData(form)); return {date: f.date, incomplete: !!f.incomplete, scope: f.scope, doubtful: !!f.doubtful}; };
function outcome(x) {
  const f = x.form, r = x.review; if (!f.date) return {blocked: true, html: ''};
  const all = effect(x, {...f, doubtful: true}), ask = new Set(r.dudosos.map(d => d.ticket.guide).filter(g => !x.keep.has(g))), won = all.filter(c => c.old && ask.has(c.ticket.guide)), kept = ask.size - won.length, moved = x.copies.some(l => !sameCut(l.cut, f) || l.scope !== f.scope), split = x.copies.some(l => !sameCut(l.cut, x.same.cut)),
    changed = all.filter(c => c.old && !ask.has(c.ticket.guide)), hit = new Set(changed.map(c => c.ticket.guide)), still = r.modificados.filter(m => !hit.has(m.ticket.guide)).length, nothing = !!x.same && !moved && !all.length, older = S.calc.cut && f.date < S.calc.cut.date;
  return {blocked: !r.valid || nothing, html: `${x.same ? `<p class="co-small"><b>Este mismo archivo ya se cargó el ${moment(x.same.loadedAt)}, con corte al ${cutLabel(x.same.cut)}.</b> ${split ? `También está cargado con otro corte: ${[...new Set(x.copies.filter(l => !sameCut(l.cut, x.same.cut)).map(l => cutLabel(l.cut)))].join(', ')}. Al guardar queda solo el que confirmés acá. ` : ''}${moved ? `Se corrige: el corte queda al ${date(f.date)}${f.incomplete ? ', día incompleto' : ''}. No se duplica ningún boleto.` : nothing ? 'No agregaría nada. Si la fecha de corte estaba mal, cambiala arriba y guardá.' : 'Trae boletos que hoy no están en uso: podés guardarlo de nuevo.'}</p>` : older ? `<p class="co-small">Este corte es anterior al que ya tenés (${date(S.calc.cut.date)}). Se agregan los boletos que falten; ninguno más reciente se reemplaza.</p>` : ''}
  ${changed.length ? `<p class="co-small"><b>Al guardar ${plural(changed.length, 'boleto ya cargado cambia', 'boletos ya cargados cambian')}</b>: ${swap(changed)}.</p>` : ''}${still ? `<p class="co-small">${plural(still, 'boleto modificado no reemplaza', 'boletos modificados no reemplazan')} al que tenés: hay un reporte más reciente que lo sostiene.</p>` : ''}
  ${won.length ? `<label class="co-check"><input type="checkbox" name="doubtful" data-casur-query${f.doubtful ? ' checked' : ''}><span>Reemplazar ${plural(won.length, 'boleto ya cargado', 'boletos ya cargados')} con otra jaula y otra fecha. Dejan de sumar ${tonsOf(won, 'old')} Ton y pasan a sumar ${tonsOf(won, 'new')} Ton; la versión anterior queda en el historial.</span></label>` : ''}${kept > 0 ? `<p class="co-small">${plural(kept, 'guía repetida con otra jaula y otra fecha no cambia', 'guías repetidas con otra jaula y otra fecha no cambian')}: hay un reporte más reciente que la sostiene.</p>` : ''}`};
}
/** La fecha, el día incompleto y el alcance cambian el resultado: se actualiza el aviso sin repintar la pantalla. */
export function updateReview(form) { const x = pending?.list[0]; if (x?.kind !== 'bascula') return; x.form = formOf(form); const o = outcome(x); $('[data-outcome]', form).innerHTML = o.html; $('.co-btn--main', form).disabled = o.blocked; }
const cancelar = (label = 'Cancelar') => pending.list.length > 1 ? '<button type="button" class="co-btn" data-act="omitir">Omitir este archivo</button><button type="button" class="co-btn" data-act="cancelar">Cancelar todos</button>' : `<button type="button" class="co-btn" data-act="cancelar">${label}</button>`;
/** Pasa al archivo siguiente; lo que se revisó antes se compara de nuevo con lo que hay guardado. */
export function next() { pending.list.shift(); if (!pending.list.length) { pending = null; return; } for (const y of pending.list) if (y.kind === 'bascula') { y.form = null; prepareReport(y); } else if (y.kind === 'paquete') prepareMerge(y); }

/* ---------- Cargar ---------- */
const picker = (label = 'Elegir reporte de báscula', note = 'El Excel de báscula de SIAGRI.') => `<div class="co-drop" data-drop><label><input type="file" multiple accept=".xlsx,.xls,.xlsm,.txt,.json" data-files data-casur-query><span class="co-btn co-btn--main">${label}</span></label><p class="co-small co-muted">${note}</p></div>`;
const publishes = () => !S.reader && !(S.sync.admin && S.sync.role === 'operador');
export function cargar() {
  if (pending) return review();
  if (!publishes()) return `<section class="co-card"><h1>Archivos de cosecha</h1><p>El plan viene del Maestro. La báscula la carga la administración y llega sola a este equipo.</p></section>`;
  const map = S.calc.program.decisions, parts = activeParts([...S.base, ...S.data.sources], map, S.zafra), used = new Set(Object.values(parts).map(p => p.source.id)), hist = [...S.data.sources.map(s => ({...s, k: 's'})), ...S.data.loads.map(l => ({...l, k: 'l'}))].sort((a, b) => a.loadedAt < b.loadedAt ? 1 : -1), lastLoad = S.data.loads.filter(l => !isUndone(map, l.id)).sort((a, b) => a.loadedAt < b.loadedAt ? 1 : -1)[0];
  return `<section class="co-card"><h1>Cargar báscula</h1>${picker()}<p class="co-small co-muted">Vas a ver qué cambia antes de guardar. El plan de cosecha ya viene del Maestro: no hace falta cargarlo.</p></section>
  <section class="co-card"><h2>Datos en uso</h2>${facts([...[...S.calc.program.lots.values()].some(l => l.app) ? [['Estimado oficial', `Maestro de Lotes<br><span class="co-small co-muted">${plural([...S.calc.program.lots.values()].filter(l => l.app).length, 'lote')} · <span class="co-nb">${referenceDate(S.calc.program, 'octubre') ? date(referenceDate(S.calc.program, 'octubre')) : 'Sin fecha'}</span></span>`]] : [], ...Object.entries(PART).filter(([k]) => parts[k] && !(k === 'plan' && parts[k].source.derived)).map(([k, label]) => [k === 'maestro' && parts[k].source.base ? 'Reestimado Dic.' : label, parts[k]?.source.base ? `Maestro de Lotes<br><span class="co-small co-muted">${plural(k === 'maestro' ? [...S.calc.program.lots.values()].filter(l => reference.dic(l)).length : parts[k].rows.length, 'lote')}${k === 'plan' && parts[k].source.planDate ? ` · <span class="co-nb">${date(parts[k].source.planDate)}</span>` : k === 'maestro' ? ' · no oficial' : ''}</span>` : `${esc(parts[k].source.fileName)}<br><span class="co-small co-muted">${plural(parts[k].rows.length, 'fila')} · cargado el ${moment(parts[k].source.loadedAt)}</span>`]), ['Báscula', S.calc.cut ? `Al ${date(S.calc.cut.date)}<br><span class="co-small co-muted">${plural(S.calc.tickets.size, 'boleto')}</span>` : '<span class="co-muted">Sin cargar</span>']])}</section>
  <section class="co-card"><h2>Historial de cargas</h2>${hist.length ? `<div class="co-list">${hist.map(h => { const undone = isUndone(map, h.id), again = undone && h.zafra === S.zafra && !replaced(h), can = !undone && (h.k === 's' ? used.has(h.id) : h.id === lastLoad?.id); return `<article class="co-item"><div class="co-item__top"><b>${esc(h.fileName)}</b>${undone ? '<span class="co-tag">Deshecha</span>' : ''}</div><p class="co-small co-muted">${moment(h.loadedAt)} · ${esc(h.device)} · zafra ${esc(h.zafra)}</p><p class="co-small">${h.k === 's' ? Object.entries(h.parts).map(([k, r]) => `${PART[k]}: ${num(r.length, 0)}`).join(' · ') : `Corte ${date(h.cut.date)}${h.cut.incomplete ? ' (día incompleto)' : ''} · ${h.scope === 'parcial' ? 'parcial' : 'completo'} · ${num(h.counts.nuevos, 0)} nuevos, ${num(h.counts.repetidos, 0)} repetidos, ${num(h.counts.modificados, 0)} modificados, ${num(h.counts.invalidos, 0)} inválidos, ${num(h.counts.ausentes, 0)} ausentes`}</p>${can ? `<div><button class="co-btn" data-act="deshacer" data-id="${esc(h.id)}">Deshacer esta carga</button></div>` : again ? `<div><button class="co-btn" data-act="reusar" data-id="${esc(h.id)}">Volver a usar esta carga</button></div>` : ''}</article>`; }).join('')}</div>` : '<p class="co-muted">Todavía no hay cargas.</p>'}</section>`;
}
const ticketRow = q => [esc(q.guide || '—'), dateTime(q.ts), `${esc(q.name || '')} · ${esc(q.farm || '—')}-${esc(q.lot || '—')}`, esc(q.cage || '—'), t(q.tons)], TH = ['Guía', 'Entrada', 'Hacienda y lote', 'Jaula', '#Toneladas'];
const detail = (title, n, html, open = false) => n ? `<details class="co-det"${open ? ' open' : ''}><summary>${title} (${num(n, 0)})</summary>${html}</details>` : '';
const few = (list, map) => list.slice(0, 100).map(map), more = list => list.length > 100 ? `<p class="co-small co-muted">Se muestran 100 de ${num(list.length, 0)}.</p>` : '', show = v => v === null || v === undefined ? '—' : typeof v === 'number' ? t(v) : /^\d{4}-/.test(v) ? dateTime(v) : esc(v);
const diffRows = list => grid([...TH.slice(0, 3), 'Cambio'], few(list, m => [...ticketRow(m.ticket).slice(0, 3), m.diff.map(d => `${d.label}: ${show(d.from)} → <b>${show(d.to)}</b>`).join('<br>')]), {caption: 'Boletos modificados'}) + more(list);
function reviewReport(x, i) {
  const r = x.review, f = x.form;
  const o = outcome(x);
  return `<section class="co-card"><h1>Revisá antes de guardar</h1><p class="co-muted">${esc(x.file)} · hoja ${esc(x.sheet)} · zafra ${esc(x.zafra)}</p>
  <div class="co-kpis"><div class="co-kpi co-kpi--main"><span>Nuevos</span><strong>${num(r.nuevos.length, 0)}</strong><small>${t(r.nuevos.reduce((n, q) => n + q.tons, 0))} Ton</small></div><div class="co-kpi"><span>Repetidos</span><strong>${num(r.repetidos.length + r.repetidosEnArchivo, 0)}</strong><small>No se duplican</small></div><div class="co-kpi"><span>Modificados</span><strong>${num(r.modificados.length + r.dudosos.length, 0)}</strong><small>${r.dudosos.length ? `${r.dudosos.length} por revisar` : 'Se guarda la versión anterior'}</small></div><div class="co-kpi"><span>Inválidos</span><strong>${num(r.invalidos.length, 0)}</strong><small>No se guardan</small></div></div>
  ${facts([['Boletos válidos en el archivo', `${num(r.valid, 0)} · ${t(r.tons)} Ton`], ['Período', r.first ? `${dateTime(r.first)} a ${dateTime(r.last)}` : '—'], ['Sin conciliar', `${num(r.sinConciliar.length, 0)}${r.sinConciliar.length ? ' · se guardan y se revisan después' : ''}`], r.externos.length ? ['Lotes externos', num(r.externos.length, 0)] : null, ['Ausentes', `${num(r.ausentes.length, 0)}${r.ausentes.length ? ' · se conservan, no se anulan' : ''}`],
    ['Contraste con la tabla dinámica', !x.contrast ? 'El archivo no trae una comparable' : x.contrast.ok ? `Coincide: ${num(x.contrast.tickets, 0)} boletos, ${t(x.contrast.tons)} Ton` : `No coincide: ${t(x.contrast.tons)} Ton contra ${t(x.contrast.reportTons)} Ton del REPORTE. Se usa el REPORTE.`]])}
  ${detail('Inválidos', r.invalidos.length, grid(['Fila', ...TH, 'Motivo'], few(r.invalidos, m => [String(m.ticket.line), ...ticketRow(m.ticket), esc(m.why)]), {caption: 'Inválidos'}) + more(r.invalidos), true)}${detail('Modificados', r.modificados.length, diffRows(r.modificados), true)}
  ${detail('Guías repetidas con otra jaula y otra fecha', r.dudosos.length, `<p class="co-small">La misma guía aparece con otra jaula y otra fecha. No se cambian salvo que lo indiqués.</p>${diffRows(r.dudosos)}`, true)}${detail('Sin conciliar', r.sinConciliar.length, grid(TH, few(r.sinConciliar, ticketRow), {caption: 'Sin conciliar'}) + more(r.sinConciliar))}
  ${detail('Ausentes en este archivo', r.ausentes.length, `<p class="co-small">Ya estaban cargados y no vienen en este reporte. Puede ser un archivo parcial; ausencia no significa anulación.</p>${grid(TH, few(r.ausentes, ticketRow), {caption: 'Ausentes'})}${more(r.ausentes)}`)}${detail('Nuevos', r.nuevos.length, grid(TH, few(r.nuevos, ticketRow), {caption: 'Nuevos'}) + more(r.nuevos))}</section>
  <section class="co-card"><h2>Confirmá la fecha de corte</h2><p class="co-small co-muted">Sugerida por el último ingreso (${dateTime(r.last)}). La regla de más de dos días sin ingresos usa esta fecha, no la de hoy.</p>
  <form data-form="bascula" data-i="${i}" class="co-list"><label class="co-field">Fecha de corte<input type="date" name="date" required min="${r.lastDay || ''}" data-casur-query value="${esc(f.date || '')}"></label>
  <label class="co-check"><input type="checkbox" name="incomplete" data-casur-query${f.incomplete ? ' checked' : ''}><span>Ese día está incompleto: el reporte se sacó antes de terminar la jornada</span></label>
  <label class="co-field">Qué trae el reporte<select name="scope" data-casur-query><option value="completo"${f.scope === 'completo' ? ' selected' : ''}>Todos los lotes hasta la fecha de corte</option><option value="parcial"${f.scope === 'parcial' ? ' selected' : ''}>Solo algunas fincas, fechas o frentes</option></select></label>
  <div data-outcome class="co-list">${o.html}</div>
  <label class="co-check"><input type="checkbox" name="confirmed" required data-casur-query><span>Confirmo la fecha de corte</span></label>
  <div class="co-row"><button class="co-btn co-btn--main"${o.blocked ? ' disabled' : ''}>Guardar reporte</button>${cancelar()}</div></form></section>`;
}
function reviewProgram(x, i) {
  const src = toSource(x, 'nuevo'), next = buildProgram({sources: [...S.data.sources, src], base: S.base, decisions: S.data.decisions, maestro: S.maestro, aforo: S.aforo, zafra: x.zafra}), now = S.calc.program, before = now.totals, after = next.totals, changed = [];
  for (const [id, l] of next.lots) { const o = now.lots.get(id); if (o?.estimate?.isDecember && l.estimate?.tons !== o.estimate.tons) changed.push([lotName(l), t(o.estimate.tons), t(l.estimate?.tons)]); }
  const L = [...next.lots.values()], dec = L.filter(l => l.inDecember), split = L.filter(l => l.splitFrom), tr = L.filter(l => l.tramos.length), out = L.filter(l => !l.inMaestro && (l.plan || l.inDecember)), same = S.data.sources.find(s => s.sha256 === x.sha256 && !isUndone(now.decisions, s.id)), used = activeParts([...S.base, ...S.data.sources], now.decisions, x.zafra), inUse = !!same && Object.keys(x.parts).every(k => used[k]?.source.sha256 === x.sha256);
  return `<section class="co-card"><h1>Revisá antes de guardar</h1><p class="co-muted">${esc(x.file)} · zafra ${esc(x.zafra || 'sin identificar')}</p>${same ? `<p class="co-small"><b>Este mismo archivo ya se cargó el ${moment(same.loadedAt)}${inUse ? ' y está en uso: no agregaría nada.' : ', pero hoy manda otro más nuevo. Si lo guardás, vuelve a usarse este.'}</b></p>` : ''}
  ${facts([...Object.entries(x.parts).map(([k, r]) => [PART[k], plural(r.length, 'fila')]), x.parts.maestro ? ['Lotes con diciembre válido', `${num(dec.filter(l => l.dicState === 'valido').length, 0)} de ${num(dec.length, 0)}`] : null, x.parts.maestro ? ['Sin estimación de diciembre', num(dec.filter(l => l.dicState !== 'valido').length, 0)] : null,
    [x.parts.plan || (used.plan && !used.plan.source.derived) ? 'Plan de cosecha' : 'Programación del Maestro', after.plan.lots ? `${num(after.plan.lots, 0)} lotes · ${t(after.plan.tons)} Ton` : 'Sin cargar'], ['Reestimado Dic., no oficial', x.parts.maestro || used.maestro ? `${t(sumReference([...next.lots.values()], 'dic').tons)} Ton` : 'Sin cargar'], ['Por confirmar para cosecha', `${num(after.pending.lots, 0)} lotes · ${t(after.pending.tons)} Ton`],
    split.length ? ['Lotes divididos', split.map(l => `${esc(code(l))} (${t(l.dic.area)} ha)`).join(', ')] : null, tr.length ? ['Lotes con dos tramos', tr.map(l => esc(code(l))).join(', ')] : null, ['No están en el Maestro', num(out.length, 0)]])}
  ${changed.length ? detail('Estimaciones que cambian', changed.length, grid(['Lote', '#Antes Ton', '#Ahora Ton'], changed, {caption: 'Estimaciones que cambian'}), true) : ''}${detail('Avisos del archivo', x.issues.length, `<ul>${x.issues.slice(0, 100).map(q => `<li class="co-small">${esc(q.sheet)}, fila ${q.line}: ${esc(q.text)}</li>`).join('')}</ul>`, true)}
  <form data-form="programa" data-i="${i}" class="co-row"><button class="co-btn co-btn--main"${inUse || !x.zafra ? ' disabled' : ''}>Guardar</button>${cancelar()}</form></section>`;
}
const m0 = x => new Set([...x.merge.missing.loads, ...x.merge.missing.sources].map(r => r.id));
function reviewPack(x, i) {
  const map = S.calc.program.decisions, off = [...x.pack.data.loads, ...x.pack.data.sources].filter(r => isUndone(map, r.id) && !m0(x).has(r.id) && !replaced(r)), m = x.merge, name = id => { const l = S.calc.program.lots.get(S.calc.program.canon(id).split('#')[0]); return l ? lotName(l) : esc(id); };
  return `<section class="co-card"><h1>Datos del otro equipo</h1><p class="co-muted">${esc(x.pack.device)} · preparado el ${moment(x.pack.createdAt)}</p>${facts([['Archivos nuevos', num(m.missing.sources.length, 0)], ['Cargas de báscula nuevas', num(m.missing.loads.length, 0)], ['Decisiones nuevas', num(m.missing.decisions.length, 0)], ['Datos que solo tiene este equipo', `${num(m.onlyHere, 0)}${m.onlyHere ? ' · se conservan' : ''}`]])}
  ${m.conflicts.length ? `<h2>Decisiones distintas en los dos equipos</h2><p class="co-small">Queda la más reciente. La otra se conserva en el historial.</p>${grid(['Lote', 'Este equipo', 'Otro equipo', 'Queda'], m.conflicts.map(c => [name(c.target), `${esc(decisionText(c.mine))}<br><span class="co-small co-muted">${moment(c.mine.at)}</span>`, `${esc(decisionText(c.theirs))}<br><span class="co-small co-muted">${moment(c.theirs.at)}</span>`, c.wins === 'mine' ? 'Este equipo' : 'Otro equipo']), {caption: 'Decisiones distintas'})}` : ''}${m.lost.length ? `<p class="co-small"><b>${plural(m.lost.length, 'boleto deja de contarse', 'boletos dejan de contarse')}</b> (${t(m.lost.reduce((n, q) => n + q.tons, 0))} Ton): el otro equipo deshizo la carga que los trajo.</p>` : ''}${m.changed.length ? `<p class="co-small"><b>${plural(m.changed.length, 'boleto cambia', 'boletos cambian')}</b>: ${swap(m.changed)}.</p>` : ''}${m.cut ? `<p class="co-small"><b>La fecha de corte pasa del ${cutLabel(m.cut[0])} ${m.cut[1] ? `al ${cutLabel(m.cut[1])}` : 'a quedar sin reporte'}.</b> Si no es la correcta, elegí de nuevo ese reporte en «Cargar» y cambiala.</p>` : ''}
  ${m.total ? '' : '<p><b>Este equipo ya tiene todo lo que trae el paquete.</b></p>'}${off.length ? `<p class="co-small"><b>${plural(off.length, 'archivo o carga está deshecho', 'archivos o cargas están deshechos')} en este equipo.</b> Para usarlos, entrá a «Cargar» y tocá «Volver a usar esta carga».</p>` : ''}<form data-form="paquete" data-i="${i}" class="co-row"><button class="co-btn co-btn--main"${m.total ? '' : ' disabled'}>Unir los datos</button>${cancelar(m.total ? 'Cancelar' : 'Cerrar')}</form>${m.total && m.onlyHere ? '<p class="co-small co-muted">Después de unir, enviá el paquete de vuelta para que el otro equipo quede igual.</p>' : ''}</section>`;
}
const review = () => { const x = pending.list[0], rest = pending.list.length - 1; return (x.kind === 'bascula' ? reviewReport(x, 0) : x.kind === 'programa' ? reviewProgram(x, 0) : reviewPack(x, 0)) + (rest ? `<p class="co-muted co-small">${rest === 1 ? 'Queda 1 archivo' : `Quedan ${rest} archivos`} por revisar.</p>` : ''); };
const toSource = (x, id = uid()) => ({id, zafra: x.zafra, fileName: x.file, sha256: x.sha256, loadedAt: stamp(), device: S.device, start: x.start || null, parts: x.parts});

/** Guarda lo revisado. Una sola transacción por archivo. */
export async function commit(form) {
  const x = pending.list[0]; let message;
  if (x.kind === 'bascula') {
    const f = Object.fromEntries(new FormData(form)); if (!f.date || !f.confirmed) { toast('Confirmá la fecha de corte.'); return false; }
    if (f.date < x.review.lastDay) { toast(`El reporte trae ingresos hasta el ${date(x.review.lastDay)}: el corte no puede ser anterior.`, 7000); return false; }
    if (f.date > civil() && !confirm(`La fecha de corte (${date(f.date)}) es posterior a hoy. ¿Está bien?`)) return false;
    prepareReport(x); const load = loadOf(x, f), fixed = x.copies.some(l => !sameCut(l.cut, load.cut));
    await save(recordsOf(x, load)); message = fixed ? `Corte corregido: ${cutLabel(load.cut)}.${sameCut(S.calc.cut, load.cut) ? '' : ` Sigue mandando otro reporte, al ${cutLabel(S.calc.cut)}.`}` : `Reporte guardado: ${plural(load.counts.nuevos, 'boleto nuevo', 'boletos nuevos')}.`;
  } else if (x.kind === 'programa') { await save({sources: [toSource(x)]}); if (x.zafra !== S.zafra && !S.data.loads.length && S.data.sources.length === 1) { S.zafra = x.zafra; await db.setMeta('zafra', x.zafra); recompute(); } message = 'Archivo guardado.'; }
  else { prepareMerge(x); await hooks.restore?.(['sources', 'loads', 'decisions'].flatMap(k => x.merge.missing[k].map(r => r.id))); await save(x.merge.missing); await markShared(x.pack.data); message = `Datos unidos: ${plural(x.merge.total, 'registro agregado', 'registros agregados')}.`; }
  if (pending?.list[0] === x) next(); toast(message); return true;
}

/* ---------- Conciliar ---------- */
export function conciliar() {
  const un = [...S.calc.unmatched], known = [...currentDecisions(S.data.decisions).values()].filter(d => d.type === 'alias' && d.value), P = S.calc.program;
  return `<section class="co-card"><h1>Boletos sin conciliar</h1>${un.length ? '<p class="co-muted">Báscula los identifica con un código que no está en el Maestro ni en el plan. Indicá a qué lote corresponden; el código original se conserva.</p>' : '<p>No hay boletos sin conciliar.</p>'}</section>
  ${un.map(([raw, list]) => { const [farm, lot] = raw.split('|'), name = list[0].name, same = [...P.lots.values()].filter(l => l.farm === farm || (name && norm(l.name) === norm(name))).sort((a, b) => String(a.lot).localeCompare(String(b.lot), 'es', {numeric: true})); return `<section class="co-card"><h2>${esc(name || 'Sin nombre')} · hacienda ${esc(farm)}, lote ${esc(lot)}</h2><p>${plural(list.length, 'boleto')} · ${t(list.reduce((n, q) => n + q.tons, 0))} Ton · del ${date(list[0].ts)} al ${date(list.at(-1).ts)}</p><form data-form="alias" data-id="${esc(raw)}" class="co-list"><label class="co-field">Corresponde a<select name="to" data-casur-query required><option value="">Elegí un lote…</option>${same.map(l => `<option value="${esc(l.id)}">${lotName(l)}</option>`).join('')}</select></label>${same.length ? '' : '<p class="co-small co-muted">Esa hacienda no existe en los datos cargados. Si es de otro ingenio o de intercambio, marcala como externa.</p>'}<div class="co-row"><button class="co-btn co-btn--main"${same.length ? '' : ' disabled'}>Conciliar</button><button type="button" class="co-btn" data-act="externo" data-id="${esc(raw)}">Es un lote externo</button></div></form></section>`; }).join('')}
  ${known.length ? `<section class="co-card"><h2>Ya conciliados</h2>${grid(['Código de báscula', 'Corresponde a', ''], known.map(d => [esc(d.target.replace('|', '-')), d.value === '@externo' ? 'Lote externo' : lotName(P.lots.get(d.value) || {lot: d.value}), `<button class="co-link" data-act="quitar-alias" data-id="${esc(d.target)}">Deshacer</button>`]), {caption: 'Códigos conciliados'})}</section>` : ''}`;
}

/* ---------- Datos: respaldo y paso entre equipos ---------- */
/* ---------- Datos oficiales: estado, administración y primera publicación ---------- */
const ROLE = {administrador: 'Administración', operador: 'Solo decisiones'};
const signForm = label => `<form data-form="sesion" class="co-list"><label class="co-field">Correo<input name="email" type="email" autocomplete="username" required data-casur-query></label><label class="co-field">Contraseña<input name="password" type="password" autocomplete="current-password" required data-casur-query></label><div class="co-row"><button class="co-btn co-btn--main">${label}</button></div></form>`;
function syncCard() {
  const y = S.sync; if (!y.configured) return ''; const f = freshness(), l = y.last, hold = y.admin && !y.approved && y.pending > 0;
  return `<section class="co-card${l?.error && l.error !== 'red' ? ' co-card--warn' : ''}" id="sesion"><div class="co-row co-row--between"><h1>Datos de Cosecha</h1><span class="co-tag" data-sync="${l?.ok ? 'ok' : l?.error || 'pendiente'}">${{ok: 'Al día', off: 'Sin conexión', wait: 'Pendiente'}[f.kind]}</span></div>
  ${facts([['Corte de báscula', S.calc.cut ? `${date(S.calc.cut.date)} ${cutHour()}` : 'Sin báscula'], ['Última actualización recibida', y.received?.at ? moment(y.received.at) : y.admin ? 'Se publican desde este equipo' : 'Todavía no'], y.received?.publicado ? ['Última publicación', moment(y.received.publicado)] : null, ['Última comprobación', l?.at ? moment(l.at) : '—'], ['Este equipo', y.admin ? `${ROLE[y.role] || 'Administración'}${y.name ? ' · ' + esc(y.name) : ''}` : y.cursor || !S.total ? 'Consulta: recibe todo solo, sin cuenta' : 'Usa sus propios datos hasta la primera publicación'], y.admin && y.approved ? ['Por publicar', num(y.pending, 0)] : null, y.rejected ? ['No aceptados por el servicio', num(y.rejected, 0)] : null])}
  ${l?.message && !l.ok ? `<p class="co-small">${esc(l.message)}</p>` : ''}${S.reader && S.own ? `<p class="co-small">Este equipo tenía ${plural(S.own, 'registro propio', 'registros propios')} sin publicar. ${S.own === 1 ? 'Se conserva guardado' : 'Se conservan guardados'} y no ${S.own === 1 ? 'cambia' : 'cambian'} las cifras.</p>` : ''}
  <div class="co-row">${hold ? '<a class="co-btn co-btn--main" href="#/publicar">Revisar y publicar</a>' : ''}<button class="co-btn" data-act="sincronizar">Comprobar ahora</button>${y.admin ? '<button class="co-btn" data-act="salir">Dejar de administrar</button>' : ''}</div>
  ${y.admin && !y.signedIn ? signForm('Volver a entrar') : y.admin ? '' : `<details class="co-det"><summary>Administrar desde este equipo</summary><p class="co-small co-muted">Solo para quien carga la báscula y registra los cierres. Consultar no necesita cuenta.</p>${signForm('Entrar como administración')}</details>`}</section>`;
}
const KIND = {estado: 'Estados: finalizados, reabiertos y en cosecha', area: 'Áreas cosechadas', bloque: 'Bloques', aptitud: 'Lotes confirmados para cosecha', division: 'Divisiones', tramo: 'Áreas de tramo', alias: 'Códigos de báscula conciliados', boleto: 'Boletos', deshacer: 'Cargas deshechas o reusadas'};
/** Lo que el equipo ya tenía y no está publicado: qué es, su respaldo y qué hacer con eso. `list`: [{clase, rec}] */
export async function publicar(list) {
  const y = S.sync; if (!y.admin) return '<section class="co-card"><h1>Publicar</h1><p>Para publicar, entrá como administración en Datos.</p><div><a class="co-btn" href="#/datos">Ir a Datos</a></div></section>';
  if (!list.length || y.approved) return '<section class="co-card"><h1>Publicar</h1><p>Todo lo de este equipo ya está publicado o sale solo.</p><div><a class="co-btn" href="#/hoy">Ir a Avance</a></div></section>';
  const first = !y.cursor, of = k => list.filter(x => x.clase === k).map(x => x.rec), safe = await backedUp(list.map(x => x.rec)), by = {}; for (const d of of('decisions')) by[d.type] = (by[d.type] || 0) + 1; const loads = of('loads'), rows = [...S.calc.rows.values()], n = plural(list.length, 'registro');
  return `<section class="co-card" id="publicar"><h1>${first ? 'Primera publicación' : 'Este equipo tiene datos que no son oficiales'}</h1><p>${first ? 'Lo guardado en este equipo pasa a ser el origen oficial. Los demás equipos lo reciben solos.' : 'Decidí si se publican o se dejan aparte. Mientras tanto se usa lo oficial.'}</p>
  ${facts([['Archivos de plan o diciembre', num(of('sources').length, 0)], ['Cargas de báscula', num(loads.length, 0)], ...Object.entries(by).map(([k, v]) => [KIND[k] || esc(k), num(v, 0)]), ...(first ? [['Boletos vigentes', num(S.calc.tickets.size, 0)], ['Toneladas ingresadas', t([...S.calc.tickets.values()].filter(q => !q.excluded).reduce((s, q) => s + q.tons, 0))], ['Lotes finalizados', num(rows.filter(r => r.manual?.value === 'final').length, 0)], ['Corte de báscula', S.calc.cut ? date(S.calc.cut.date) : '—']] : []), ['Total por publicar', n]])}</section>
  <section class="co-card"><h2>1. Respaldo</h2><p>${safe ? 'Hecho: el archivo se volvió a leer y tiene todo lo de este equipo.' : 'Guardá un archivo con todo lo de este equipo. La app lo vuelve a leer para comprobar que sirve.'}</p><div class="co-row"><button class="co-btn${safe ? '' : ' co-btn--main'}" data-act="respaldar">${safe ? 'Guardar otra vez' : 'Guardar y comprobar el respaldo'}</button></div></section>
  <section class="co-card"><h2>2. Publicar</h2><p class="co-small co-muted">Nada se borra de este equipo. Lo publicado lo puede leer cualquiera, también los nombres de archivo y de bloque y los motivos que se escriben. ${first ? 'El plan y diciembre que ya trae el Maestro no se publican otra vez.' : ''}</p><div class="co-row"><button class="co-btn co-btn--main" data-act="publicar" data-value="si"${safe ? '' : ' disabled'}>Publicar ${n}</button>${first ? '' : `<button class="co-btn" data-act="publicar" data-value="no"${safe ? '' : ' disabled'}>Dejar aparte</button>`}</div></section>`;
}
const head = h => `${esc(decisionText(h))}<br><span class="co-small co-muted">${esc(h.device || 'Otro equipo')} · ${moment(h.at)}</span>`;
export function revisar() {
  const P = S.calc.program, list = conflictsOf(P.decisions);
  return `<section class="co-card"><h1>Decisiones distintas entre equipos</h1><p class="co-muted">${list.length ? 'Dos equipos decidieron distinto sobre lo mismo sin haber visto la decisión del otro. Hasta que elijas, ninguna de las dos se aplica.' : 'No hay decisiones por resolver.'}</p></section>
  ${list.map(d => { const id = P.canon(d.target).split('#')[0], l = P.lots.get(id); return `<section class="co-card" data-conflict="${esc(d.type)}|${esc(d.target)}"><h2>${l ? lotName(l) : esc(d.target.replace('|', '-'))}</h2><div class="co-list">${d.conflict.map((h, i) => `<article class="co-item"><p>${head(h)}</p><div><button class="co-btn${i ? '' : ' co-btn--main'}" data-act="resolver" data-type="${esc(d.type)}" data-target="${esc(d.target)}" data-pick="${i}">Usar esta</button></div></article>`).join('')}</div>${l ? `<div><a class="co-link" href="#/lote/${encodeURIComponent(id)}">Ver el lote</a></div>` : ''}</section>`; }).join('')}`;
}
export async function datos() {
  if (pending) return review();
  const backup = await sharing(), est = await navigator.storage?.estimate?.().catch(() => null), persisted = await navigator.storage?.persisted?.().catch(() => false), share = !!navigator.canShare?.({files: [new File(['x'], 'x.txt', {type: 'text/plain'})]});
  const auto = S.sync.configured, manual = auto ? ['<details class="co-det"><summary>Respaldo y paso manual entre equipos</summary>', '</details>'] : ['', ''];
  return `${syncCard()}<section class="co-card"><nav class="co-todo" aria-label="Datos">${publishes() ? `<a href="#/cargar"><span>Cargar reporte de báscula</span>${ICON.ir}</a>` : ''}<a href="#/fuentes"><span>Conciliación de fuentes</span>${ICON.ir}</a><a href="#/conciliar"><span>Códigos de báscula</span>${ICON.ir}</a><a href="#/auditoria"><span>Auditoría de báscula</span>${ICON.ir}</a>${publishes() ? '' : `<a href="#/cargar"><span>Archivos de cosecha</span>${ICON.ir}</a>`}</nav></section>
  <section class="co-card"><h2>Pantalla</h2>${seg('tema', THEMES, theme(), 'Tema de la pantalla')}</section>
  ${manual[0]}<section class="co-card"><h${auto ? 2 : 1}>Pasar datos al otro equipo</h${auto ? 2 : 1}><ol style="margin:0;padding-left:20px" class="co-list"><li>${share ? 'Tocá «Enviar al otro equipo» y mandate el archivo por WhatsApp, correo o Drive.' : 'Guardá el archivo y mandátelo por WhatsApp, correo o Drive.'}</li><li>En el otro equipo abrí Cosecha, entrá a «Datos» y elegí el archivo.</li><li>Revisá qué se agrega y tocá «Unir los datos».</li></ol>
  <div class="co-row">${share ? '<button class="co-btn co-btn--main" data-act="enviar">Enviar al otro equipo</button>' : ''}<button class="co-btn${share ? '' : ' co-btn--main'}" data-act="respaldar">Guardar respaldo en este equipo</button></div>
  <p class="co-small co-muted">Unir nunca borra ni duplica. El archivo no va cifrado: mandátelo solo a vos.</p></section>
  ${S.reader ? '' : `<section class="co-card"><h2>Recibir del otro equipo o recuperar un respaldo</h2>${picker('Elegir el paquete', 'El archivo termina en .txt')}</section>`}${manual[1]}
  <section class="co-card"><h2>Este equipo</h2>${facts([['Nombre', esc(S.device)], ['Último respaldo o envío', backup.at ? moment(backup.at) : 'Nunca'], [S.sync.configured ? 'Cambios sin respaldo ni publicar' : 'Cambios sin respaldo ni enviar', num(backup.pending, 0)], S.own ? ['Registros propios sin uso', num(S.own, 0)] : null, ['Archivos, cargas y decisiones', `${S.data.sources.length}, ${S.data.loads.length} y ${S.data.decisions.length}`], ['Espacio de la app', est?.usage ? `${num(est.usage / 1048576, 0)} MB` : '—'], ['Protección del navegador', persisted ? 'Activa' : 'El navegador podría borrar datos si falta espacio: guardá respaldos']])}${seasonPicker()}</section>`;
}
export async function makePackage() {
  const at = new Date().toISOString(), data = await db.readEvery(), text = await pack(data, {createdAt: at, device: S.device}), hm = moment(at).slice(-5).replace(':', '');
  // Un respaldo que la app no pudiera volver a leer, o al que le faltara algo, no se entrega ni se marca como hecho.
  const back = await unpack(text), sign = d => ['sources', 'loads', 'decisions'].map(k => d[k].map(x => JSON.stringify(x)).sort().join('\n')).join('\n\n'); if (sign(back.data) !== sign(data)) throw Error('El respaldo no quedó igual a los datos del equipo.');
  return {name: `Cosecha_${S.zafra.replace('/', '-')}_${date(civil(at))}_${hm}.txt`, text, at, data};
}
export async function deliver(p, how) {
  if (how === 'enviar') { try { await navigator.share({files: [new File([p.text], p.name, {type: 'text/plain'})], title: p.name}); } catch (e) { if (e.name === 'AbortError') return false; download(p.name, p.text); toast('No se pudo compartir; el archivo quedó en Descargas.', 7000); } }
  else { download(p.name, p.text); toast(`Respaldo guardado: ${p.name}`, 6000); }
  await markShared(p.data, p.at); return true;
}
export {FIELDS};
