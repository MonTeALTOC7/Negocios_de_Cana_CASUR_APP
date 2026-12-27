/* Tablero de productores: qué está en cosecha, qué ya finalizó y con qué resultado; y el cierre de lotes. Todas las cifras salen de results.js. */
import {esc, num, pct, signed, date, plural} from '../../../core/harvest/format.js';
import {weekShort} from '../../../core/harvest/program.js';
import {S} from './state.js';
import {NAME, totalNotes} from './compare.js';
import {byFarm, total, tone, unitResult, comparative, delivered, entries, sorted, SORTS} from './results.js';
import {clusters, STATES} from './metrics.js';

const T = v => v === null || v === undefined ? '—' : num(v), D = v => v === null || v === undefined ? '—' : signed(v), P = v => v === null || v === undefined ? '—' : signed(v * 100, 1) + ' %', day = v => v ? date(v.slice(0, 10)).slice(0, 6) : '';
const toned = (text, v) => `<i class="co-v" data-v="${tone(v)}">${text}</i>`, url = id => '#/lote/' + encodeURIComponent(id);
/** Diferencia de un resultado: verde o rojo con flecha si es definitivo. */
const dif = (text, v, final) => `<i class="co-v${final ? ' co-v--arrow' : ''}" data-v="${final ? tone(v) : 'same'}">${text}</i>`, S1 = v => v === null || v === undefined ? '—' : num(v * 100, 1) + ' %', mark = c => c.backup ? ' †' : '';
/** Columnas de cada sección: [rótulo, rótulo corto, celda, grupo]. Las mismas del informe y del Excel. */
export const RESULT = [['Área (ha)', 'Área', c => T(c.area)], ['Estimado', 'TCH est.', c => T(c.tchEst) + mark(c), 'TCH'], ['Real', 'TCH real', c => `<b>${T(c.tchReal)}</b>`, 'TCH'], ['Diferencia', 'Dif. TCH', c => dif(D(c.dTch), c.dTch, c.rated), 'TCH'],
  ['Estimadas', 't est.', c => T(c.tEst), 'Toneladas'], ['Reales', 't reales', c => `<b>${T(c.tReal)}</b>`, 'Toneladas'], ['Diferencia', 'Dif. t', c => dif(D(c.dT), c.dT, c.rated), 'Toneladas'], ['Variación % TCH', 'Var. TCH', c => dif(P(c.varTch), c.varTch, c.rated)]];
