/* La generación publicada sin el bloque «harvest» (plan oficial y reestimado de diciembre), para probar lo que pasa cuando el Maestro no lo trae: por
   ejemplo, con otra generación importada en el Módulo técnico. Se arma en memoria, con sus huellas; no escribe en el repositorio. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
module.exports = root => {
  const dir = path.join(root, 'modules/produccion/data'), crono = JSON.parse(fs.readFileSync(path.join(dir, 'cronologico.json'), 'utf8')), proof = JSON.parse(fs.readFileSync(path.join(dir, 'integrity.json'), 'utf8')); delete crono.harvest; crono.meta.generated = String(crono.meta.previousDataVersion).slice(0, 10).replaceAll('.', '-');   // la fecha de la programación anterior
  const files = {'cronologico.json': JSON.stringify(crono) + '\n', 'cronologico.js': 'window.CASUR_REMOTE_CRONO=' + JSON.stringify(crono) + ';\n'};
  for (const [n, c] of Object.entries(files)) proof.files[n] = crypto.createHash('sha256').update(c).digest('hex'); files['integrity.json'] = JSON.stringify(proof, null, 2) + '\n';
  return new Map(Object.entries(files).map(([n, c]) => [path.join(dir, n), Buffer.from(c)]));
};
