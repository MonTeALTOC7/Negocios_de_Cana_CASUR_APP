// Genera el SQL del catálogo del Maestro (haciendas con su zona y suertes) a partir de la generación publicada del
// Cronológico (modules/produccion/data/cronologico.json). Es la fuente autorizada del alcance por zona en el servidor.
// Solo emite datos maestros ya publicados en la PWA (código, nombre, zona, suerte); nunca datos personales.
//   node infra/visitas/tools/generar-catalogo.mjs [ruta-al-cronologico.json] > catalogo.sql
//   psql "$DATABASE_URL" -f catalogo.sql
import fs from 'node:fs';
import path from 'node:path';

const here = path.dirname(new URL(import.meta.url).pathname);
const file = process.argv[2] || path.resolve(here, '../../../modules/produccion/data/cronologico.json');
// Mismas reglas de identidad que core/shared-data/maestro-central.js (canonicalFarm / canonicalLot).
export const canonicalFarm = v => { const t = String(v ?? '').trim().replace(/\.0+$/, ''); return /^\d+$/.test(t) ? String(Number(t)) : t.toUpperCase(); };
export const canonicalLot = v => { const t = String(v ?? '').trim().toUpperCase().replace(/\.0+$/, '').replace(/\s+/g, ''); const m = t.match(/^(\d+)([A-Z]*)$/); return m ? m[1].padStart(2, '0') + m[2] : t; };
const q = s => "'" + String(s).replace(/'/g, "''") + "'";

export function catalogFrom(crono) {
  const farms = new Map(), lots = new Set();
  for (const p of crono.producers || []) for (const d of p.details || []) {
    const code = canonicalFarm(d.permanentIdentity?.code ?? d.code), lot = canonicalLot(d.permanentIdentity?.lot ?? d.suerte), zone = d.zona ?? p.zone ?? null;
    if (!/^[0-9A-Z]{1,12}$/.test(code) || !/^\d{2,}[A-Z]*$/.test(lot) || !zone) continue;
    if (!farms.has(code)) farms.set(code, {code, name: d.name ?? p.name ?? code, zone});
    lots.add(`${code}|${lot}`);
  }
  return {farms: [...farms.values()].sort((a, b) => a.code.localeCompare(b.code, 'en', {numeric: true})), lots: [...lots].sort()};
}
export function catalogSql(crono) {
  const {farms, lots} = catalogFrom(crono), meta = crono.meta?.dataVersion || 'desconocida';
  return `-- Catálogo del Maestro (generación ${meta}): ${farms.length} haciendas, ${lots.length} suertes. Reemplaza el catálogo anterior sin tocar registros.\nbegin;\n`
    + `delete from visitas.catalog_suertes;\ndelete from visitas.catalog_haciendas;\n`
    + `insert into visitas.catalog_haciendas (producer_code, name, zone) values\n${farms.map(f => `  (${q(f.code)}, ${q(f.name)}, ${q(f.zone)})`).join(',\n')};\n`
    + `insert into visitas.catalog_suertes (lot_key, producer_code) values\n${lots.map(k => `  (${q(k)}, ${q(k.split('|')[0])})`).join(',\n')};\ncommit;\n`;
}
if (import.meta.url === `file://${process.argv[1]}`) process.stdout.write(catalogSql(JSON.parse(fs.readFileSync(file, 'utf8'))));
