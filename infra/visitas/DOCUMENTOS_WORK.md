# Visitas 1.5.2 · Soportes documentales sincronizados — guía para ChatGPT Work

> **Estado:** propuesta **r2** corregida tras el preflight de Work en PostgreSQL 17.11, que encontró dos fallos
> bloqueantes en la r1. **Solo se probó en aislamiento** (PostgreSQL 16.15 y 17.11 locales, Worker en Node y en
> workerd/Miniflare). **No** se aplicó en Supabase, **no** se desplegó el Worker y **no** hay pruebas reales aprobadas.
> Ninguna instrucción de este documento debe ejecutarse sin autorización expresa. No contiene secretos.
> Nunca se interviene `control-tarjetas-demo`.

## 0. Qué corrige la r2 (resumen)

| Fallo del preflight | Causa raíz | Corrección |
|---|---|---|
| **A.** Documento de modalidad «app» aceptado sin SHA-256 (y con el blob de otro usuario) | `records_guard` solo verificaba la copia **cuando** `copySha256` venía informado: la ausencia del SHA se interpretaba como «documento solo local». Además no comprobaba quién poseía el archivo. | Modalidad explícita y obligatoria (`app`, `carpeta`, `hibrido`); la copia es **obligatoria** en `app` e `hibrido` (salvo la excepción documentada `pdf-grande`); tipo, tamaño y registro coherentes; **posesión** del archivo (`visitas.blob_grants`); registro asociado visible y del mismo productor. |
| **B.** El Worker aceptaba un PDF truncado | `sniffsAs` solo miraba los 5 primeros bytes (`%PDF-`). | Validación estructural acotada (`worker/src/pdf.js`) **antes** de reservar cuota o escribir en R2; tope propio `MAX_DOCUMENT_BYTES`; servicio privado como descarga con CSP `sandbox`. |

## 1. Contrato final de modalidades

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

**Conocer un SHA-256 no da acceso.** Para que un documento referencie un blob, el usuario debe poseerlo: lo registra
`register_blob` al cargarlo (`carga`), `admin_resolve_upload` en la conciliación (`conciliacion`) o `claim_blob` cuando
el Worker recibe el contenido completo de un archivo que ya existía (`duplicado`, deduplicación legítima). Las tres vías
exigen la firma HMAC del Worker, que solo se emite tras verificar el SHA-256 de los bytes recibidos. La tabla
`blob_grants` tiene RLS sin políticas y sin privilegios para `authenticated`.

Estados que verá el usuario (cuando se active el cliente): `solo-metadatos` (nunca se ofrece como archivo disponible
en otro equipo), `obligatoria-pendiente`, `registrada`, `sin-copia-local` (requiere copia pero el equipo ya no la
tiene: no se sincroniza y se informa).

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
Ensayado con datos sintéticos en `tests/respaldo.test.mjs` (que también comprueba que un volcado alterado se detecta).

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

## 3. Aplicar la propuesta en QA

1. Preflight: `select current_setting('server_version');` (esperado 17.x) y huella guardada (§ 2).
2. SQL editor de QA: ejecutar **completo** `supabase/propuestas/20261210000100_visitas_documentos.sql`. Es un único
   bloque: si un fragmento esperado no aparece exactamente una vez, aborta sin cambiar nada. Se niega a aplicarse dos veces.
3. Verificación:

```sql
select value from visitas.settings where key = 'proposal_documents';             -- '20261210000100-r2'
select count(*) from visitas.blob_grants;                                         -- = blobs con uploaded_by (respaldo de posesión)
select pg_get_functiondef('visitas.records_guard'::regproc) like '%document_guard%';   -- true
select has_table_privilege('authenticated', 'visitas.blob_grants', 'select');     -- false
select proname from pg_proc where pronamespace in ('visitas'::regnamespace, 'visitas_api'::regnamespace)
  and proname in ('grant_blob', 'claim_blob', 'document_copy_check', 'document_parent_check', 'document_guard') order by 1;   -- 5 filas
```

## 4. Worker candidato en QA

Orden obligatorio: **primero el SQL (§ 3), después el Worker.** Con `ACCEPT_DOCUMENTS = '1'` el Worker llama a
`claim_blob`, que solo existe con la propuesta aplicada.

1. Desplegar el código de esta rama en el Worker **QA** sin `ACCEPT_DOCUMENTS` (o vacío). Comprobar que las fotos
   funcionan igual que en 1.5.1 (carga, reenvío idempotente, lectura, enlace, conciliación).
2. Agregar las variables no secretas `ACCEPT_DOCUMENTS = "1"` y, si se quiere explicitar, `MAX_DOCUMENT_BYTES = "2621440"`
   (por defecto 2,5 MiB, igual que el cliente; máximo admitido 25 MiB). Volver a desplegar el Worker QA.
3. No se agregan secretos nuevos.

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

## 5. Pruebas reales en QA (las ejecuta Work; hoy **no** hay ninguna aprobada)

Usar archivos **sintéticos** (por ejemplo `infra/visitas/tests/fixtures/pdf/*.pdf`) y cuentas de prueba de QA.

