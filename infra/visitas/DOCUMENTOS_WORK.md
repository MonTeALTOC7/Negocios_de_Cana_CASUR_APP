# Visitas 1.5.3 · Seguridad de archivos y soportes documentales — guía para ChatGPT Work

> **Estado:** propuesta **r3** consolidada (reemplaza a la r2, que nunca se aplicó: Work aplica **solo** la r3).
> **Solo se probó en aislamiento** (PostgreSQL 16.15 y 17.11 locales, Worker en Node y en workerd/Miniflare, datos
> sintéticos). **No** se aplicó en Supabase, **no** se desplegó el Worker y **no** hay pruebas reales aprobadas. El
> respaldo real de QA sigue **pendiente**: el ensayo sintético no lo sustituye. Ninguna instrucción de este documento
> debe ejecutarse sin autorización expresa. No contiene secretos. Nunca se interviene `control-tarjetas-demo`.

> **Actualización 1.5.4 (Worker candidato, sin SQL nuevo).** Según Work, en QA (`fbatjsbdybliradxjhdm`) ya están hechos
> el respaldo real, la restauración aislada, la r3 aplicada y el Worker 1.5.3 desplegado
> (`casur-visitas-14-qa`, versión `252ebdad-df0c-42cc-9fb2-e264d41aa944`). Se conservaron 11 registros, 24 archivos, 4
> perfiles y 0 asociaciones no verificables. La 1.5.4 cambia **solo el Worker**: las imágenes nuevas viajan en flujo a
> R2, que verifica el SHA-256. **No** modifica la r3, **no** agrega migraciones y **no** toca datos. Despliegue,
> pruebas y reversión en § 4.2. Medición de CPU en `CPU_WORKER_WORK.md` § 3.7. `ACCEPT_DOCUMENTS` sigue sin activarse.

## 0. Qué cambia la r3 respecto de la r2

| Tema | r2 (1.5.2) | r3 (1.5.3) |
|---|---|---|
| Fotos: conocer el SHA de una foto ajena | **Vulnerable** (preexistente): crear un registro `photos` propio con ese SHA daba lectura del original | **Cerrado**: crear el registro o cambiar su archivo exige que quien escribe **y** el autor del registro **posean** el archivo (`visitas.file_link_check`, `blob_grants`) |
| Tipo de archivo de una foto | sin control | solo `image/*`: una foto nunca puede referir un PDF ni, sin poseerla, la imagen de un documento ajeno |
| Política de lectura `blobs_read` | admin, quien lo cargó, o **cualquier** registro `photos` que lo mencione | admin; quien lo posee (o lo cargó); o quien **ve** (RLS) un registro foto/documento que lo refiere **y cuyo autor lo posee**, buscado por índice (`visitas.file_ref_visible`): la política vigente recorría todas las fotos (~110 ms por lectura ajena con 2 000 fotos; < 1 ms con r3) |
| `HEAD /v1/blobs/:sha` | 200 a quien pueda leer | 200 **solo al poseedor** (`authorize_read` informa `held`); el lector no poseedor sube los bytes una vez y el Worker acredita la posesión sin escribir en R2 |
| Deduplicación en el Worker | `claim_blob` solo con `ACCEPT_DOCUMENTS = '1'` | `claim_blob` **siempre** (la seguridad de fotos no depende de `ACCEPT_DOCUMENTS`); con base sin r3 (PostgREST `PGRST202`) se conserva el comportamiento anterior |
| Históricos | posesión desde `uploaded_by` | igual, más: inventario de asociaciones no verificables (`visitas_api.admin_unverified_files`) y confirmación manual con motivo (`visitas_api.admin_confirm_file`, origen `revision`, auditada). Nada se borra ni cambia de dueño |
| Reversión | se niega con documentos/PDF | además se niega con posesiones `duplicado`/`revision` (no reconstruibles); **advierte** que revertir reabre la vulnerabilidad |
| Huella de respaldo | — | `posesiones`, `posesiones_md5`, `asociaciones_no_verificadas` (null antes de aplicar) |

Sin cambios respecto de la r2: contrato de modalidades documentales, validación estructural de PDF, cuotas, conciliación
y el cliente (1.5.1, `DOC_SYNC.enabled = false`, `documents` fuera de `SYNC_STORES`).

## 1. Política final de autorización de archivos (fotos y documentos)

Una única fuente de verdad: `visitas.blob_grants` (sha256, user_id, source) con RLS sin políticas ni privilegios para
`authenticated`. No hay un sistema paralelo: se reutilizan las firmas HMAC del Worker (`sha:tamaño:tipo:usuario:instante`).

**Cómo se obtiene la posesión** (y solo así):

| Origen (`source`) | Vía | Evidencia |
|---|---|---|
| `carga` | `register_blob` tras un PUT nuevo | firma HMAC del Worker emitida tras verificar el SHA-256 de los bytes |
| `duplicado` | `claim_blob` cuando el PUT trae el contenido **completo** de un archivo ya existente | misma firma; auditoría `blob_claim` |
| `conciliacion` | `admin_resolve_upload` (POST `/v1/admin/reconcile`) | HEAD de R2 con checksum + administrador |
| `existente` | aplicación de la r3, desde `blobs.uploaded_by` | autor registrado por el servidor con firma o conciliación |
| `revision` | `visitas_api.admin_confirm_file(store, id, motivo)` | decisión de un administrador con motivo (10–500 caracteres); auditoría `file_confirm` |

**Nunca** dan posesión: conocer el SHA-256, recibir `exists` de `reserve_upload`, `blob_registered`, ver un registro
que lo menciona, ni la referencia de una foto (no se acredita masivamente desde referencias).

**Escritura** (`records_guard`, para `photos` y `documents`):
- Crear el registro o **cambiar** su archivo (`sha256` / `copySha256`): el blob debe estar registrado; quien escribe
  debe poseerlo (`forbidden`: «La foto no pertenece a este usuario…» / «La copia no pertenece…»); el **autor** del
  registro también (cubre la edición por un supervisor: no puede asociar a un registro ajeno un archivo que el autor no
  tiene). El administrador está exento. Una foto solo refiere `image/*` (`rejected`, después del control de posesión
  para no revelar el tipo de un archivo ajeno).
