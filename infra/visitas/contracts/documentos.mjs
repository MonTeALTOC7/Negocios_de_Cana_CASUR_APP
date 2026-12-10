/* Contrato de soportes documentales sincronizados (Visitas 1.5.2; política de archivos 1.5.3, propuesta r3). Módulo PURO, sin dependencias, compartido por:
   - las pruebas de la propuesta SQL (supabase/propuestas/20261210000100_visitas_documentos.sql), que verifican que el
     servidor acepta exactamente lo que este contrato produce y rechaza lo demás;
   - la futura activación del cliente (modules/visitas/js/documents.js), que hoy mantiene DOC_SYNC.enabled = false.
   El servidor NO confía en este módulo: repite cada regla en records_guard. Este archivo documenta y prueba la paridad.

   Modalidades (campo `mode` del documento):
   | Modalidad | Copia en el servidor | Condición válida |
   | app       | OBLIGATORIA          | copySha256 válido + copyType permitido + copySize coherente + blob registrado con ese tamaño y tipo + el usuario posee el archivo |
   | carpeta   | NO (solo metadatos)  | sin copySha256, copyType ni copySize > 0; el original vive solo en la carpeta local del equipo de origen |
   | hibrido   | OBLIGATORIA          | como «app»; el original además queda en la carpeta local |
   | hibrido + copyException «pdf-grande» | NO (solo metadatos) | PDF original > 2,5 MiB: no hay copia sincronizable |
   Cualquier otra modalidad (o su ausencia) se rechaza. La ausencia de SHA-256 NO prueba que el documento sea solo local:
   la modalidad lo declara y el servidor la contrasta.

   Estados de la copia (vista del cliente):
   - «solo-metadatos»: carpeta, o híbrido con excepción. Nunca se ofrece como archivo disponible en otro equipo.
   - «obligatoria-pendiente»: requiere copia y aún no se confirmó su carga (el servidor responde «Falta la copia verificada»).
   - «registrada»: la copia está en el servidor (PUT del Worker aceptado) y los metadatos fueron aceptados.
   - «sin-copia-local»: requiere copia pero el equipo ya no la tiene (error: no se sincroniza; se informa).

   Política de archivos 1.5.3 (fotos Y documentos; independiente de ACCEPT_DOCUMENTS; la aplica el servidor):
   - POSESIÓN (visitas.blob_grants) solo por: carga verificada (register_blob firmado), conciliación de un administrador
     (admin_resolve_upload), deduplicación demostrando el contenido completo (PUT con SHA verificado → claim_blob firmado),
     respaldo histórico desde uploaded_by («existente») o confirmación manual con motivo (admin_confirm_file, «revision»).
     Conocer un SHA-256 o recibir «exists» NUNCA da posesión.
   - ESCRIBIR un registro photos/documents que crea o CAMBIA el archivo exige que el actor Y el autor del registro lo posean
     (el administrador está exento). Editar sin cambiar el SHA no exige posesión; la RLS de alcance sigue decidiendo.
   - Una foto solo puede referir un blob image/* (nunca un PDF ni la imagen de otro documento ajeno: además exige posesión).
   - LEER un archivo: administrador, poseedor, o quien ve (RLS) un registro que lo refiere cuyo autor lo posee. Perfil activo
     obligatorio. Las asociaciones históricas sin posesión del autor no abren el archivo a nadie; se listan
     (admin_unverified_files) sin borrarse ni cambiar de dueño.
   - HEAD 200 solo al poseedor; el lector no poseedor sube los bytes una vez para acreditarse (sin almacenamiento duplicado). */