export const OPEN = [['Área (ha)', 'Área', c => T(c.area)], ['TCH estimado', 'TCH est.', c => T(c.tchEst) + mark(c)], ['Estimadas', 't est.', c => T(c.tEst), 'Toneladas'], ['Recibidas', 't recibidas', c => `<b>${T(c.tReal)}</b>`, 'Toneladas'], ['% recibido', '% recibido', c => S1(c.share), 'Toneladas'], ['Área trabajada', 'Trabajada', c => T(c.worked)], ['Primer ingreso', 'Primero', c => day(c.first) || '—'], ['Último ingreso', 'Último', c => day(c.last) || '—']];
const WAIT = [['Área (ha)', 'Área', c => T(c.area)], ['TCH estimado', 'TCH est.', c => T(c.tchEst) + mark(c)], ['Toneladas estimadas', 't est.', c => `<b>${T(c.tEst)}</b>`], ['Semana', 'Semana', (c, u) => esc(u?.week || '—')], ['Frente', 'Frente', (c, u) => esc(u?.front || '—')], ['Corte', 'Corte', (c, u) => esc(u?.cut || '—')]];
const KINDS = {final: ['Resultados finalizados', 'finalizadas', RESULT, 'TOTAL FINALIZADO'], cosecha: ['En cosecha', 'en-cosecha', OPEN, 'TOTAL EN COSECHA'], pendiente: ['Pendientes', 'pendientes', WAIT, 'TOTAL PENDIENTE']};
const cells = (cols, c, u) => cols.map(([, l, f]) => `<span data-l="${l}">${f(c, u)}</span>`).join('');
/** Encabezado de una tabla del tablero, doble si sus columnas se agrupan. */
const headOf = (cols, first) => { const spans = []; for (const c of cols) { const g = c[3] || '', s = spans.at(-1); if (g && s?.g === g) s.n++; else spans.push({g, n: 1}); } return `${spans.some(s => s.g) ? `<div class="co-rt__r co-rt__h co-rt__h--group" aria-hidden="true"><span></span>${spans.map(s => `<span${s.g ? ' class="co-rt__gr"' : ''} style="grid-column:span ${s.n}">${s.g}</span>`).join('')}</div>` : ''}<div class="co-rt__r co-rt__h" aria-hidden="true"><span>${first}</span>${cols.map(c => `<span>${c[0]}</span>`).join('')}</div>`; };
/** Casilla que elige uno o varios lotes a la vez (un lote, un bloque o los de una finca en esa sección). */
export const picker = (rows, label) => { const ids = rows.map(r => r.id), n = ids.filter(i => S.selected.has(i)).length; return `<input type="checkbox" class="co-pickbox" data-select="${esc(ids.join(' '))}" data-casur-query aria-label="Elegir ${esc(label)}"${n === ids.length ? ' checked' : ''}${n && n < ids.length ? ' data-some' : ''}>`; };
const infoOf = rows => { const l = rows.map(r => r.lot), w = l.map(x => x.week).find(x => x?.week || x?.day); return {week: w ? (w.week ? (w.byDate ? weekShort(w) : 'Sem. ' + w.week) : date(w.day).slice(0, 6)) : '', front: l.map(x => x.front).find(Boolean), cut: l.map(x => x.cutType).find(Boolean)}; };
/** Los lotes y bloques de una finca dentro de una sección. */
export function farmLots(kind, units) {
  const cols = KINDS[kind][2], live = kind === 'cosecha';
  return sorted(entries(units, S.calc.blocks), S.boardSort).map(e => { const tags = `${e.units.some(u => u.suggested) ? ' <em class="co-tag">Cierre sugerido</em>' : ''}${e.units.some(u => u.late) ? ' <em class="co-tag">Entró caña después</em>' : ''}${e.c.why === 'area' || e.c.missing ? ' <em class="co-tag">Falta confirmar el área</em>' : ''}`, to = e.block ? '#/bloque/' + encodeURIComponent(e.block) : url(e.id);
    return `<div class="co-rt__r co-rt__r--lot${e.kids.length ? ' co-rt__r--block' : ''}"><span class="co-rt__n">${picker(e.rows, e.name)}<a href="${to}">${esc(e.name)}</a>${e.sub ? `<small>${esc(e.sub)}</small>` : ''}${kind === 'final' && e.c.last ? `<small>${day(e.c.first)} al ${day(e.c.last)}</small>` : ''}${tags}${live ? `<button type="button" class="co-link" data-act="finalizar" data-ids="${esc(e.rows.map(r => r.id).join(','))}">Finalizar</button>` : ''}</span>${cells(cols, e.c, infoOf(e.rows))}</div>${e.kids.map(x => `<div class="co-rt__r co-rt__r--kid"><span class="co-rt__n"><a href="${url(x.id)}">${esc(x.name)}</a>${x.tickets ? `<small>${plural(x.tickets, 'boleto')}</small>` : ''}</span>${cells(cols, x.c, infoOf(x.rows))}</div>`).join('')}`; }).join('');
}
/** Los lotes de un bloque con su total, en la misma tabla del tablero. */
export const lotsTable = (kids, all, done) => { const kind = done ? 'final' : 'cosecha', cols = KINDS[kind][2], row = (n, c, cls = '') => `<div class="co-rt__r${cls}"><span class="co-rt__n">${n}</span>${cells(cols, c)}</div>`; return `<div class="co-rt co-rt--plain" data-cols="${kind}">${headOf(cols, 'Lote')}${kids.map(e => row(`<a href="${url(e.id)}">${esc(e.name)}</a><small>${plural(e.tickets, 'boleto')}</small><span class="co-pill" data-s="${esc(e.rows[0].state)}">${esc(STATES[e.rows[0].state] || '')}</span>`, e.c)).join('')}${row(`<b>TOTAL</b><small>${plural(kids.reduce((n, e) => n + e.tickets, 0), 'boleto')}</small>`, all, ' co-rt__r--total')}</div>`; };
const unitsOf = (R, kind) => kind === 'pendiente' ? R.pending.units : delivered(R, kind);
/** Una sección: fincas que se abren para ver sus lotes y bloques, y el total. Las cerradas se dibujan recién al abrirlas. */
function section(R, kind, one) {
  const units = unitsOf(R, kind); if (!units.length) return ''; const [title, id, cols, totalName] = KINDS[kind], farms = sorted(byFarm(units).map(f => ({...f, c: comparative(f)})), S.boardSort), all = comparative({units}), shut = kind === 'pendiente' && !one, open = f => one || S.openFarms.has(kind + f.farm) || (kind !== 'pendiente' && farms.length === 1);
  const body = `<div class="co-rt" data-cols="${kind}">${headOf(cols, one ? 'Lote' : 'Finca y lote')}
  ${farms.map(f => `<details class="co-rt__g" data-farm="${esc(kind + f.farm)}" data-kind="${kind}" data-key="${esc(f.farm)}"${open(f) ? ' open' : ''}><summary class="co-rt__r"><span class="co-rt__n">${picker(f.units.flatMap(u => u.rows), f.name)}<b>${esc(f.name)}</b><small>${plural(f.lots, 'lote')}</small></span>${cells(cols, f.c, kind === 'pendiente' ? {week: infoOf(f.units.slice().sort((a, b) => (a.week?.week ?? 999) - (b.week?.week ?? 999))[0].rows).week, front: ' ', cut: ' '} : null)}</summary><div data-body>${open(f) ? farmLots(kind, f.units) : ''}</div></details>`).join('')}
  ${farms.length > 1 ? `<div class="co-rt__r co-rt__r--total"><span class="co-rt__n"><b>${totalName}</b></span>${cells(cols, all, {week: ' ', front: ' ', cut: ' '})}</div>` : ''}</div>${totalNotes(all).map(n => `<p class="co-small co-muted co-rt__note">${esc(n)}</p>`).join('')}`, count = `${plural(units.reduce((n, u) => n + u.lots, 0), 'lote')}${one ? '' : ' · ' + plural(farms.length, 'finca')}`;
  return shut ? `<section class="co-card" id="${id}"><details class="co-det co-sec" data-farm="sec-${kind}"${S.openFarms.has('sec-' + kind) ? ' open' : ''}><summary><h2>${title}</h2><span class="co-muted co-small">${count} · ${T(all.area)} ha · ${T(all.tEst)} t estimadas</span></summary>${body}</details></section>`
    : `<section class="co-card" id="${id}"><div class="co-row co-row--between"><h2>${title}</h2><span class="co-muted co-small">${count}</span></div>${body}</section>`;
}
export const board = (R, one = false) => { const x = ['final', 'cosecha', 'pendiente'].map(k => section(R, k, one)).join(''); return x && `<div class="co-row co-row--between co-order"><h2 class="co-sr">Resultados</h2><label class="co-field co-field--row">Ordenar por<select data-act-change="orden" data-casur-query>${Object.entries(SORTS).map(([k, v]) => `<option value="${k}"${(S.boardSort || 'finca') === k ? ' selected' : ''}>${v[0]}</option>`).join('')}</select></label></div>${x}`; };