| # | Prueba | Esperado |
|---|---|---|
| 1 | PUT de cada PDF de `tests/fixtures/pdf` (digital, escaneado, multipágina, xref comprimida, incremental, incremental comprimido, linealizado) | 201 |
| 2 | PUT de un PDF truncado (`head -c 9000 digital.pdf`) | 422 `PDF_INVALID`; sin objeto nuevo en R2; cuota sin cambios |
| 3 | PUT de `%PDF-` solo; HTML declarado como PDF; JPEG declarado como PDF | 422 / 415 / 415 |
| 4 | PUT de PDF > 2,5 MiB | 413 |
| 5 | Documento `app` sin `copySha256` vía `/v1/changes` | `rejected` («Copia obligatoria sin SHA-256 válido») |
| 6 | Documento `app` con la copia recién cargada | `ok` |
| 7 | Documento `carpeta` con `folderPath` relativo; con ruta absoluta | `ok`; `rejected` |
| 8 | Técnico B referencia el SHA de un PDF del técnico A sin cargarlo | `forbidden`; `GET /v1/blobs/:sha` de B → 404 |
| 9 | Técnico B carga el mismo PDF completo y luego lo referencia en su registro | 201 `existed: true`; documento `ok` |
| 10 | Documento de un productor distinto al del registro asociado | `rejected` |
| 11 | `GET` del PDF | `attachment`, CSP `sandbox`, `nosniff` |
| 12 | Fotos: carga, idempotencia, lectura, enlace, conciliación por lotes de 5 y 3 | sin cambios respecto de 1.5.1 |
| 13 | `ACCEPT_DOCUMENTS` vacío | PDF → 415; fotos normales |

## 6. Reversión (segura, nunca borra datos)

1. Quitar `ACCEPT_DOCUMENTS` del Worker QA y volver a desplegar (el código 1.5.2 sin la variable se comporta como 1.5.1
   para fotos; los PDF se rechazan con 415).
2. Si se quiere volver también al código anterior del Worker: redeplegar 387e964 (1.5.1).
3. SQL: `supabase/propuestas/20261210000100_visitas_documentos.rollback.sql`. **Se niega** si existen documentos
   sincronizados o blobs PDF registrados («la reversión no borra datos»): en ese caso se deja la propuesta aplicada con
   el Worker sin `ACCEPT_DOCUMENTS` (inofensivo) y se consulta a Claude. **Nunca** borrar documentos, blobs, registros
   ni objetos de R2 para forzar la reversión.
4. Sin datos documentales, la reversión restituye funciones, políticas, restricciones e índices **idénticos** a los
   previos (verificado en aislamiento comparando instantáneas). Comprobar con la huella del § 2 (debe coincidir salvo
   `audit`, que puede crecer).

## 7. Activación del cliente (posterior; la hará Claude)

Hoy: `DOC_SYNC.enabled = false` y `documents` **no** está en `SYNC_STORES` (lo vigila
`tests/visitas-documentos-sync-gate.test.mjs`). La preview no lo activa.

Precondiciones, todas con evidencia de Work: respaldo y restauración verificados (§ 2); SQL aprobado y aplicado en QA
(§ 3); Worker desplegado y validado (§ 4); pruebas reales del § 5 aprobadas; CPU medido (`CPU_WORKER_WORK.md` § 3.5).

Contrato del cliente (`syncPlan` de `contracts/documentos.mjs`): 1) subir la copia (`PUT /v1/blobs/:sha`), 2) confirmar
que el SHA quedó registrado (201, o `HEAD` 200), 3) recién entonces enviar los metadatos por `/v1/changes`. Sin copia
obligatoria, solo metadatos. Errores: 413/415/422 → estado `error` con el mensaje (no se reintenta); 503
`QUOTA_PENDING`/`REGISTER_PENDING`/`CLAIM_PENDING` y 502 → reintento con espera creciente; `rejected`/`forbidden` en
metadatos → error visible sin perder el documento local; conflicto de revisión → mismo tratamiento que los demás
almacenes. Recuperación desde otro equipo: lectura privada `GET /v1/blobs/:sha` (o enlace temporal). Se conservan el
original en carpeta, los documentos de IndexedDB y los respaldos ZIP; un documento `carpeta` o `pdf-grande` se muestra
como «solo en el equipo de origen».

## 8. Riesgos conocidos

- **Fotos (preexistente, no se cambia en 1.5.2):** un usuario que conozca el SHA de una foto ajena puede crear su
  propio registro `photos` con ese SHA y así leer el original (la política `blobs_read` admite blobs referidos por
  fotos visibles). Para documentos esto ya está cerrado con `blob_grants`. Extenderlo a fotos es un cambio de
  comportamiento del flujo vigente; queda propuesto como seguimiento.
- La posesión del archivo se registra para quien lo carga; un supervisor que edite un documento ajeno sin cambiar su
  copia no necesita poseerla (diseño).
- La validación PDF no detecta contenido malicioso (ver § 4.1).
