# Visitas 1.5.3 · Cierre de seguridad de archivos y preparación definitiva para Work

Fecha: 10-Dic-2026 · Rama `claude/maestro-central-visitas` (PR #79) · Base 1.5.2 (`936273333f88`).

**Alcance:** solo backend, pruebas y documentación: la propuesta SQL r3, el Worker, el contrato, las herramientas y
las guías. El frontend servido sigue siendo el de 1.5.1 (`387e964`) sin cambios, así que no hay cambio de versión de la
app ni republicación de la preview.

No se aplicó nada en Supabase ni en Cloudflare. **No hay pruebas reales aprobadas:** todo lo de abajo se ejecutó en
aislamiento, con datos sintéticos. El respaldo real de QA sigue pendiente.

## 1. Diagnóstico

**Vulnerabilidad (preexistente desde 1.4, documentada en 1.5.2).** Cuatro piezas se combinaban:

1. `records_guard` solo comprobaba que el blob de una foto estuviera **registrado** (`blob_registered`), no quién lo
   poseía.
2. La política `blobs_read` permitía leer cualquier blob mencionado por **algún** registro `photos`, sin mirar de
   quién era el registro ni si su autor tenía el archivo.
3. El usuario B, conociendo solo el SHA-256 de una foto de A, podía crear su propio registro `photos` con ese SHA.
   Pasaba la RLS porque el registro era suyo y estaba en su alcance. Con eso obtenía `GET`, el enlace temporal y la
   descarga del original de A.
4. El `HEAD` del Worker respondía 200 a quien pudiera leer, así que B ni siquiera tenía que subir los bytes.

Se reprodujo en aislamiento sobre la base vigente: es la fase 1 de `tests/archivos-seguridad.test.mjs`. El registro
del ataque queda aceptado y B lee el original.

**Bypass cruzado fotos ↔ documentos.** Desde la ruta de fotos, B podía referir el SHA de un **PDF** o de la imagen de
un **documento** ajeno. La r2 solo protegía la ruta de documentos.

**Hallazgo de rendimiento.** La subconsulta de `blobs_read` corre bajo la RLS de `records`, y ahí PostgreSQL no puede
usar el índice por SHA (`->>` no es *leakproof*). Por eso evalúa `in_scope` sobre **todas** las fotos en cada lectura de
quien no es el autor: unos 110 ms por lectura con 2 000 fotos, y crece con la cantidad.

**Auditoría.**

| Pieza | Situación | En r3 |
|---|---|---|
| `records_guard` | fotos: solo `blob_registered`; documentos: posesión | posesión para ambos (`file_link_check`) |
| `blobs_read` | cualquier mención en `photos` | posesión del autor y RLS del registro, por índice |
| `blob_registered` / `reserve_upload` | responden `exists` a cualquiera | sin cambio: nunca dan posesión (oráculo de existencia aceptado, § 6) |
| `blob_grants` | solo la usaban los documentos | fuente única para fotos y documentos; nuevo origen `revision` |
| `register_blob` / `admin_resolve_upload` | acreditan `carga` / `conciliacion` | sin cambio |
| `claim_blob` | el Worker solo lo llamaba con `ACCEPT_DOCUMENTS` | siempre; queda auditado (`blob_claim`) |
| Firmas HMAC | `sha:tamaño:tipo:usuario:instante` | sin cambio: se reutilizan |
| Worker `HEAD` | 200 a quien puede leer | 200 solo al poseedor |
| Worker `GET` / enlace / descarga | `authorize_read` → `blobs_read` | igual, con la política corregida |

## 2. Corrección

- **Propuesta SQL r3:** `infra/visitas/supabase/propuestas/20261210000100_visitas_documentos.sql`. Es la r2 más las
  piezas siguientes. Su cabecera enumera los cambios respecto de la r2.
  - `visitas.holds_blob(sha, usuario)`.
  - `visitas.file_link_check(sha, sha_anterior, autor, tipo)`, que se invoca desde `records_guard` para fotos y desde
    `document_copy_check` para documentos.
    1. Si el archivo no cambia, no comprueba nada.
    2. Comprueba que el blob esté registrado.
    3. Comprueba que quien escribe lo posea; si no, `forbidden`.
    4. Comprueba que el autor del registro también lo posea.
    5. Solo para fotos, exige `image/*`, después de la posesión, para no revelar el tipo de un archivo ajeno.
  - `visitas.file_ref_visible(sha)`: búsqueda por índice con el predicado exacto de `records_read`. Una prueba de
    paridad lo compara con la evaluación por RLS.
  - Política `blobs_read` nueva.
  - `authorize_read` devuelve `held`.
  - `visitas_api.admin_unverified_files` y `visitas_api.admin_confirm_file`.
  - `visitas.operator_or_admin`, que permite usarlas desde el SQL editor sin abrirlas a otros roles.
  - Un recuento de asociaciones no verificables al aplicar, en `audit` y como NOTICE.
- **Reversión:** `...rollback.sql`.
  - Se niega si hay posesiones `duplicado` o `revision`, además de documentos o PDF.
  - Restituye todo de forma idéntica: lo verifica una instantánea, también con fotos cargadas bajo r3.
  - Lleva una advertencia explícita: revertir reabre la vulnerabilidad.
- **Worker** (`worker/src/index.js`):
  - Llama a `claim_blob` en toda deduplicación.
  - Si la base no tiene r3 (`PGRST202`), sigue como antes; cualquier otro error falla cerrado con 503 `CLAIM_PENDING`.
  - `HEAD` responde 404 a quien no posee el archivo.
  - Sin dependencias nuevas.
- **Emulador de desarrollo:** responde `PGRST202` (404) ante una función inexistente, como PostgREST real.
- **Herramientas:**
  - `tools/huella-visitas.sql` añade `posesiones`, `posesiones_md5` y `asociaciones_no_verificadas`.
  - `tools/medir-autorizacion-archivos.mjs` (nueva) mide el costo de la autorización en la base.
- **Cliente:** **sin cambios.** No hizo falta: el flujo vigente ya sube los bytes cuando `HEAD` no responde 200, y la
  descarga en otro equipo usa `GET`. `DOC_SYNC.enabled = false` y `documents` sigue fuera de `SYNC_STORES`.

## 3. Política final de autorización

Detalle normativo en `infra/visitas/DOCUMENTOS_WORK.md` § 1. Resumen:

- **Posesión:** solo por una de estas vías:
  - carga verificada (`carga`);
  - deduplicación con el contenido completo (`duplicado`);
  - conciliación de un administrador (`conciliacion`);
  - autoría histórica registrada por el servidor (`existente`);
  - confirmación manual con motivo (`revision`).

  Conocer un SHA o recibir `exists` no da posesión.
- **Escritura:** crear o cambiar el archivo de un registro exige que quien escribe **y** el autor lo posean. El
  administrador está exento. Editar sin cambiar el archivo no lo exige: decide la RLS de alcance. Mover un registro de
  productor, finca o suerte no amplía el acceso al archivo.
- **Lectura:** perfil activo, y además una de estas condiciones:
  - ser administrador;
  - poseer el archivo;
  - ver un registro que lo refiere cuyo autor lo posee.

  Revocar una asignación corta las lecturas y los enlaces nuevos al instante. Un enlace ya emitido vale hasta `exp`,
  como máximo 600 s.
- Nada de esto depende de `ACCEPT_DOCUMENTS`.

## 4. Tratamiento histórico

- Se acredita `existente` desde `blobs.uploaded_by`. No se acredita nada a partir de referencias de fotos.
- Fotos, SHA-256, registros, autoría, revisiones y respaldos quedan intactos (la prueba compara instantáneas).
- Las asociaciones cuyo autor no posee el archivo:
  - se cuentan al aplicar y se listan con `admin_unverified_files`;
  - **no** se borran ni cambian de dueño;
  - mientras no se confirmen, solo las leen el administrador y el poseedor;
  - el administrador puede confirmarlas una por una con un motivo, que queda auditado.
- El acceso legítimo se mantiene: autor, técnicos y supervisores con alcance, y administrador.

## 5. Pruebas (aislamiento)

`infra/visitas/tests/archivos-seguridad.test.mjs` cubre lo siguiente:

- Las fases 1 y 2.
- Los 16 escenarios exigidos.
- Confirmación histórica, paridad de `file_ref_visible` y uso de índice.
- Regresiones:
  - fotos de 1, 3 y 5 MB;
  - reenvío idempotente;
  - otro dispositivo;
  - *pull*;
  - conflicto;
  - cuota sin duplicar bytes.
- Deduplicación en workerd real.

Correspondencia con los escenarios:

| # | Escenario | Resultado esperado y verificado |
|---|---|---|
| 1 | A sube una foto y crea su registro | 201, `ok` |
| 2–4 | B conoce el SHA sin los bytes e intenta crear su foto | `forbidden`, también al cambiar el SHA de una foto propia |
| 5 | B descarga | 404 |
| 6 | B pide un enlace temporal | 404 |
| 7 | B sube el contenido completo | 201 `existed`, posesión `duplicado` |
| 8 | Sin almacenamiento duplicado | ningún PUT nuevo en R2; bytes de la cuota sin cambio |
| 9 | Técnico o supervisor autorizado lee una foto histórica | 200 (`HEAD` 404 si no la posee) |
| 10 | El supervisor edita sin reemplazar el archivo | `ok`, SHA intacto |
| 11 | Un usuario no autorizado modifica una asociación | `forbidden` |
| 12 | Ruta de fotos hacia un PDF ajeno | `forbidden`; si lo posee, `rejected` |
| 13 | Ruta de fotos hacia la imagen de un documento ajeno | `forbidden` |
| 14 | Sin perfil activo o sin perfil | 401 o 403 en lectura, `HEAD`, enlace y carga |
| 15 | Autorización retirada | lectura y enlace nuevos 404; el enlace previo vale hasta `exp` y vencido da 403 |
| 16 | Administrador | lee, asocia, concilia (acredita `conciliacion`), lista y confirma |

Otras suites ajustadas:

- `worker-documentos`: con documentos desactivados, la deduplicación de fotos también acredita la posesión.
- `documentos-integridad`: reversión de la r3 con fotos e instantánea exacta; se niega con `duplicado`.
- `respaldo`: huella y restauración con la r3 aplicada.

## 6. Resultados de QA

Ejecutadas el 10-Dic-2026 en el entorno de desarrollo, en aislamiento (PostgreSQL locales efímeros, API Supabase
emulada, Worker importado en Node y en workerd/Miniflare). **No** son pruebas reales de QA.

| Suite | PostgreSQL 16.15 | PostgreSQL 17.11 |
|---|---|---|
| `infra/visitas` completa (`npm test`) | 149/149 | 149/149 |
| de ella, `archivos-seguridad` (16 escenarios, fases, paridad, regresiones, workerd) | 13/13 | 13/13 |
| de ella, `documentos-integridad` (incl. reversión r3 exacta) | 14/14 | 14/14 |
| de ella, `worker-documentos` (PDF válidos e inválidos, app/carpeta/híbrido, conservación del SHA) | 39/39 | 39/39 |
| de ella, `respaldo` (antes y después de r3) | 2/2 | 2/2 |
| Raíz (`node --test tests/*.test.mjs`) | 223/223 | — |
| Release Gate local (`tools/release-gate-local.sh origin/main`) | OK | — |

Release Gate de CI: ver el PR #79. Frontend: `git diff 387e964 -- . ':!infra' ':!docs' ':!tests'` vacío.

SHA-256 de los archivos críticos: `infra/visitas/DOCUMENTOS_WORK.md` § 9.

| Archivo (`infra/visitas/…`) | SHA-256 |
|---|---|
| `worker/src/index.js` | `da9c26e781e2f7a95e5471ddd625b1c7261770baf8301de44aea8f1dd9fbe261` |
| `worker/src/pdf.js` | `532cd91bf12a96b24a546fddfa3293a0c6aee39aac2c857ce62329a206b2eeb3` |
| `supabase/propuestas/20261210000100_visitas_documentos.sql` | `1ad85ecc931c947df05e421460e395b124975da433850f12b09ff032e8e0155e` |
| `supabase/propuestas/20261210000100_visitas_documentos.rollback.sql` | `b28f18120edc28a5c5723c530306771dd0241ba3c3911d9d566d183464ad2dad` |
| `tools/huella-visitas.sql` | `6ee78bdc9649741740c9a6b64cec8e4cb4308c9f109ce5dc42fef5c2154b7c7d` |
| `tools/verificar-respaldo.mjs` | `8e67ed81c13a474a3598fc538c03d47c1d0aa170f63d7eedb52616e276c23aa0` |
| `tools/normalizar-permisos-restauracion.sql` | `faa7b0904104d5fb191691ae7170b4560ca8ac7e969e6557f5d1853db3ec9e36` |
| `contracts/documentos.mjs` | `15342fbe7b732af6a2a303f8720263aa6f42fbe6c9e662229b7fd2e46c9ae515` |

## 7. Riesgos residuales

Ver `infra/visitas/DOCUMENTOS_WORK.md` § 8.

- **Enlaces ya emitidos:** siguen valiendo hasta 600 s después de revocar la asignación.
- **Oráculo de existencia:** quien conoce un SHA puede saber si el archivo existe, pero no obtiene su contenido.
- **Posesión transferible:** quien tiene los bytes por otro medio puede acreditarse. Es la deduplicación legítima y
  queda auditada.
- **Esquema `visitas`:** no debe exponerse por la API.
- **Asociaciones históricas no verificables:** hay reintentos de descarga (404) de bajo costo.
- **Reversión:** reabre la vulnerabilidad.
- **Validación de PDF:** no es un antivirus.
- **Cobertura:** todo se probó solo en aislamiento.

## 8. CPU

- **CPU del Worker:** sin cambios en las rutas frecuentes. La deduplicación agrega una firma HMAC y una RPC. Un usuario
  que lee pero no posee una foto la sube una vez: un SHA-256, solo la primera vez y sin escritura en R2.
- **Base:** la lectura ajena baja de ~110 ms a < 1 ms con 2 000 fotos. Crear una foto cuesta ~0,1 ms más.
- Detalle en `infra/visitas/CPU_WORKER_WORK.md` § 3.6.
- **No** se afirma el cumplimiento del plan gratuito: falta la medición en QA.

## 9. Activación, respaldo y reversión (Work)

El procedimiento único está en `infra/visitas/DOCUMENTOS_WORK.md` § 3. Pasos:

1. Respaldo real de QA y huella.
2. Restauración verificada.
3. Aplicar la r3.
4. Verificación.
5. Inventario histórico.
6. Desplegar el Worker 1.5.3, **después** del SQL.
7. Pruebas F1–F14.
8. CPU.
9. `ACCEPT_DOCUMENTS` y pruebas D1–D13.
10. Huella final.

La reversión está en el § 6 de esa guía. La restauración del volcado, en el § 2.4.

## 10. Compatibilidad con la preview

- La preview publicada (1.5.1, `387e964`) funciona sin cambios con el Worker 1.5.3 y con la base con o sin la r3.
- En otro equipo, una foto que el usuario puede ver pero no posee se descarga con `GET`.
- Si ese usuario edita la foto y la vuelve a sincronizar, el cliente la sube una vez y queda acreditado.
- **No hace falta una nueva publicación del frontend.**
