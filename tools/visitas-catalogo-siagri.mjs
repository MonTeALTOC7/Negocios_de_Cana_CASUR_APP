// Genera modules/visitas/js/catalog-siagri.js: catálogo LIVIANO de productos y labores derivado (solo lectura) del
// conjunto oficial del módulo Insumos (modules/insumos/data/bootstrap.json, origen SIAGRI). No copia eventos,
// productores, cantidades ni reservas: solo código, descripción, unidad y labores en que se usó cada producto.
// Uso: node tools/visitas-catalogo-siagri.mjs [--check]
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const SRC = 'modules/insumos/data/bootstrap.json', OUT = 'modules/visitas/js/catalog-siagri.js';
const raw = fs.readFileSync(SRC), data = JSON.parse(raw), meta = JSON.parse(fs.readFileSync('modules/insumos/data/metadata.json', 'utf8'));
const labors = new Map(), uses = new Map(), products = new Map();
for (const e of data.events) labors.set(e.labor, e.labor_nombre);
const laborOf = new Map(data.events.map(e => [e.event_id, e.labor]));
for (const p of data.products) {
  if (!products.has(p.producto_codigo)) products.set(p.producto_codigo, {code: p.producto_codigo, name: String(p.producto_desc).replace(/\s+/g, ' ').trim(), unit: p.unidad_medida});
  const l = laborOf.get(p.event_id); if (l) (uses.get(p.producto_codigo) ?? uses.set(p.producto_codigo, new Set()).get(p.producto_codigo)).add(l);
}
// Tipo de solicitud sugerido por las labores en que se aplicó el producto (solo para filtrar sugerencias).
const TYPE_BY_LABOR = {CQM: 'herbicidas', CMM: 'herbicidas', CQP: 'insecticidas', CAP: 'insecticidas', AAM: 'madurantes', AIN: 'madurantes', MAN: 'fertilizantes', MEC: 'fertilizantes', FCC: 'fertilizantes', FFM: 'fertilizantes', FRR: 'fertilizantes', FTS: 'fertilizantes'};
const list = [...products.values()].map(p => { const ls = [...(uses.get(p.code) || [])].sort(); const types = [...new Set(ls.map(l => TYPE_BY_LABOR[l]).filter(Boolean))].sort(); return {...p, labors: ls, types}; }).sort((a, b) => a.name.localeCompare(b.name, 'es'));
const out = `/* GENERADO por tools/visitas-catalogo-siagri.mjs — no editar a mano.
   Catálogo oficial de referencia (solo código, descripción, unidad y labores), derivado de ${SRC}
   (${meta.archivo_fuente}, corte ${meta.fecha_corte}, SHA-256 ${createHash('sha256').update(raw).digest('hex').slice(0, 16)}…).
   No es una integración con SIAGRI: sirve para sugerir nombres exactos. Lo escrito a mano se marca como «manual». */
export const SIAGRI_SOURCE = Object.freeze(${JSON.stringify({file: meta.archivo_fuente, cutoff: meta.fecha_corte, sha256: createHash('sha256').update(raw).digest('hex')})});
export const SIAGRI_LABORS = Object.freeze(${JSON.stringify(Object.fromEntries([...labors].sort()))});
export const SIAGRI_PRODUCTS = Object.freeze(${JSON.stringify(list).replace(/\},\{/g, '},\n  {')});
`;
if (process.argv.includes('--check')) { if (fs.readFileSync(OUT, 'utf8') !== out) throw Error('catalog-siagri.js desactualizado: node tools/visitas-catalogo-siagri.mjs'); console.log('catalog-siagri.js al día'); }
else { fs.writeFileSync(OUT, out); console.log(`${OUT}: ${list.length} productos, ${labors.size} labores`); }