/* ---------- Finalizar cosecha: uno, varios o un bloque ---------- */
/** Lotes que se cierran juntos: los elegidos y los que no se pueden separar de ellos. */
export function closing(ids) {
  const all = [...S.calc.rows.values()], want = new Set(ids), units = clusters(all, 'oficial').filter(u => u.unit.some(r => want.has(r.id)));
  // Un lote ya finalizado se vuelve a cerrar solo cuando se pide él mismo («Corregir cierre»): en una selección o un bloque conserva su fecha.
  const one = ids.length === 1 ? S.calc.rows.get(ids[0]) : null; return one?.manual?.value === 'final' ? [one] : units.flatMap(u => u.unit).filter(r => r.manual?.value !== 'final');
}
/** El lote necesita su área para cerrarse: trajo caña, o comparte la caña de su bloque o de su división. */
export const needsArea = r => { const had = id => { const x = S.calc.rows.get(id); return !!x && x.tons !== null; }; return r.tons !== null || (r.mixed ? r.mixed.lots.some(had) : !!r.joint?.pending && had(r.joint.with)); };
export function finalizeSheet(ids) {
  const rows = closing(ids); if (!rows.length) return null;
  const last = rows.map(r => r.last).filter(Boolean).sort().at(-1)?.slice(0, 10) || S.calc.cut?.date || '', cut = S.calc.cut?.date || '', first0 = rows.map(r => r.first).filter(Boolean).sort()[0]?.slice(0, 10) || '';
  // «Corregir cierre» trae la fecha ya guardada y la deja conservar, aunque quede fuera de los límites de hoy.
  const kept = rows.length === 1 && rows[0].manual?.value === 'final' ? rows[0].closedOn || '' : '', value = kept || last, top = [cut, last, kept].filter(Boolean).sort().at(-1) || '', first = kept && first0 && kept < first0 ? kept : first0;
  const item = r => { const l = r.lot, plan = l.plan?.area ?? null,   // «completa» es el área del plan oficial; un lote sin renglón propio escribe la suya
     has = r.harvested, full = !has || (plan !== null && Math.abs(has - plan) < 0.005), off = l.plan && !l.plan.noEstimate ? l.plan : null, mates = (r.united || []).map(id => rows.find(x => x.id === id)).filter(Boolean), part = rows.find(x => (x.united || []).includes(r.id)), split = mates.length > 0 || !!part, alone = !r.mixed && !r.joint?.pending && !split;   // un renglón del plan repartido en dos lotes: cada uno escribe su área
    const fullOn = full && plan !== null && !split;
    return `<fieldset class="co-fin" data-fin="${esc(r.id)}" data-need="${needsArea(r) ? 1 : ''}" data-tons="${alone && r.tons !== null ? r.tons : ''}" data-plan="${plan ?? ''}" data-tch="${off?.tch ?? ''}" data-off="${off?.tons ?? ''}"><legend><b>${esc(l.name || '')} · Lote ${esc(l.lot || l.code)}</b><span>${r.mixed ? 'Cargas mezcladas' : r.joint?.pending ? 'Resultado conjunto' : split ? `Un solo renglón del plan con el lote ${esc((mates[0] || part).lot.lot || '')}` : r.tons === null ? 'Sin entregas' : `${T(r.tons)} t`}</span></legend>
    <div class="co-fin__opt"><label class="co-check"><input type="radio" name="m|${esc(r.id)}" value="full"${fullOn ? ' checked' : ''}${plan === null ? ' disabled' : ''}><span>Toda el área${plan === null ? '' : ` · ${T(plan)} ha`}</span></label><label class="co-check"><input type="radio" name="m|${esc(r.id)}" value="other"${fullOn ? '' : ' checked'}><span>Otra área</span></label><input class="co-fin__ha" name="ha|${esc(r.id)}" type="number" inputmode="decimal" step="any" min="0.01" max="2000" value="${full ? '' : has ?? ''}" placeholder="ha" aria-label="Área cosechada en hectáreas"></div><output class="co-small"></output></fieldset>`; };
  const want = new Set(ids), added = rows.filter(r => !want.has(r.id)), kept0 = ids.map(i => S.calc.rows.get(i)).filter(r => r?.manual?.value === 'final' && !rows.includes(r)), idle = rows.filter(r => !needsArea(r)), code = l => l.map(r => esc(r.lot.lot || r.lot.code)).join(', ');
  const heads = [added.length ? `Se ${added.length === 1 ? 'agrega el lote' : 'agregan los lotes'} ${code(added)}: ${added.length === 1 ? 'comparte' : 'comparten'} la caña con lo elegido y se ${added.length === 1 ? 'cierra' : 'cierran'} en conjunto.` : '', kept0.length ? `${kept0.length === 1 ? 'El lote' : 'Los lotes'} ${code(kept0)} ya ${kept0.length === 1 ? 'está finalizado y no cambia' : 'están finalizados y no cambian'}.` : ''].filter(Boolean), ask = rows.length > 1 && idle.length > 0;
  return {title: rows.length === 1 ? 'Finalizar cosecha' : `Finalizar ${rows.length} lotes`, html: `<form data-form="finalizar" class="co-list">${heads.map(x => `<p class="co-small">${x}</p>`).join('')}${rows.map(item).join('')}${ask ? `<label class="co-check"><input type="checkbox" name="idle" required><span>Confirmo cerrar sin entregas ${idle.length === 1 ? 'el lote' : 'los lotes'} ${code(idle)}</span></label>` : ''}
  <input type="hidden" name="date" value="${esc(value)}"><p class="co-small co-muted">${first0 ? `Ingresos de caña: ${date(first0)} al ${date(last)}.` : 'Sin ingresos de báscula.'}</p><p class="co-small co-fin__err" data-err role="alert"></p>
  <div class="co-row"><button class="co-btn co-btn--main" data-confirm>${rows.length === 1 ? 'Finalizar cosecha' : `Finalizar ${rows.length} lotes`}</button><button type="button" class="co-btn" data-close>Cancelar</button></div></form>`};
}
/** Lo que resultaría con el área escrita: se muestra mientras se elige, sin guardar nada. */
export function finalizePreview(box) {
  const d = box.dataset, mode = box.querySelector('input[type=radio]:checked')?.value, ha = mode === 'full' ? Number(d.plan) : Number(String(box.querySelector('.co-fin__ha').value).replace(',', '.')), tons = d.tons === '' ? null : Number(d.tons), out = box.querySelector('output');
  const inp = box.querySelector('.co-fin__ha'); inp.hidden = inp.disabled = mode !== 'other';   // oculto no se valida ni bloquea el envío
  if (!(ha > 0) || tons === null) { out.textContent = tons === null ? '' : 'Escribí el área cosechada.'; return; }
  const tch = tons / ha, oTch = d.tch === '' ? null : Number(d.tch), oT = d.off === '' ? null : Number(d.off), plan = d.plan === '' ? null : Number(d.plan);
  out.innerHTML = `TCH ${T(tch)}${oTch === null ? '' : ` · ${toned(D(tch - oTch), tch - oTch)} contra ${T(oTch)}`}${oT === null ? '' : ` · ${toned(D(tons - oT) + ' t', tons - oT)}`}`;
}
/** Área cosechada de varios lotes en una sola hoja: cada uno con la suya. */
export function areasSheet(ids) {
  const rows = ids.map(i => S.calc.rows.get(i)).filter(Boolean); if (!rows.length) return null;
  return {title: rows.length === 1 ? 'Registrar área' : `Registrar área de ${rows.length} lotes`, html: `<form data-form="areas" class="co-list">${rows.map(r => `<label class="co-areas"><span><b>${esc(r.lot.name || '')} · Lote ${esc(r.lot.lot || r.lot.code)}</b><small>${r.lot.plan ? `Área del lote ${T(r.lot.plan.area)} ha` : ''}${r.tons === null ? '' : ` · ${T(r.tons)} t`}</small></span><input name="ha|${esc(r.id)}" data-area="${esc(r.id)}" type="number" inputmode="decimal" step="any" min="0.01" max="2000" value="${r.harvested ?? ''}" placeholder="ha" aria-label="Área cosechada del lote ${esc(r.lot.lot || r.lot.code)} en hectáreas"></label>`).join('')}
  <label class="co-check"><input type="checkbox" name="final"${rows.every(r => r.area?.data?.final) ? ' checked' : ''}><span>Área medida y definitiva</span></label><div class="co-row"><button class="co-btn co-btn--main">Guardar</button><button type="button" class="co-btn" data-close>Cancelar</button></div></form>`};
}
export {total, unitResult};