- Editar **sin** cambiar el archivo (pie de foto, vínculos, hacienda/suerte, estado): no exige posesión; la RLS de
  alcance decide como siempre. Mover un registro de productor/finca/suerte no amplía el acceso al archivo más allá de
  quien ya podía ver ese registro, y si el autor no posee el archivo no abre nada.

**Lectura** (`blobs_read`, que usan `authorize_read`, GET, enlace temporal y descarga): perfil activo **y** (admin, o
posee/cargó el archivo, o ve por RLS un registro foto/documento que lo refiere cuyo autor lo posee). Revocar la
asignación corta el acceso de inmediato para nuevas lecturas y enlaces; un enlace ya emitido vale hasta su vencimiento
(`FILE_URL_TTL`, 300 s por defecto, máx. 600 s). Usuario sin perfil o inactivo: 403 antes de tocar la base.

### 1.1 Contrato de modalidades documentales (sin cambios desde la r2)

Fuente única: `contracts/documentos.mjs` (módulo puro). El servidor **no confía** en él: `visitas.document_copy_check`
y `visitas.document_parent_check` repiten cada regla dentro de `records_guard`.

| Modalidad | Copia en el servidor | Estado de la copia | El servidor exige |
|---|---|---|---|
| `app` | **Obligatoria** | `obligatoria-pendiente` → `registrada` | `copySha256` hex de 64; `copyType` ∈ jpeg/png/webp/pdf; `copySize` entero 1…26 214 400; blob registrado con ese tamaño **y** tipo; el usuario lo **posee** (lo cargó o demostró tener el contenido completo) o es administrador |
| `hibrido` | **Obligatoria** | igual que `app` | lo mismo; además el original queda en la carpeta local |
| `hibrido` + `copyException: "pdf-grande"` | No | `solo-metadatos` | PDF original de más de 2,5 MiB (`originalType` = PDF y `originalSize` > 2 621 440); sin `copySha256`/`copyType`/`copySize` |
| `carpeta` | No | `solo-metadatos` | sin `copySha256`, `copyType` ni `copySize` > 0 |
| otra o ausente | — | `invalida` | se **rechaza** («Modalidad documental desconocida») |

