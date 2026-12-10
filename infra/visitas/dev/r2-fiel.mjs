// SOLO PRUEBAS (1.5.4): comportamiento fiel del binding R2 en los dobles de prueba en Node.
// Como el R2 real con la opción sha256: calcula el SHA-256 de lo recibido, RECHAZA la escritura si no coincide (código
// 10037, sin guardar nada) y devuelve un objeto con size y checksums.sha256. Acepta bytes o un ReadableStream.
import crypto from 'node:crypto';

export async function toBytes(v) {
  if (v == null) return new Uint8Array(0);
  if (typeof v.getReader === 'function') return new Uint8Array(await new Response(v).arrayBuffer());
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
}
const hexOf = s => s == null ? null : typeof s === 'string' ? s.toLowerCase() : Buffer.from(s instanceof ArrayBuffer ? s : s.buffer).toString('hex');

/** Recibe el valor, verifica el SHA-256 declarado y devuelve {bytes, obj}. Lanza como R2 si no coincide. */
export async function r2Receive(key, value, opts = {}) {
  const bytes = await toBytes(value), digest = crypto.createHash('sha256').update(bytes).digest();
  const want = hexOf(opts.sha256);
  if (want && want !== digest.toString('hex')) throw new Error(`put: The SHA-256 checksum you specified did not match what we received. (10037)`);
  const sha256 = digest.buffer.slice(digest.byteOffset, digest.byteOffset + digest.byteLength);
  return {bytes, obj: {key, size: bytes.byteLength, checksums: {sha256}, httpMetadata: {contentType: opts.httpMetadata?.contentType || ''}}};
}
