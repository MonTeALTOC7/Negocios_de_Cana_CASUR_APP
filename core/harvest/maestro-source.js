/* El plan de cosecha que ya publica el Maestro de Suertes (Cronológico), con la forma que lee el motor de cosecha.
   No es una copia ni otra base: se arma en memoria desde la generación vigente del Maestro (la misma que muestra Cronológico, oficial o
   la que se haya importado en el Módulo técnico) y nunca se guarda, se respalda ni se envía a otro equipo.

   Dos niveles, según lo que traiga la generación:
   1. Los campos por lote de Cronológico: área de molienda, TCH y toneladas (aforo oficial), fecha para cosecha y tipo de corte.
   2. El bloque «harvest», cuando la generación lo incorpora: el plan oficial y la estimación de diciembre tal como vienen en sus
      archivos (semana, frente, secuencia, condición, tramos). Lo escribe tools/plan-z2627/incorporar-cosecha.mjs. */
import {date} from './format.js';

const cut = v => { const t = String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); return /mecan/.test(t) ? 'Mecánico' : /manual/.test(t) ? 'Manual' : null; };
const at = day => `${String(day || '2000-01-01').slice(0, 10)}T12:00:00.000Z`;

/** Archivos base de la generación del Maestro. `view` es la vista de core/shared-data/maestro-central.js. */
export function maestroSources(view) {
  if (!view?.list?.length || !view.estimateSeason) return [];
  const out = [], base = {base: true, device: 'Maestro', zafra: view.estimateSeason, fileName: 'Maestro de Suertes', dataVersion: view.dataVersion}, h = view.harvest;
  const milling = view.list.filter(r => r.state.participatesMilling && r.identity.lotCode);
  // Sin ningún estimado utilizable (una importación que solo trae inventario) no hay plan que mostrar: cero toneladas sería un dato falso.
  const usable = r => r.estimate.status === 'usable';
  if (milling.some(usable)) out.push({...base, id: 'maestro:' + view.dataVersion, derived: true, loadedAt: at(view.generatedAt), start: null, aforoDate: view.aforoDate, planDate: milling.some(r => r.layers.plan?.date?.iso) ? view.generatedAt : null,
    parts: {plan: milling.map(r => ({code: r.identity.lotCode, name: r.farm.name, zone: r.farm.zone, variety: r.attributes.variety, category: 'CASUR', // La misma cuenta de Cronológico (participation): área de molienda por TCH.
      area: r.areas.milling, tch: usable(r) ? r.estimate.tch : null, tons: usable(r) ? r.areas.milling * r.estimate.tch : null, ...(usable(r) ? {} : {noEstimate: true}),   // programado, sin toneladas con que comparar
      week: null, day: r.layers.plan?.date?.iso || null, front: null, sequence: null, cutType: cut(r.layers.plan?.cut), condition: null, age: r.layers.plan?.calculatedAge ?? null}))}});
  if (h?.parts && h.season === view.estimateSeason) {
    // El bloque no repite los nombres que ya están en el catálogo: se completan con el Maestro.
    const names = new Map(view.list.map(r => [String(r.identity.lotCode).toUpperCase(), r])), full = rows => rows.map(r => { const m = names.get(r.code); return m ? {...r, name: r.name ?? m.farm.name, zone: r.zone ?? m.farm.zone, variety: r.variety ?? m.attributes.variety} : r; });
    out.push({...base, id: `maestro:${view.dataVersion}:cosecha`, loadedAt: at(h.generatedAt), start: h.start || null, planDate: h.planDate || null, decemberDate: h.decemberDate || null, parts: Object.fromEntries(Object.entries(h.parts).map(([k, rows]) => [k, full(rows)]))});
  }
  return out;
}
/** De dónde sale la referencia oficial y de qué fecha es: una línea, para pantallas y reportes. */
export function officialNote(program) {
  const s = program?.parts.plan?.source; if (!s) return '';
  if (s.derived) return [s.aforoDate ? `Oficial: estimado del ${date(s.aforoDate)}` : 'Oficial: Maestro de Suertes', s.planDate ? `programación del ${date(s.planDate)}` : ''].filter(Boolean).join(' · ');
  return s.base ? `Oficial: plan de cosecha${s.planDate ? ` del ${date(s.planDate)}` : ''}` : '';
}
/** Fecha del programa que se está usando, para el pie de la programación. */
export const planDateOf = program => { const s = program?.parts.plan?.source; return s?.base && s.planDate ? s.planDate : null; };