Reglas comunes: `recordStore` ∈ visits/findings/followups con id válido; el registro asociado debe existir y ser
**visible** para el usuario por RLS y tener el **mismo productor**; `folderPath`, si viene, es **relativo**
(≤ 200 caracteres, sin `/`, `\`, `~`, unidad `C:` ni `..`): nunca se transmiten rutas absolutas; `originalSha256`, si
viene, es hex de 64. Una modificación que conserva el mismo `copySha256` no vuelve a exigir posesión (el editor
legítimo puede no ser quien cargó el archivo); cambiar a otra copia sí.

Estados que verá el usuario (cuando se active el cliente): `solo-metadatos` (nunca se ofrece como archivo disponible
en otro equipo), `obligatoria-pendiente`, `registrada`, `sin-copia-local` (requiere copia pero el equipo ya no la
tiene: no se sincroniza y se informa).

### 1.2 Tratamiento histórico

- Al aplicar la r3 se acredita `existente` a cada `blobs.uploaded_by`. Fotos, SHA-256, registros, asociaciones,
  autoría, revisiones y respaldos **no se modifican** (la prueba compara instantáneas antes y después).
- Una asociación es **no verificable** si el autor del registro no posee el archivo (p. ej. registros creados por la
  vulnerabilidad, o importaciones antiguas). La aplicación lo cuenta (`audit` `proposal_r3` y un NOTICE) y
  `select visitas_api.admin_unverified_files(200);` los lista (`store, id, owner, sha256, uploadedBy, producer, deleted,
  createdAt`). Desde el SQL editor funciona como operador; en la API solo para administradores.
- Esas asociaciones **no se borran ni cambian de dueño**. Mientras no se confirmen, el original solo lo leen el
  administrador y quien lo posee (normalmente quien lo cargó). Si la revisión concluye que es legítima:
  `select visitas_api.admin_confirm_file('photos', '<id>', '<motivo de al menos 10 caracteres>');`
- El acceso legítimo se mantiene: autor, técnicos y supervisores con alcance sobre registros cuyo autor posee el
  archivo, y el administrador. Un supervisor que edita sin cambiar la foto no necesita poseerla.

## 2. Respaldo y restauración (antes de cualquier cambio)

**Requisito bloqueante:** respaldo **y** restauración verificados antes de aplicar la propuesta.

### 2.1 Qué se respalda

| Componente | Cómo | Nota |
|---|---|---|
| Esquemas `visitas` y `visitas_api` (tablas, datos, funciones, disparadores, políticas, permisos, secuencias) | `pg_dump` texto plano (2.2) | Incluye `visitas.settings` (con `blob_secret`): **el volcado es secreto** — cifrado, fuera del repositorio, nunca en capturas |
| Huella del estado | `tools/huella-visitas.sql` en el SQL editor de QA → guardar el JSON | Solo cantidades y MD5; no expone secretos ni contenido |
| Dependencias de Auth | Huella: `profiles` (ids y roles). Verificar que cada perfil tenga su cuenta: `select count(*) from visitas.profiles p where not exists (select 1 from auth.users u where u.id = p.user_id);` → anotar | Visitas no tiene clave foránea hacia `auth.users` a propósito. **No** se respaldan ni modifican cuentas de Auth: las administra Supabase |
| Roles y extensiones | Huella: `pgcrypto` (versión y esquema `extensions`), permisos MD5 de `anon`/`authenticated`/`service_role` | Los roles los gestiona Supabase; no se crean ni alteran |
| Configuración | Huella: claves de `visitas.settings` y longitud de `blob_secret`; variables y secretos del Worker anotados **por nombre** (nunca valores) | `BLOB_SIGNING_SECRET` del Worker debe seguir siendo igual a `blob_secret` |
| Registros y referencias a blobs | Huella: `records` por almacén, `records_md5`, `blobs`, `blobs_md5`, `fotos_sin_blob` | |
| Posesiones (1.5.3) | Huella: `posesiones` por origen, `posesiones_md5`, `asociaciones_no_verificadas` | `null` antes de aplicar la r3; `pg_dump` incluye `blob_grants` |
| Objetos R2 | Anotar cantidad de objetos y bytes del bucket QA (panel de R2) y compararlos con `blobs` y `blobs_bytes` de la huella | **Nunca se borran objetos de R2**, ni para respaldar ni para revertir |

### 2.2 Volcado

Con el cliente `pg_dump` **17** (igual o mayor que el servidor) y la cadena de conexión de QA en una variable de
entorno (no en la línea de comandos ni en archivos del repositorio):

```bash
pg_dump --dbname "$VISITAS_QA_DB_URL" --schema=visitas --schema=visitas_api --no-owner --format=plain --file visitas-qa-$(date +%Y%m%d).sql
```

### 2.3 Verificar la restauración (aislada, sin tocar QA)

```bash
cd infra/visitas && PG_VERSION=17 node tools/verificar-respaldo.mjs /ruta/visitas-qa-AAAAMMDD.sql /ruta/huella-qa.json
```

Debe imprimir «Restauración verificada». Restaura en un PostgreSQL 17 local y efímero con la secuencia exacta de 2.4.
Ensayado con datos sintéticos en `tests/respaldo.test.mjs`: antes y después de aplicar la r3, y comprobando que un
volcado alterado se detecta.

### 2.4 Restaurar de verdad (solo ante pérdida de datos y con autorización expresa)

> **Hallazgo 1.5.2:** `pg_dump` escribe los permisos relativos a los predeterminados de PostgreSQL. En Supabase cada
> objeto nuevo recibe **todo** para `anon` y `authenticated`, así que restaurar el volcado tal cual **amplía los
> permisos** que la migración había revocado. Los pasos 2 y 3 son obligatorios.

1. `psql "$VISITAS_QA_DB_URL" -v ON_ERROR_STOP=1 -f visitas-qa-AAAAMMDD.sql` (sobre un proyecto sin esos esquemas).
2. `psql ... -f infra/visitas/tools/normalizar-permisos-restauracion.sql`
3. `grep -E '^(GRANT|REVOKE) ' visitas-qa-AAAAMMDD.sql > permisos.sql && psql ... -v ON_ERROR_STOP=1 -f permisos.sql`
4. Huella (`tools/huella-visitas.sql`) idéntica a la guardada (salvo `servidor`).

Restaurar **no** es el camino de reversión de la propuesta (ver § 6): requiere esquemas vacíos y solo se usa ante
pérdida de datos.

## 3. Procedimiento único para Work (en este orden; cada paso con evidencia)

| Paso | Qué | Evidencia |
|---|---|---|
| 1 | Respaldo de QA (§ 2.2) y huella (§ 2.1) **antes** de tocar nada | archivo de volcado cifrado + JSON de huella |
| 2 | Verificar la restauración en aislamiento (§ 2.3) | «Restauración verificada» |
| 3 | Aplicar `supabase/propuestas/20261210000100_visitas_documentos.sql` (r3) completo en el SQL editor de QA | NOTICE con asociaciones no verificadas |
| 4 | Consultas de verificación (§ 3.1) | resultados esperados |
| 5 | Inventario histórico: `admin_unverified_files` (§ 1.2); decidir caso por caso, sin borrar | lista anotada |
| 6 | Desplegar el Worker 1.5.3 en QA **sin** `ACCEPT_DOCUMENTS` (§ 4) — **siempre después del SQL** | fotos como 1.5.1 |
| 7 | Pruebas reales de fotos (§ 5, F1–F14) | tabla completa |
| 8 | CPU (`CPU_WORKER_WORK.md` § 3.5–3.6) | percentiles |
| 9 | `ACCEPT_DOCUMENTS = "1"`, redeplegar; pruebas de documentos (§ 5, D1–D13) | tabla completa |
| 10 | Huella final y comparación (cambian solo `posesiones*`, `funciones*`, `politicas_md5`, `restricciones_md5`, `ejecucion_md5`, `audit`, `propuesta_documental`) | diferencia anotada |

Si algo falla: detener, no improvisar, seguir § 6 y consultar a Claude.

### 3.1 Verificación SQL tras aplicar

```sql
select value from visitas.settings where key = 'proposal_documents';             -- '20261210000100-r3'
select source, count(*) from visitas.blob_grants group by 1;                      -- solo 'existente' = blobs con uploaded_by
select pg_get_functiondef('visitas.records_guard'::regproc) like '%file_link_check%';   -- true
select pg_get_functiondef('visitas.records_guard'::regproc) like '%document_guard%';    -- true
select has_table_privilege('authenticated', 'visitas.blob_grants', 'select');     -- false
select has_function_privilege('authenticated', 'visitas.operator_or_admin()', 'execute');   -- false
select proname from pg_proc where pronamespace in ('visitas'::regnamespace, 'visitas_api'::regnamespace)
  and proname in ('grant_blob', 'claim_blob', 'holds_blob', 'file_ref_visible', 'file_link_check', 'document_copy_check',
                  'document_parent_check', 'document_guard', 'operator_or_admin', 'admin_unverified_files', 'admin_confirm_file') order by 1;   -- 11 filas
select visitas_api.admin_unverified_files(50);                                     -- {total, items}
```

Comprobar también en *Settings → API → Exposed schemas* que la API expone `visitas_api` y **no** `visitas`: la
política de lectura admite `uploaded_by` como evidencia y la tabla `blobs` nunca debe ser escribible desde la API.

## 4. Worker 1.5.3 en QA

Orden obligatorio: **primero el SQL (§ 3), después el Worker.** El Worker 1.5.3 es compatible con una base sin r3
(trata `PGRST202` de `claim_blob` como base anterior y, sin `held`, HEAD responde como antes), pero la vulnerabilidad de
fotos solo se cierra con la r3 aplicada.

1. Desplegar el código de esta rama en el Worker **QA** sin `ACCEPT_DOCUMENTS` (o vacío). Comprobar fotos (§ 5, F*).
2. Para documentos: variables no secretas `ACCEPT_DOCUMENTS = "1"` y, si se quiere explicitar,
   `MAX_DOCUMENT_BYTES = "2621440"` (máx. 25 MiB). Volver a desplegar.
3. No se agregan secretos nuevos. `BLOB_SIGNING_SECRET` sigue igual a `visitas.settings.blob_secret`.

### 4.1 Validación PDF del Worker (estrategia y límites)

Orden en `PUT /v1/blobs/:sha`: token y sesión → perfil activo → tipo admitido (PDF solo con `ACCEPT_DOCUMENTS`) →
tope de tamaño (Content-Length y lectura acotada) → firma `%PDF-` → **estructura PDF** → SHA-256 → reserva de cuota →
R2 → registro. Un PDF inválido responde **422 `PDF_INVALID`** sin reservar, sin cobrar operaciones y sin tocar R2.

Comprueba (sin dependencias, todo acotado): cabecera `%PDF-1.0`…`1.7` o `2.0`; `%%EOF` en los últimos 2 KiB sin datos
después (salvo espacios); `startxref` con un offset dentro del archivo; la sección de referencias en ese offset — tabla
clásica (`xref`) o flujo XRef (`/Type /XRef`, FlateDecode con predictor PNG 10–15, `/W`, `/Index`); la cadena `/Prev` y
`/XRefStm` (sin ciclos, ≤ 32 secciones); `/Root` presente y que sea un `/Catalog` (o esté dentro de un `/ObjStm`); y
que una muestra de hasta 12 objetos más el más lejano estén realmente en sus offsets declarados.

Formatos admitidos: PDF digitales y escaneados (imágenes), multipágina, referencias clásicas, referencias
comprimidas (PDF 1.5+ con flujos de objetos), actualizaciones incrementales y linealizados («web optimizados»). Un PDF
**cifrado** se admite si su estructura es válida (se informa `encrypted`).

Límites (`PDF_LIMITS`): mínimo 64 bytes; cola de 2 KiB; 32 secciones; 200 000 entradas; diccionarios de 64 KiB;
4 MiB descomprimidos por flujo XRef; muestra de 12 objetos. **No** se descomprimen ni interpretan los contenidos de
página, fuentes ni imágenes: un PDF con páginas dañadas pero referencias íntegras puede pasar. Se rechazan PDF reparables
por lectores tolerantes pero con referencias rotas (lo correcto: que el usuario lo vuelva a exportar).

**No es un antivirus.** La validación no afirma que el archivo sea seguro. Por eso los originales se sirven como
descarga (`Content-Disposition: attachment`), con `Content-Security-Policy: default-src 'none'; sandbox`,
`X-Content-Type-Options: nosniff` y `Cache-Control: private, no-store`, nunca embebidos en el origen del Worker.

### 4.2 Worker 1.5.4 en QA: carga en flujo (sobre la r3 ya aplicada)

Qué cambia en `PUT /v1/blobs/:sha` (el detalle está en `CPU_WORKER_WORK.md` § 3.7):

- **Imagen nueva con `Content-Length`**, el caso normal de la app. El Worker lee solo los primeros 16 bytes para el
  tipo real, reserva la cuota y envía el cuerpo directo a R2 con la opción `sha256`. R2 rechaza si los bytes no
  coinciden (422 `SHA`). El Worker exige además que el objeto devuelto declare ese SHA y el tamaño exacto (si no, 502
  y queda pendiente). Solo entonces firma y registra (`register_blob`, posesión `carga`).
- **Sin cambios**: los PDF, los cuerpos sin `Content-Length` y la deduplicación siguen calculando el SHA-256 en el
  Worker. También siguen iguales `claim_blob`, `HEAD`, `GET`, enlaces, `/v1/changes`, cuotas, conciliación y firmas.
- Cabecera nueva de diagnóstico en la respuesta del `PUT`: `X-Visitas-Carga` = `flujo` | `flujo-existente` | `memoria` |
  `memoria-existente`. No cambia el cuerpo JSON ni el cliente.

Despliegue (Work, solo QA):

1. Comprueba los SHA-256 del § 9 sobre el commit entregado.
2. Despliega `infra/visitas/worker` con la configuración QA vigente. No hay variables ni secretos nuevos, y **no** se
   activa `ACCEPT_DOCUMENTS`.
3. Ejecuta `CPU_WORKER_WORK.md` § 3.7: primero la prueba de alterado (`--probar-alterado`, debe dar `OK`), después
   la serie de medición.
4. Repite las pruebas de fotos F1–F14 (§ 5). Además:

| # | Prueba | Esperado |
|---|---|---|
| C1 | Foto nueva desde la app | 201, `X-Visitas-Carga: flujo`, sincroniza y se ve en otro equipo |
| C2 | Misma foto reenviada (reintento) | 201 `existed`, `flujo-existente`, sin objeto nuevo |
| C3 | Otro técnico sube los mismos bytes | 201 `existed`, posesión `duplicado`, sin objeto nuevo |
| C4 | Prueba de alterado | 422 `SHA`, HEAD 404, luego 201 `flujo` |
| C5 | Corte de red a mitad de una foto de 5 MB | sin objeto; al volver la red se sube completa (201) |
| C6 | `admin_unverified_files` y huella antes y después | 0 asociaciones; solo cambian blobs, posesiones y cuota por los archivos sintéticos |

Reversión: vuelve a desplegar el Worker 1.5.3 (`1ea9c58`). No hay SQL que revertir; la r3 sigue aplicada. Los objetos
subidos por 1.5.4 son idénticos a los de 1.5.3, con la misma clave, los mismos metadatos y la misma suma SHA-256.

### 4.3 Worker 1.5.5 en QA: reintentos y deduplicación (sobre el Worker 1.5.4 y la r3)

Qué cambia en `PUT /v1/blobs/:sha` cuando el original **ya existe** (detalle y mediciones: `CPU_WORKER_WORK.md` § 3.8):

| Situación | 1.5.4 | 1.5.5 |
|---|---|---|
| El usuario ya **posee** el archivo (reintento, otro equipo, concurrencia) | verifica los bytes otra vez; 201 | **200** `{existed: true, verified: false, held: true}`, `X-Visitas-Carga: poseido`. No calcula el SHA ni acredita nada nuevo |
| No lo posee, pero **edita un registro que ya refiere ese archivo** (supervisor que cambia el pie de una foto ajena) | descarga y vuelve a subir el original; verificación + posesión `duplicado` | con la propuesta SQL 20261211000100: **200** `{verified: false, held: false}`, `registro-existente`, **sin posesión**. Sin la propuesta: igual que 1.5.4 |
| No lo posee y no hay registro que lo refiera (otro usuario con los mismos bytes, o quien solo conoce el SHA) | verificación completa: 201 + `duplicado`, o 422 `SHA` | **igual** (+1 consulta) |
| PDF nuevo o cuerpo sin longitud | validación PDF + SHA en el Worker + R2 | validación PDF + R2 (**R2 verifica el SHA**, como las imágenes desde 1.5.4) |

Garantías:

- Conocer un SHA nunca concede posesión. La confirmación sin bytes solo se da a quien ya posee el archivo, o a quien ve
  por RLS un registro que ya lo refiere (y entonces sin posesión).
- Para asociar ese archivo a un registro **nuevo**, la r3 sigue exigiendo posesión. Sin ella, el `PUT` exige los bytes
  completos (422 si no coinciden).
- Un `200` nunca dice `verified: true`. El cliente actual (1.5.1) acepta cualquier respuesta `ok` con el SHA correcto,
  así que **no hace falta publicar el frontend**.

**Propuesta SQL opcional** `supabase/propuestas/20261211000100_visitas_confirmacion_archivo.sql`:

- Es aditiva y reversible. Requiere la r3.
- Crea una sola función de lectura, `visitas_api.record_has_file(store, id, sha)`, `security invoker` (respeta la RLS
  de `records`), y la marca `proposal_file_confirmation` en `settings`.
- No cambia tablas, políticas, datos ni funciones existentes, y no modifica la r3.

Despliegue (Work, solo QA, en este orden):

1. Comprueba los SHA-256 del § 9 sobre el commit entregado.
2. **Worker primero**: despliega `infra/visitas/worker` con la configuración QA vigente. No hay variables ni secretos
   nuevos, y **no** se activa `ACCEPT_DOCUMENTS`. Sin la propuesta SQL, el Worker 1.5.5 funciona: solo el caso
   «registro existente» sigue verificando bytes.
3. Mide (`CPU_WORKER_WORK.md` § 3.8, `reutilizar`) y repite C1–C6.
4. **SQL después**, solo si 2–3 salen bien:
   - Respaldo y huella (§ 2), luego aplica la propuesta en el SQL editor de QA.
   - Huella posterior: solo cambian `funciones` (+1), `funciones_md5`, `ejecucion_md5`, `settings_claves` (+
     `proposal_file_confirmation`) y `audit` (+1). Todo lo demás, idéntico.
   - Comprueba con `select visitas_api.record_has_file('photos', 'photo-inexistente', repeat('0', 64));`, que debe
     dar `false`.
5. Pruebas adicionales:

| # | Prueba | Esperado |
|---|---|---|
| C7 | Reintento del poseedor por `PUT` directo (`reutilizar`, fase reintento) | 200 `poseido`, `verified: false`; sin objeto nuevo, cuota y posesiones sin cambio |
| C8 | En la PWA, el supervisor edita el pie de una foto de un técnico que nunca descargó ni subió | `PUT` 200 `registro-existente` (con la SQL) o 201 `flujo-existente` (sin ella); el registro sincroniza `ok`; el supervisor no gana posesión (`blob_grants` sin fila nueva) |
| C9 | El técnico B (otra zona) envía `X-Photo-Id` de una foto de A con bytes de relleno | 422 `SHA`; sin posesión |
| C10 | El supervisor envía `X-Photo-Id` de A con bytes alterados | 200 `registro-existente` (no se escribe nada; el original sigue intacto: GET y SHA-256 iguales) |
| C11 | Perfil desactivado / asignación revocada | 403 / vuelve a exigir bytes (422 con bytes alterados) |
| C12 | Recuperación de reserva pendiente con objeto presente (`CPU_WORKER_WORK.md` § 3.8) | `registered`; una sola cuenta; posesión `conciliacion` |

Reversión:

- Despliega de nuevo el Worker 1.5.4 (`021b5a2`).
- La SQL se puede dejar o revertir con
  `supabase/propuestas/20261211000100_visitas_confirmacion_archivo.rollback.sql`, que quita la función y la marca y no
  toca datos. Revertirla siempre **antes** de cualquier reversión de la r3.
- Con el Worker 1.5.5 y sin la función, el Worker vuelve a verificar los bytes sin errores (probado).

### 4.4 Worker 1.5.6 en QA: diagnóstico del primer PDF y C12 determinista (sobre 1.5.5, r3 y 20261211000100)

Estado aprobado por Work antes de esta versión:
- respaldo y restauración, con huella 31/31;
- r3 y 20261211000100 aplicadas, `record_has_file` verificada;
- Worker 1.5.5 desplegado;
- `registro-existente` del supervisor a 6–8 ms;
- autoría y SHA, restricciones, revocación, vencimiento de enlaces, conflictos, D1–D13 y 14 documentos íntegros.

Quedan **C12** y la parte de **F13** que depende de ella.

Qué trae la 1.5.6 (detalle: `CPU_WORKER_WORK.md` § 3.9–3.12 y `docs/VISITAS_V156_CPU_CONCILIACION.md`):

| Pieza | Cambio | Efecto en datos o seguridad |
|---|---|---|
| Worker operativo | Solo agrega la cabecera de respuesta `X-Visitas-Aislamiento` en `/v1/*` (id aleatorio del aislamiento, orden y contadores de primer uso) | Ninguno: sin datos personales ni secretos, sin rutas, variables ni secretos nuevos. La PWA no la lee |
| `tools/medir-carga-qa.mjs` | Modo `arranque` (frío frente a primer PDF) y registro de la cabecera en cada fila | Crea pocos originales sintéticos nuevos (se informan antes de `--confirmar`) |
| `qa/c12/` (Worker **aparte**, solo QA) | Arnés C12: reserva oficial y original completo en R2 con su SHA y metadatos; se detiene antes de `register_blob` | No registra, no acredita, no borra. Exige secreto, entorno no productivo, técnico sintético listado y confirmación explícita |
| `tools/c12-qa.mjs` | `preparar`, `conciliar`, `recuperar` y `verificar` C12 contra el Worker operativo | Verifica cuota, posesión y descarga íntegra; nunca escribe en la base |

Sin SQL nueva. `DOC_SYNC.enabled = false` y `documents` siguen fuera de `SYNC_STORES`. No se activa
`ACCEPT_DOCUMENTS` de forma permanente: solo durante la ventana de medición autorizada de § 3.9.

Despliegue y pruebas (Work, solo QA, en este orden):
1. Comprueba los SHA-256 del § 9.
2. Despliega el Worker 1.5.6 con la configuración QA vigente. No hay variables ni secretos nuevos.
3. Mide el primer PDF con el protocolo progresivo de `CPU_WORKER_WORK.md` § 3.9 (dos ventanas).
4. C12: despliega el arnés y ejecuta `lote3`, `lote5`, `mixto`, `suma` y `tamano` (§ 3.10). `verificar` debe terminar
   sin fallas en todos.
5. Completa F13 con el resultado de C12 y cierra las sesiones sintéticas (§ 3.12).

Reversión: Worker 1.5.5 del commit `89f8acd`, y retirar el arnés (`wrangler secret delete QA_C12_SECRET`,
`wrangler delete`).

## 5. Pruebas reales en QA (las ejecuta Work; hoy **no** hay ninguna aprobada)

Solo archivos **sintéticos** (por ejemplo `infra/visitas/tests/fixtures/pdf/*.pdf` e imágenes generadas) y cuentas de
prueba de QA: técnico A, técnico B (otra zona), supervisor con alcance sobre A, administrador, un usuario inactivo.
Las mismas pruebas, en aislamiento, están en `tests/archivos-seguridad.test.mjs` y `tests/worker-documentos.test.mjs`.

**Fotos (r3, con o sin `ACCEPT_DOCUMENTS`)**

| # | Prueba | Esperado |
|---|---|---|
| F1 | A sube una foto (PUT) y crea su registro | 201; `ok` |
| F2 | B, conociendo solo el SHA, crea su propio registro `photos` con ese SHA | `forbidden` («La foto no pertenece a este usuario…») |
| F3 | B cambia el SHA de una foto propia por el de A | `forbidden` |
| F4 | B: `HEAD`, `GET`, `POST /v1/blobs/:sha/link` del SHA de A | 404 / 404 / 404 (sin cargo de lectura) |
| F5 | B sube **los mismos bytes** completos | 201 `existed: true`; sin objeto nuevo en R2; cuota de bytes sin cambio; después su registro `ok` |
| F6 | Supervisor lee la foto de A (GET y enlace) | 200 |
| F7 | Supervisor edita el pie / hacienda-suerte del registro de A sin cambiar la foto | `ok`, SHA intacto |
| F8 | Supervisor cambia la foto del registro de A por una que A no posee | `forbidden` («El autor del registro no posee este archivo») |
| F9 | Usuario sin alcance modifica la asociación de un registro de A | `forbidden` |
| F10 | B refiere desde `photos` el SHA de un PDF ajeno; y el de la imagen de un documento ajeno | `forbidden` (y `rejected` «Una foto solo puede referir una imagen» si lo posee) |
| F11 | Usuario inactivo / sin perfil | 401/403 en lectura, HEAD, enlace y carga; nunca 200 |
| F12 | Quitar la asignación del supervisor; probar lectura y enlace nuevos; un enlace emitido antes | 404; el enlace previo vale hasta `exp` (≤ 600 s) y después 403 |
| F13 | Administrador: lectura, enlace, conciliación (`/v1/admin/reconcile`), `admin_unverified_files`, `admin_confirm_file` | 200 / `ok` |
| F14 | Regresiones 1.5.1: fotos de 1, 3 y 5 MB, reenvío idempotente, sincronización bidireccional, recuperación en otro equipo, conflicto | sin cambios (en otro equipo, si el usuario no posee la foto, HEAD 404 y GET 200: la descarga funciona) |

**Documentos (con `ACCEPT_DOCUMENTS = "1"`)**

| # | Prueba | Esperado |
|---|---|---|
| D1 | PUT de cada PDF de `tests/fixtures/pdf` (digital, escaneado, multipágina, xref comprimida, incremental, incremental comprimido, linealizado) | 201 |
| D2 | PUT de un PDF truncado (`head -c 9000 digital.pdf`) | 422 `PDF_INVALID`; sin objeto nuevo en R2; cuota sin cambios |
| D3 | PUT de `%PDF-` solo; HTML declarado como PDF; JPEG declarado como PDF | 422 / 415 / 415 |
| D4 | PUT de PDF > 2,5 MiB | 413 |
| D5 | Documento `app` sin `copySha256` vía `/v1/changes` | `rejected` («Copia obligatoria sin SHA-256 válido») |
| D6 | Documento `app` con la copia recién cargada | `ok` |
| D7 | Documento `carpeta` con `folderPath` relativo; con ruta absoluta | `ok`; `rejected` |
| D8 | B referencia el SHA de un PDF de A sin cargarlo | `forbidden`; `GET` de B → 404 |
| D9 | B carga el mismo PDF completo y luego lo referencia | 201 `existed: true`; documento `ok` |
| D10 | Documento de un productor distinto al del registro asociado | `rejected` |
| D11 | `GET` del PDF | `attachment`, CSP `sandbox`, `nosniff` |
| D12 | SHA-256 del archivo descargado = SHA declarado | idéntico |
| D13 | `ACCEPT_DOCUMENTS` vacío | PDF → 415; fotos normales y **siguen protegidas** |

## 6. Reversión (segura, nunca borra datos)

> **Advertencia:** revertir el SQL **reabre** la vulnerabilidad de fotos. Es el último recurso.

1. Documentos: quitar `ACCEPT_DOCUMENTS` del Worker QA y volver a desplegar (PDF → 415; fotos siguen protegidas).
2. Worker 1.5.5 (reintentos): si falla, redeplegar el Worker 1.5.4 (`021b5a2`). La propuesta 20261211000100 puede
   quedar aplicada o revertirse con su `.rollback.sql`; si se revierte la r3, **primero** esta propuesta.
2. Worker 1.5.4 (carga en flujo): si falla, redeplegar el Worker 1.5.3 (`1ea9c58`). No se toca la base.
3. Código del Worker: redeplegar 1.5.2 (`936273333f88`) o 1.5.1 (`387e964`) solo si el 1.5.3 falla. Ambos funcionan con
   la base r3 (sin acreditar deduplicaciones de fotos: con r3 aplicada, un usuario que sube una foto que ya existía y
   no la posee no podrá asociarla hasta volver al Worker 1.5.3).
4. SQL: `supabase/propuestas/20261210000100_visitas_documentos.rollback.sql`. **Se niega sin tocar nada** si existen
   documentos sincronizados, blobs PDF o posesiones `duplicado`/`revision` («la reversión no borra datos»). En ese caso
   se deja la propuesta aplicada (lo seguro) y se consulta a Claude. **Nunca** borrar documentos, blobs, registros,
   posesiones ni objetos de R2 para forzar la reversión.
5. Cuando procede, restituye funciones, políticas, restricciones e índices **idénticos** a los previos (verificado en
   aislamiento comparando instantáneas, también con fotos cargadas bajo r3) y el acceso a fotos vuelve al de 1.5.1.
   Comprobar con la huella del § 2 (coincide salvo `audit`, que crece, y `posesiones*`, que vuelven a null).
6. Restaurar el volcado (§ 2.4) **no** es reversión: solo ante pérdida de datos y con autorización expresa.

## 7. Activación del cliente (posterior; la hará Claude)

Hoy: `DOC_SYNC.enabled = false` y `documents` **no** está en `SYNC_STORES` (lo vigila
`tests/visitas-documentos-sync-gate.test.mjs`). La preview no lo activa.

Precondiciones, todas con evidencia de Work: respaldo y restauración verificados (§ 2); SQL aprobado y aplicado en QA
(§ 3); Worker desplegado y validado (§ 4); pruebas reales del § 5 aprobadas; CPU medido (`CPU_WORKER_WORK.md` § 3.5–3.6).

Criterios de activación (1.5.5). Son cuatro decisiones **separadas**, cada una con su evidencia:

| Puerta | Qué se aprueba | Evidencia mínima | Quién |
|---|---|---|---|
| 1. Backend documental | r3 + Worker aceptan, validan, guardan y protegen PDF | D1–D13 del § 5 con `ACCEPT_DOCUMENTS = "1"` **solo en QA**, en una ventana acotada; después se vuelve a quitar | Work |
| 2. Rendimiento PDF | CPU del `PUT` de PDF | `CPU_WORKER_WORK.md` § 3.8 (150 KB … 2,5 MiB, fixtures; nuevo, poseedor y duplicado): máximo < 10 ms y 0 `exceededCpu`. Si los pequeños cumplen y los grandes no, se informa y se decide **sin reducir el límite de 2,5 MiB** | Work mide; decisión del responsable |
| 3. Cliente | `DOC_SYNC.enabled = true` y `documents` en `SYNC_STORES` | Puertas 1 y 2 aprobadas; nueva versión del frontend, con su preview y QA de la app | Claude, por pedido explícito |
| 4. Liberación | Producción | Puertas 1–3, respaldo de producción y autorización expresa | Responsable del proyecto |

Ninguna puerta abre la siguiente por sí sola. Hasta la puerta 3, `ACCEPT_DOCUMENTS` debe quedar **apagado** fuera de
las ventanas de prueba.

Contrato del cliente (`syncPlan` de `contracts/documentos.mjs`): 1) subir la copia (`PUT /v1/blobs/:sha`), 2) confirmar
que el SHA quedó registrado (201, o `HEAD` 200, que desde 1.5.3 implica además posesión), 3) recién entonces enviar los metadatos por `/v1/changes`. Sin copia
obligatoria, solo metadatos. Errores: 413/415/422 → estado `error` con el mensaje (no se reintenta); 503
`QUOTA_PENDING`/`REGISTER_PENDING`/`CLAIM_PENDING` y 502 → reintento con espera creciente; `rejected`/`forbidden` en
metadatos → error visible sin perder el documento local; conflicto de revisión → mismo tratamiento que los demás
almacenes. Recuperación desde otro equipo: lectura privada `GET /v1/blobs/:sha` (o enlace temporal). Se conservan el
original en carpeta, los documentos de IndexedDB y los respaldos ZIP; un documento `carpeta` o `pdf-grande` se muestra
como «solo en el equipo de origen».

## 8. Riesgos residuales

- **Enlaces ya emitidos:** siguen valiendo hasta su vencimiento tras revocar la asignación (≤ 600 s; 300 s por defecto).
- **Oráculo de existencia:** quien conoce un SHA puede saber si el archivo existe (`reserve_upload` → `exists`,
  `blob_registered`). No da acceso al contenido. Cerrarlo exigiría cambiar el protocolo de cuotas; se acepta.
- **La posesión del contenido es transferible por naturaleza:** quien recibe los bytes por otro medio (o un supervisor
  que descargó la foto y la vuelve a subir al editarla) obtiene posesión `duplicado`. Es la deduplicación legítima
  pedida; queda auditada (`blob_claim`).
- **Esquema `visitas` expuesto:** si alguna vez se expusiera por la API, `blobs.uploaded_by` permitiría «ocupar» un SHA.
  Verificar § 3.1. Hoy solo se expone `visitas_api`.
- **Asociaciones históricas no verificables:** el cliente reintenta en cada ciclo la descarga (GET 404, sin cargo de
  lectura) de fotos que el usuario ya no puede leer; costo bajo, se resuelve con `admin_confirm_file` o dejándolas así.
- **Reversión:** reabre la vulnerabilidad (§ 6).
- **Carga en flujo (1.5.4):**
  - La reserva y la operación A se cobran antes de que R2 verifique. Un contenido alterado deja una reserva pendiente,
    hasta 20 por usuario, que la conciliación libera.
  - Un `Content-Length` falso con el SHA de una foto ajena aún no subida bloquea esa carga (503) hasta la caducidad de 15
    minutos y la conciliación. No se pierden datos.
  - Un cliente sin `Content-Length` usa la ruta en memoria.
  - Ver `CPU_WORKER_WORK.md` § 3.7.
- **Reintentos y deduplicación (1.5.5):**
  - Quien ve un registro puede confirmar el archivo de ese registro sin enviar los bytes. No obtiene posesión, solo
    evita una subida inútil: es lo mismo que la r3 ya permite al editar un registro sin cambiar su archivo.
  - La deduplicación verificada entre usuarios sigue costando unos 1,6 ms de CPU por MB. Con 5 MB o más puede superar
    10 ms; es una ruta rara.
  - Si el Worker 1.5.5 recibe un cuerpo que no se lee (confirmación), lo descarta por la vía nativa. Un cliente que
    corta la conexión no deja nada escrito.
- **1.5.6:**
  - El primer PDF de un aislamiento nuevo puede costar 9–12 ms por el arranque del aislamiento, no por el validador.
    Ocurre una vez por aislamiento; se confirma con § 3.9 de `CPU_WORKER_WORK.md`.
  - La deduplicación verificada de 5 MB sigue en 12–13 ms. La alternativa (verificación delegada en R2) está
    documentada en § 3.11 y se decide con datos de frecuencia.
  - El arnés C12 es un Worker más de QA con acceso de escritura al bucket de originales de QA. Mientras esté
    desplegado, quien tenga `QA_C12_SECRET` **y** el token de un técnico sintético listado puede crear originales
    sintéticos contabilizados en la cuota de ese técnico. Hay que retirarlo al terminar (§ 3.10, paso 5).
- La validación PDF no detecta contenido malicioso (ver § 4.1).
- Todo lo anterior se verificó solo en aislamiento; nada de esto sustituye las pruebas reales del § 5 ni el respaldo
  real de QA.

## 9. SHA-256 de los archivos críticos de despliegue

Calculados sobre el commit entregado (`sha256sum`); Work debe obtener los mismos valores antes de aplicar o desplegar.

| Archivo (`infra/visitas/…`) | SHA-256 |
|---|---|
| `worker/src/index.js` (1.5.6) | `ecb4d140f85d62efd548234145d402d18549e24c87348127aa4bd3dddf36522c` |
| `worker/src/pdf.js` | `532cd91bf12a96b24a546fddfa3293a0c6aee39aac2c857ce62329a206b2eeb3` |
| `supabase/propuestas/20261210000100_visitas_documentos.sql` | `1ad85ecc931c947df05e421460e395b124975da433850f12b09ff032e8e0155e` |
| `supabase/propuestas/20261210000100_visitas_documentos.rollback.sql` | `b28f18120edc28a5c5723c530306771dd0241ba3c3911d9d566d183464ad2dad` |
| `supabase/propuestas/20261211000100_visitas_confirmacion_archivo.sql` (1.5.5) | `6c44881d2feff14c4a6f38846c3968e4db54f16f4e27b7d0c429603808bc1f7f` |
| `supabase/propuestas/20261211000100_visitas_confirmacion_archivo.rollback.sql` (1.5.5) | `670cb810625cb285e6fb8cd5fada222f800a0a5f871e5c224635651ae5130847` |
| `tools/huella-visitas.sql` | `6ee78bdc9649741740c9a6b64cec8e4cb4308c9f109ce5dc42fef5c2154b7c7d` |
| `tools/verificar-respaldo.mjs` | `8e67ed81c13a474a3598fc538c03d47c1d0aa170f63d7eedb52616e276c23aa0` |
| `tools/normalizar-permisos-restauracion.sql` | `faa7b0904104d5fb191691ae7170b4560ca8ac7e969e6557f5d1853db3ec9e36` |
| `contracts/documentos.mjs` | `15342fbe7b732af6a2a303f8720263aa6f42fbe6c9e662229b7fd2e46c9ae515` |
| `tools/medir-carga-qa.mjs` (1.5.6) | `bdda7612dfa1145d9b5cc967889405f783add5c71bc1e1cafd3a172461f532ee` |
| `qa/c12/index.js` (1.5.6, arnés QA aparte) | `059aaf605caf4c1e16d88e85d6f9c944e7743c7847c26d12a822175b69839b2d` |
| `qa/c12/wrangler.toml.example` (1.5.6) | `75fbdc916703e8399c8992133f89e87b45a12bc10808b75f93eca91e62b3bee5` |
| `tools/c12-qa.mjs` (1.5.6) | `cd2536116509cfcc62724f1d818d09d804daacbb557b0c339f473c0be8f3d859` |
| `tools/conciliar-lotes.mjs` | `2e4ee8254054986e3d18970fdd3d985dd1441ee0ea2beced3eef5ed634b9373a` |

Con la 1.5.6 cambian `worker/src/index.js` (solo la cabecera de diagnóstico y exportaciones) y
`tools/medir-carga-qa.mjs`, y se agregan el arnés `qa/c12/` y `tools/c12-qa.mjs`. **Ninguna SQL cambia**; `pdf.js`
tampoco. Valores 1.5.5 (reversión: commit `89f8acd`): `index.js` = `7a21a80f…b1c720`, `medir-carga-qa.mjs` =
`57811b65…25e309`.

Con la 1.5.5 cambiaron `worker/src/index.js` y `tools/medir-carga-qa.mjs`, y se agregó la propuesta 20261211000100.
Valores anteriores: `index.js` 1.5.4 = `d8cdb02e…6321908` (reversión: commit `021b5a2`) y 1.5.3 = `da9c26e7…fbe261`
(commit `1ea9c58`). `pdf.js`, la r3, la huella y los contratos no cambian.

Comprobación: `cd infra/visitas && sha256sum worker/src/index.js worker/src/pdf.js supabase/propuestas/2026121*.sql tools/*.sql tools/verificar-respaldo.mjs tools/medir-carga-qa.mjs tools/conciliar-lotes.mjs tools/c12-qa.mjs qa/c12/index.js qa/c12/wrangler.toml.example contracts/documentos.mjs`.
