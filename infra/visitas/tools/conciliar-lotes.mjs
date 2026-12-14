// Conciliación de originales pendientes en LOTES SUCESIVOS pequeños (1.5), para acotar el CPU por invocación del Worker.
// Uso (administrador; el token NO se escribe en la línea de comandos ni en el repositorio):
//   VISITAS_ADMIN_TOKEN=<jwt de administrador> node infra/visitas/tools/conciliar-lotes.mjs https://<worker-qa> [lote=5] [máximo=100] [pausa_ms=1500]
// Cada llamada es POST /v1/admin/reconcile?limit=<lote>. Se detiene cuando el Worker informa `more: false`, al llegar al
// máximo o ante el primer error (no reintenta en bucle). Imprime un resumen por lote; no borra nada.
const [base, lote = '5', maximo = '100', pausa = '1500'] = process.argv.slice(2);
const token = process.env.VISITAS_ADMIN_TOKEN;
if (!base || !token) { console.error('Uso: VISITAS_ADMIN_TOKEN=… node conciliar-lotes.mjs URL_WORKER [lote] [máximo] [pausa_ms]'); process.exit(2); }
const total = {lotes: 0, checked: 0, registered: 0, released: 0, mismatch: 0, errors: 0, busy: 0, none: 0};
for (let done = 0; done < Number(maximo);) {
  const r = await fetch(new URL('/v1/admin/reconcile?limit=' + Number(lote), base), {method: 'POST', headers: {Authorization: 'Bearer ' + token}});
  const body = await r.json().catch(() => ({}));
  if (!r.ok) { console.error(`Lote ${total.lotes + 1}: HTTP ${r.status} ${body.error || body.message || ''}`); process.exitCode = 1; break; }
  total.lotes++; for (const k of Object.keys(total)) if (k !== 'lotes') total[k] += body[k] || 0;
  console.log(`Lote ${total.lotes}: revisados ${body.checked} · registrados ${body.registered} · liberados ${body.released} · diferencias ${body.mismatch} · errores ${body.errors} · más: ${body.more ? 'sí' : 'no'}`);
  done += body.checked || 0;
  if (!body.more || !body.checked) break;
  await new Promise(res => setTimeout(res, Number(pausa)));
}
console.log('Total:', JSON.stringify(total));