export const PHOTO_TYPES = Object.freeze(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif']);   // igual que IMAGE_TYPES del Worker
export const GRANT_SOURCES = Object.freeze(['existente', 'carga', 'duplicado', 'conciliacion', 'revision']);

export const DOC_MODES = Object.freeze(['app', 'carpeta', 'hibrido']);
export const COPY_TYPES = Object.freeze(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
export const PDF_COPY_LIMIT = 2.5 * 1024 * 1024;            // igual que modules/visitas/js/documents.js
export const COPY_MAX = 26214400;                             // tope absoluto de un blob (restricción de visitas.blobs)
export const COPY_EXCEPTIONS = Object.freeze({'pdf-grande': 'PDF mayor que el límite de la copia: solo el original en la carpeta local'});
export const PARENT_STORES = Object.freeze(['visits', 'findings', 'followups']);
const SHA_RE = /^[0-9a-f]{64}$/, ID_RE = /^[a-z]+-[A-Za-z0-9-]{1,80}$/;
/* Rutas: solo relativas a la carpeta elegida por el usuario. Nunca rutas absolutas del equipo. */
const ABSOLUTE_RE = /^(\/|\\|~)|^[A-Za-z]:|(^|[/\\])\.\.([/\\]|$)/;
export const isRelativeFolderPath = p => typeof p === 'string' && p.length > 0 && p.length <= 200 && !ABSOLUTE_RE.test(p);

/** «requerida» | «solo-metadatos» | «invalida» según la modalidad declarada. */
export function copyPolicy(doc) {
  if (!DOC_MODES.includes(doc?.mode)) return 'invalida';
  if (doc.mode === 'carpeta') return 'solo-metadatos';
  if (doc.mode === 'hibrido' && doc.copyException) return 'solo-metadatos';
  return 'requerida';
}

/** Estado de la copia para mostrar al usuario (no sustituye la validación del servidor). */
export function copyState(doc, {remoteRegistered = false} = {}) {
  const policy = copyPolicy(doc);
  if (policy === 'invalida') return 'invalida';
  if (policy === 'solo-metadatos') return 'solo-metadatos';
  if (!doc.copySha256 && !doc.copy) return 'sin-copia-local';
  return remoteRegistered ? 'registrada' : 'obligatoria-pendiente';
}

/** Errores de contrato de una carga ya preparada (los mismos que aplica records_guard). Lista vacía = válida. */
export function validateDocumentPayload(d) {
  const e = [], policy = copyPolicy(d);
  if (policy === 'invalida') e.push('modalidad');
  if (!PARENT_STORES.includes(d?.recordStore) || !ID_RE.test(String(d?.recordId || ''))) e.push('registro-asociado');
  if (d?.copyException != null && !(d.copyException === 'pdf-grande' && d.mode === 'hibrido' && d.originalType === 'application/pdf' && Number(d.originalSize) > PDF_COPY_LIMIT)) e.push('excepcion');
  if (policy === 'solo-metadatos' && (d.copySha256 != null || d.copyType != null || Number(d.copySize || 0) !== 0)) e.push('copia-declarada');
  if (policy === 'requerida') {
    if (!SHA_RE.test(String(d.copySha256 ?? ''))) e.push('sha256');
    if (!COPY_TYPES.includes(d.copyType)) e.push('tipo');
    if (!Number.isInteger(d.copySize) || d.copySize < 1 || d.copySize > COPY_MAX) e.push('tamano');
  }
  if (d?.folderPath != null && !isRelativeFolderPath(d.folderPath)) e.push('ruta');
  if (d?.originalSha256 != null && !SHA_RE.test(String(d.originalSha256))) e.push('sha256-original');
  for (const k of ['copy', 'thumb', 'blob']) if (d && k in d) e.push('binario:' + k);
  return e;
}

/** Convierte un documento local (IndexedDB «documents», incluidos los creados por 1.5.0 y 1.5.1) en la carga de
    metadatos que se enviará DESPUÉS de confirmar la copia. Quita los binarios, fija el productor desde el registro
    padre, declara la excepción «pdf-grande» cuando corresponde y nunca transmite rutas absolutas. */
export function documentForSync(local, {parent = null} = {}) {
  const {copy, thumb, blob, ...rest} = local || {};
  const out = {...rest};
  const pcode = parent?.producer?.code ?? local?.producer?.code ?? local?.producerCode ?? null;
  out.producer = pcode ? {code: String(pcode), ...(parent?.producer?.name || local?.producerName ? {name: parent?.producer?.name || local.producerName} : {})} : null;
  out.producerCode = pcode ? String(pcode) : null;
  if (out.mode === 'hibrido' && !out.copySha256 && out.originalType === 'application/pdf' && Number(out.originalSize) > PDF_COPY_LIMIT) out.copyException = 'pdf-grande';
  if (copyPolicy(out) === 'solo-metadatos') { out.copySha256 = null; out.copyType = null; out.copySize = 0; }
  if (out.folderPath != null && !isRelativeFolderPath(out.folderPath)) out.folderPath = null;
  return out;
}

/** Pasos de sincronización de un documento, en orden: primero la copia (PUT /v1/blobs/:sha, que verifica tipo,
    estructura y SHA-256; si el contenido ya existía, el Worker registra que este usuario lo posee), después los
    metadatos (POST /v1/changes). Sin copia obligatoria, solo metadatos. */
export function syncPlan(local, opts) {
  const payload = documentForSync(local, opts), policy = copyPolicy(payload), steps = [];
  if (policy === 'invalida') return {payload, policy, steps, error: 'Modalidad documental desconocida'};
  if (policy === 'requerida') {
    if (!local?.copy) return {payload, policy, steps, error: 'La copia obligatoria no está en este equipo'};
    steps.push({step: 'subir-copia', sha256: payload.copySha256, size: payload.copySize, type: payload.copyType});
  }
  steps.push({step: 'enviar-metadatos', store: 'documents', id: payload.id});
  return {payload, policy, steps, error: null};
}
