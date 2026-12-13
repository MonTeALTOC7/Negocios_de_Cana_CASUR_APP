# Visitas 1.6 · Integración documental bidireccional — diseño definitivo y F0 implementada

Fecha: 13-Dic-2026 · Rama `claude/maestro-central-visitas` (PR #79) · Base funcional: Visitas 1.5.6 (`a5e3d0f`) ·
Borrador: `8ec4a32` · **F0 implementada en esta rama (frontend Visitas 1.6.0, candidato para preview QA; sin publicar).**

> **Estado:**
> - **F0 — Protección y recuperación documental: implementada** (§ 10 a § 15). Prioridad: proteger la información
>   existente antes de ampliar la funcionalidad documental.
> - **F1–F4: criterios de diseño aprobados, sin implementar** (descarga bajo demanda, «disponible sin conexión» por
>   expediente, estados separados de metadatos y archivo, backfill documental, interruptor remoto apagado por defecto,
>   integración por productor, finca, suerte, solicitud, reserva y entrega).
> - Sigue sin cambios: `DOC_SYNC.enabled = false`, `documents` fuera de `SYNC_STORES`, `ACCEPT_DOCUMENTS` sin activar,
>   sin infraestructura, SQL aplicada, buckets ni otros módulos.
> - **Auditoría de Codex:** el archivo `AUDITORIA_VISITAS.md` citado en la instrucción de F0 **no llegó adjunto** (solo
>   la evidencia JSON de QA 1.5.6). La matriz (§ 10) incorpora los hallazgos que la instrucción nombra (P1-03, P2-02,
>   P2-03, la mezcla reproducida entre usuarios y sus escenarios) y queda **pendiente de cruce** con el texto de Codex.
>
> Las referencias `archivo:línea` de § 1 corresponden a `a5e3d0f`; las de § 10 en adelante, al commit de F0.

## 0. Punto de partida

Work cerró F1–F14, C1–C12 y D1–D13:
- 0 reservas pendientes y 0 asociaciones sin verificar;
- conciliación en lotes de 5;
- r3 y `record_has_file` operativas.

El servidor ya acepta documentos:
- `records.store = 'documents'` y `document_guard`;
- copia obligatoria según la modalidad y posesión r3;
- validación PDF en el Worker.

Lo que falta es el **cliente**. Hoy los documentos viven solo en el equipo donde se crearon (IndexedDB «documents», más
la carpeta local en PC).

Objetivo de la etapa: utilidad operativa (documentos disponibles en PC y teléfono, ligados a solicitudes, reservas,
entregas y expedientes), **sin perder ningún documento local** y con activación reversible. No se busca otra
optimización del Worker.

## 1. Diagnóstico

### 1.1 Hallazgos preliminares (confirmados en el código)

| # | Hallazgo | Evidencia | Impacto | Gravedad |
|---|---|---|---|---|
| H1 | **El cierre de sesión borra documentos nunca enviados.** `logout()` solo revisa la cola (`outbox`) y los borradores. Los documentos no entran en la cola porque no están en `SYNC_STORES`. Luego `wipePersonalData()` vacía el almacén `documents`, que está en `PERSONAL_STORES` | `sync.js:81-93`, `store.js:24`, `store.js:162-178` | Pérdida de las copias en la app y de los metadatos (tipo, vínculo a reserva, SHA). En modo carpeta, el original queda en disco pero sin metadatos. El diálogo dice «ya confirmados por el servidor», lo que es **falso para documentos** (`views-more.js:415`) | **Crítica, vigente hoy** |
| H2 | **`wipePersonalData` no distingue lo confirmado.** Su única guarda es `outbox.count() == 0`, y los documentos no pasan por la cola | `store.js:169-177` | La misma pérdida de H1 por cualquier llamada futura | Crítica |
| H3 | **`localDataCount()` no cuenta documentos** (cuenta `visits`, `findings`, `followups`, `photos`, `backups` y `outbox`) | `sync.js:42-45` | Con solo documentos en el equipo, **otro usuario puede iniciar sesión**. Verá los documentos del anterior (el almacén no se filtra por dueño) y, al activar la sincronización, `enqueueAll` los enviaría **a su nombre**. `adopted` también los omite | **Alta** (privacidad y autoría) |
| H4 | **El cursor remoto avanza sin aplicar los documentos.** `pull()` descarta todo `store` fuera de `STORES` y aun así avanza `since` página por página | `sync.js:256-272` | Los documentos que el servidor ya tiene (las 14 cargas de D1–D13 en QA y las futuras de otro equipo) **no volverán a bajarse nunca** con el cursor actual. Hace falta un backfill | Alta al activar |
| H5 | **Indicadores optimistas:** | | Se muestra «disponible» lo que puede no estarlo; contradice la regla de no presentar como disponible lo no verificado | Media |
| | — `docTags()` pinta «En este equipo» **siempre** | `views-supports.js:46-48` | | |
| | — `docStatus().local` es verdadero con solo una miniatura (`!!doc.thumb`) | `documents.js:39` | | |
| | — `inFolder` = «hay `folderPath`», sin comprobar el equipo, el permiso ni la existencia del archivo | `documents.js:37` | | |
| | — Un documento recibido de otro equipo diría «Original en carpeta» en un teléfono que no tiene esa carpeta | | | |

### 1.2 Hallazgos adicionales

| # | Hallazgo | Evidencia | Impacto |
|---|---|---|---|
| H6 | La carpeta elegida (`settings.docFolder`, un `FileSystemDirectoryHandle`) **no se borra al cerrar sesión** (no está en `PERSONAL_SETTINGS`) | `store.js:164` | El usuario siguiente escribe en la carpeta del anterior y puede leer sus originales |
| H7 | El documento no guarda **dueño** (`ownerId`), **entorno** (`env`) ni **equipo de la carpeta** | `documents.js:114-117` | No se puede decidir con certeza qué adoptar, qué enviar ni dónde está el original |
| H8 | El reintento (`markError`) trata **todo** error como transitorio | `sync.js:242-246` | Un rechazo permanente (PDF inválido, copia corrupta, contrato) se reintentaría para siempre, gastando datos y cuota de operaciones |
| H9 | El expediente del productor (`views-dossier.js`) **no muestra documentos**; solo aparecen en la ficha de la solicitud o atención | `views-dossier.js` (sin referencias a `documents`) | Prioridad 10 sin cubrir |
| H10 | El respaldo ZIP guarda los documentos solo en la parte 1, y `markExported` no registra qué documentos (ni qué revisión) cubre | `backup.js:54-55`, `backup.js:61-67` | No hay base para permitir un cierre de sesión «cubierto por respaldo» |
| H11 | La restauración desde ZIP pone `thumb: null` y no comprueba dueño ni entorno | `backup.js:139-146` | Un ZIP de otro usuario se mezcla sin aviso |
| H12 | *(General, previo)* El cursor usa `seq > since` con RLS de invocador. Si a un técnico se le **amplía** la asignación, los registros antiguos que pasan a ser visibles quedan por debajo de su cursor y no se bajan | `20261202000100_visitas_schema.sql:294-305` | Afecta también a documentos históricos de productores recién asignados. El backfill de §2.6 lo cubre para documentos; para el resto se documenta |

## 2. Arquitectura propuesta

### 2.1 Principios

1. **El equipo es la fuente hasta que el servidor confirma.** Ningún documento local se borra, ni en migración, ni al
   cerrar sesión, ni al cambiar de cuenta, mientras no esté confirmado por el servidor **o** cubierto por un respaldo
   confirmado y aceptado expresamente.
2. **Metadatos y archivo tienen estados separados.** «Sincronizado» se refiere a los metadatos. La disponibilidad del
   archivo se informa aparte, en este equipo, en el servidor y en la carpeta.
3. **Solo se declara lo verificado.**
   - Una copia local cuenta como «en este equipo» si su SHA-256 coincide.
   - Una copia cuenta como «en el servidor» si el servidor aceptó los metadatos que la exigen. `document_guard` rechaza
     sin blob registrado y sin posesión, así que la aceptación lo prueba.
   - Un original en carpeta se declara presente solo si se comprobó en **este** equipo.
4. **Se conservan las tres modalidades** (`app`, `carpeta`, `hibrido`) y la excepción `pdf-grande` del contrato. El
   original nunca se recomprime. La copia de imagen sigue siendo la optimizada de 1.5 (150–500 KB) y el PDF ≤ 2,5 MiB
   viaja tal cual, con sus firmas.
5. **Nada local sale del equipo:** ni handles, ni rutas absolutas, ni miniaturas. Solo una ruta relativa
   (`isRelativeFolderPath`) y un identificador opaco del equipo.

### 2.2 Modelo de documento (schema 2, solo agrega campos)

> **Corrección definitiva (F0):** la procedencia se guarda como `ownerKey` = usuario + entorno + servidor (no solo
> `ownerId`), con `ownerHint` (dueño probable, solo orientativo) y `review` (procedencia por confirmar). La comprobación
> del original es `folderVerified = {device, sha256, at, missing}` (sustituye a `folderDevice` + `folderCheckedAt` +
> `folderMissing`). Los históricos **no** se atribuyen al dueño actual (ver § 11.3).

| Campo nuevo | Origen | Se envía | Uso |
|---|---|---|---|
| `ownerId` | `deviceOwner.id` al crear; en migración, el dueño actual (o `null` si no hubo sesión) | Sí (el servidor usa `owner_id` del JWT; el campo es informativo) | Adopción, aislamiento entre cuentas |
| `env` | Entorno de la sesión | Sí (como los demás registros) | Rechazo entre entornos |
| `folderDevice` | `deviceId` del equipo que escribió el original en la carpeta | Sí (opaco, aleatorio) | Saber si el original está **aquí** o en otro equipo |
| `copyVerifiedAt` | Última comprobación del SHA de la copia local | No | Indicador «en este equipo (verificado)» |
| `folderCheckedAt`, `folderMissing` | Comprobación del archivo en la carpeta | No | Indicadores «original en carpeta» o «no encontrado» |
| `remote` | `{metaRev, copyConfirmedAt, lastError, errorKind}` | No | Estado remoto del documento |

`thumb`, `copy` y los handles nunca se envían; `documentForSync` ya los quita. Hay que confirmar con una prueba que
`document_guard` acepta los campos nuevos (hoy no rechaza campos desconocidos; § 6, T-G3).

### 2.3 Estados documentales (puros y verificables)

Una función pura nueva, `docState(doc, ctx)`, en `infra/visitas/contracts/documentos.mjs` (compartida con las pruebas).
Su contexto: `deviceId`, la entrada de la cola, el `syncState` y si la sincronización está habilitada.

Devuelve dos ejes independientes, **metadatos** y **archivo**:

| Estado pedido | Eje | Condición exacta |
|---|---|---|
| Metadatos sincronizados | metadatos | `syncState.status = 'sincronizado'` y sin entrada en la cola |
| Archivo pendiente | metadatos | Entrada en la cola `pendiente` (copia o metadatos sin confirmar) |
| Error recuperable | metadatos | Cola `error` con `errorKind = 'transitorio'`: red, 5xx, 429, `QUOTA_OPS`, `QUOTA_UNVERIFIABLE` o 503 `REGISTER_PENDING` |
| Rechazo permanente | metadatos | Cola `rechazado`: 422 `PDF_INVALID`/`SHA`, 413, 415 con la sincronización habilitada, `forbidden` o error de contrato de `document_guard`. **No se reintenta solo**; ofrece una acción |
| Conflicto | metadatos | Cola `conflicto` (revisión remota distinta) |
| Copia disponible en este equipo | archivo | `doc.copy` y `sha256(copy) = copySha256` (`copyVerifiedAt`) |
| Copia disponible en servidor | archivo | Copia exigida por la política y metadatos sincronizados (el guard lo garantiza), o PUT confirmado con el mismo SHA |
| Original exclusivamente en carpeta local | archivo | Política `solo-metadatos` y `folderDevice = deviceId` y archivo comprobado (no `folderMissing`). En otro equipo se dice **«Original en la carpeta de otro equipo»** |
| Archivo no disponible | archivo | La política exige copia y no hay copia local verificada **ni** remota confirmada; o la descarga falla el SHA; o la carpeta no tiene el archivo |

El estado combinado que ve el usuario resulta de ambos ejes. Ejemplo: «Sincronizado · copia en el servidor · no
descargada en este equipo».

### 2.4 Flujo de subida (por documento)

Usa `syncPlan()`, que ya existe en el contrato:

1. **Copia exigida y presente:**
   - comprobar el SHA local, con rechazo permanente local si no coincide;
   - HEAD `/v1/blobs/:sha` (200 si ya la posee: no se reenvía);
   - si no, PUT con `X-Photo-Id` = id del documento.
2. **Metadatos:** `POST /v1/changes` con `documentForSync()`, que quita binarios, fija el productor desde el registro
   padre y declara `pdf-grande`.
3. Si es `ok`, se marca `syncState` y `remote.copyConfirmedAt`.
4. Los documentos van en el **mismo lote** que los demás registros, pero **después** de su registro padre (orden por
   `queuedAt`; si el padre sigue en la cola, el documento espera). Así se evita el rechazo de `document_parent_check`.

**Menos retransmisiones:**
- HEAD antes de PUT. Desde 1.5.5 el Worker confirma sin leer el cuerpo al poseedor y al editor de un registro
  existente.
- La copia de imagen es determinista **en el equipo que la creó**. Los otros equipos reciben la copia y no la
  recodifican.
- Los cambios de solo metadatos (título, vínculo a reserva, retiro lógico) no vuelven a subir la copia: el SHA no cambia.

### 2.5 Flujo de bajada

- **Metadatos:** siempre que la sincronización documental esté habilitada. Se preservan `copy` y `thumb` locales si el
  SHA coincide, como ya se hace con las fotos.
- **Copia del servidor: bajo demanda por defecto**, no en bloque como las fotos. El teléfono tiene poco espacio y cada
  descarga es una lectura clase B.
  - Al **abrir** el documento: se descarga, se verifica el SHA y se guarda.
  - **«Disponible sin conexión»** por expediente de productor o por solicitud: se descarga por tandas con el mismo
    control de espacio que las fotos (`usage/quota < 0,9`).
  - Opción automática solo para imágenes ≤ 500 KB de los registros abiertos del técnico (configurable).
- **Modo carpeta en otro equipo:** solo metadatos. Se muestra «Original en la carpeta de otro equipo», nunca un botón
  «Abrir» que falle.

### 2.6 Recuperación de documentos que el cursor ya saltó (H4): backfill con cursor propio

- Se agrega `cfg.docSince` (cursor documental), inicializado en `0` al habilitar.
- **Backfill:** un recorrido `GET /v1/changes?since=docSince` que aplica **solo** `store = 'documents'` y avanza
  `docSince` por página, hasta alcanzar el `since` general. Después los documentos fluyen por el ciclo normal y
  `docSince` se descarta.
- **Costo:** relee las páginas de metadatos de todos los registros visibles (de 200 en 200). No toca R2, así que no
  gasta operaciones de cuota. Con los volúmenes de QA y del piloto (cientos o pocos miles de registros) son pocas
  páginas, una sola vez por equipo.
- **Seguridad frente a carreras:** se aplica la misma regla del ciclo normal (no se pisa un cambio local en cola ni una
  revisión local mayor).
- **Alternativa descartada por ahora:** una función SQL aditiva `pull_store(p_store, p_since)` ahorraría tráfico pero
  agrega SQL. Solo se propone si el backfill real supera unas 50 páginas.
- **H12 para documentos:** el backfill también se dispara (`docSince = 0`) cuando cambian las asignaciones del usuario
  (`user.assignments` distinto en `/auth/refresh`).

### 2.7 Sesión, cuenta y migración local (H1, H2, H3, H6, H7)

> **Sustituido por § 11 (definitivo, implementado en F0).** Cambios respecto de este borrador: el cierre de sesión ya
> no borra nada; la retirada de datos es una acción aparte con barrera estricta; un ZIP «confirmado» por un clic no es
> evidencia (hace falta **comprobarlo** releyendo los archivos); los documentos sin dueño **no** se adoptan solos; la
> migración no infiere `folderDevice`; el retorno directo a 1.5.1 no es seguro (§ 13).

- **`localDataCount()`** cuenta también `documents` (no retirados).
- **Cambio de usuario:** se rechaza si quedan documentos de otro dueño, como con los registros.
- **Adopción:** solo documentos con `ownerId = null` (creados antes de la primera sesión), con aviso explícito («N
  documentos del equipo pasarán a su nombre»). Un documento con `ownerId` de otra persona **nunca** se adopta.
- **`logout()`:** además de la cola y los borradores, cuenta los **documentos no confirmados**: los que no tienen
  `syncState` sincronizado, o que exigen copia y no tienen `copyConfirmedAt`.
  - Con la sincronización documental **deshabilitada**, esos documentos nunca se confirmarán. El cierre solo procede
    si un **respaldo ZIP confirmado** cubre cada documento en su revisión actual (H10: `markExported` registra
    `docIds`/`rev`) **y** el usuario acepta un diálogo que los enumera:
    - «Estos N documentos quedarán solo en el respaldo ZIP (y M originales en la carpeta local)».
  - Si no, `PENDING`, con el conteo de documentos y la acción «Exportar respaldo».
  - El texto del diálogo deja de afirmar «ya confirmados por el servidor» cuando no es cierto.
- **`wipePersonalData()`:** guarda propia dentro de la misma transacción. Aborta si hay documentos no confirmados que no
  estén cubiertos por la lista autorizada que recibe de `logout()`. También borra `docFolder` (H6). El **contenido** de
  la carpeta en disco nunca se toca.
- **Migración local** (`DB_VERSION 5`, en la transacción de actualización, solo agrega):
  - `documents`: `schema: 2`, `ownerId` = dueño actual o `null`, `env` del dueño;
  - `folderDevice` = `deviceId` cuando hay `folderPath` (el original lo escribió este equipo: hoy no hay otra fuente);
  - índice `ownerId`. No se borra nada.
  - Prueba de la migración sobre bases 1.5.0, 1.5.1 y 1.5.6, con documentos de los tres modos.

### 2.8 Recuperación de documentos históricos

1. **Equipos que aún los tienen:** al habilitar, `enqueueAll` incluye `documents`, ya sea por adopción o por dueño
   coincidente.
2. **Respaldos ZIP:** la restauración ya agrega documentos que faltan. Se le suma la verificación de dueño y entorno
   (aviso si no coinciden) y que la miniatura se regenere.
3. **Originales en carpeta sin metadatos** (borrados por un cierre de sesión anterior, H1): una acción **«Revincular
   desde la carpeta»** recorre `Visitas_CASUR_documentos/`.
   - Si un archivo coincide por SHA-256 con un documento existente sin original local, lo vuelve a vincular.
   - Si no coincide con nada, lo ofrece como **documento recuperado**: el técnico elige solicitud o atención y tipo, y
     queda marcado `recovered: true`.
   - El nombre trazable `AAAA-MM-DD_tipo_productor_<id8>.ext` ayuda a sugerir el vínculo.
   - Nunca se adopta en silencio.
4. **Servidor:** los documentos que el cursor saltó se recuperan con el backfill (§ 2.6).

### 2.9 Manejo de errores y reintentos

- Clasificación en `markError`:
  - **transitorio** (backoff actual, hasta 15 min; cuota: 1 h);
  - **permanente** (estado `rechazado`, sin reintento automático, con acción para el usuario: volver a capturar, cambiar
    a modo carpeta o retirar).
- La copia local se verifica antes de cada PUT. Si no coincide, el error es permanente local («la copia del equipo está
  dañada; vuelva a adjuntar el original»). No se envía nada.
- Un 503 `REGISTER_PENDING` y un 502 `pending` son transitorios: el original quedó en R2 o pendiente, y la conciliación
  existente lo resuelve.

### 2.10 Control de almacenamiento

- **En el equipo:**
  - descarga bajo demanda;
  - «Liberar copias descargadas»: solo copias **recibidas** del servidor y confirmadas allí. **Nunca** las creadas en
    este equipo sin confirmar;
  - indicador por expediente del espacio usado.
- **En el servidor:**
  - la cuota de originales ya incluye las copias de documentos (blobs);
  - los avisos de 6, 7 y 8 GB existentes se muestran también en la tarjeta de documentos;
  - los PDF > 2,5 MiB siguen sin copia (`pdf-grande`): el original solo vive en la carpeta.

### 2.11 Integración con expedientes de productores

- El expediente (`views-dossier.js`) agrega una pestaña o sección **Documentos**:
  - todos los documentos del productor (de sus solicitudes, atenciones, reservas y entregas), con filtros por tipo,
    estado y equipo;
  - acceso al registro de origen.
- Cada reserva SIAGRI y cada entrega muestra sus documentos vinculados (`reservationId`; `deliveryId` ya existe en el
  modelo y la interfaz aún no lo usa).
- Los informes individuales (`reports.js`, «Referencias documentales») usan el estado de dos ejes y no afirman
  disponibilidad no verificada. El SHA original se marca «declarado» cuando el original solo está en carpeta.

## 3. Estrategia de activación reversible

| Etapa | Qué se habilita | Interruptor | Reversión |
|---|---|---|---|
| **0. Protección** (puede publicarse con la sincronización apagada) | H1, H2, H3, H5, H6, H7, H10, H11, P1-03, P2-02, P2-03 y la migración v5. No envía ni recibe documentos | Ninguno: son correcciones | **No** volver a 1.5.1 (no abre una base v5 y su cierre de sesión borraría documentos): retorno a 1.6.x compatible con v5 (§ 13) |
| **1. Solo bajada** | Metadatos y backfill; copias bajo demanda. No se envían documentos | `DOC_SYNC.mode = 'pull'` (cliente) **y** `features.documents ≥ 'pull'` del servidor | Servidor: `features.documents = 'off'`. El cliente conserva lo recibido y deja de pedir |
| **2. Subida controlada** | Envío de documentos de usuarios piloto (lista en el Worker) | `features.documents = 'on'` + `ACCEPT_DOCUMENTS=1` (PDF) | `features.documents = 'pull'` o `'off'`: los documentos locales **siguen en la cola** (no se borran ni se pierden; el cierre de sesión los protege) |
| **3. General** | Todos los técnicos | Igual, sin lista | Igual |

**Interruptor remoto: señal al cliente ≠ autorización efectiva.** `features.documents` solo **indica** al cliente qué
etapa usar; no autoriza nada. La autorización efectiva la sigue aplicando el servidor en cada operación (RLS,
`document_guard`, posesión r3, `ACCEPT_DOCUMENTS` y, en la etapa 2, la lista piloto comprobada en el Worker al recibir
cada carga). Un cliente modificado que ignore la señal no gana permisos.

**Interruptor remoto (cambio pequeño en el Worker, etapa 1):** un campo `features: {documents: 'off'|'pull'|'on'}` en
las respuestas de `/auth/login`, `/auth/refresh` y `/v1/quota`, leído de una variable del Worker (`DOC_SYNC_CLIENT`) y,
opcionalmente, de una lista de usuarios piloto.
- Permite apagar sin republicar el frontend.
- **No requiere SQL ni bucket nuevo.**
- `ACCEPT_DOCUMENTS` no basta como interruptor: solo bloquea PDF, y las copias de imagen pasarían igual.

El cliente habilita una etapa solo si **ambos** (el código y el servidor) lo permiten. Ante una respuesta sin
`features` (Worker anterior), queda en `off`.

## 4. Plan de implementación (por fases, cada una con su PR o commit verificable)

1. **F0. Protección local**, sin red documental: H1–H3, H5, H6, H10, H11, migración v5 y pruebas. Requiere publicar el
   frontend (con autorización), porque protege datos **hoy**.
2. **F1. Estados:** `docState()` en el contrato, chips de dos ejes y detalle por documento; el expediente con la sección
   Documentos.
3. **F2. Bajada:** interruptor `features` en el Worker; pull de documentos, backfill `docSince` y descarga bajo demanda
   verificada.
4. **F3. Subida:** cola documental (`SYNC_STORES` + `documents`, gateado), `syncPlan` en `push`, clasificación de
   errores, «Revincular desde la carpeta» y `deliveryId` en la interfaz.
5. **F4. Piloto en QA** (Work) y general.

## 5. Cambios necesarios por archivo

| Archivo | Fase | Cambio |
|---|---|---|
| `modules/visitas/js/store.js` | F0 | `DB_VERSION 5` con la migración de `documents`; `PERSONAL_SETTINGS` + `docFolder`; guarda de documentos no confirmados en `wipePersonalData(authorized)`; en F3, `SYNC_STORES` + `documents` |
| `modules/visitas/js/sync.js` | F0–F3 | `localDataCount` + documentos; `login` (dueño y adopción de documentos); `logout` (conteo, cobertura por respaldo, texto); `features`; `pull` de documentos + `docSince` (backfill); `push` con `syncPlan` y orden padre → documento; `markError` transitorio o permanente; `downloadDocCopy(id)` verificada |
| `modules/visitas/js/documents.js` | F0–F3 | Schema 2 (`ownerId`, `env`, `folderDevice`); `docStatus` sustituido por `docState` (contrato); `verifyCopy`, `checkFolderFile`; `relinkFromFolder()`; `openDocument` con descarga bajo demanda; `DOC_SYNC.mode` |
| `modules/visitas/js/backup.js` | F0 | `markExported` registra `docIds` y revisión; restauración con control de dueño y entorno y miniatura regenerada |
| `modules/visitas/js/views-supports.js` | F0–F1 | Sin chip fijo «En este equipo»; chips de dos ejes; detalle del estado; acciones (reintentar, descargar, disponible sin conexión, revincular); `deliveryId` en F3 |
| `modules/visitas/js/views-more.js` | F0–F1 | Diálogo de cierre de sesión con conteo de documentos y cobertura por respaldo; tarjeta «Documentos» en Sincronización (por estado) |
| `modules/visitas/js/views-dossier.js` | F1 | Sección Documentos del productor, con filtros |
| `modules/visitas/js/reports.js` | F1 | Columna de almacenamiento con los estados de dos ejes; SHA del original «declarado» o «verificado» |
| `infra/visitas/contracts/documentos.mjs` | F1 | `docState()` puro; `folderDevice` en la lista de campos admitidos; pruebas de paridad |
| `infra/visitas/worker/src/index.js` | F2 | `features.documents` desde `DOC_SYNC_CLIENT` y la lista piloto (sin SQL) |
| `tests/visitas-documentos-sync-gate.test.mjs` | F3 | Se actualiza al activar (hoy debe seguir exigiendo `false` y fuera de `SYNC_STORES`) |
| SQL | — | **Ninguna.** Se verifica con pruebas que `document_guard` acepta los campos nuevos |

## 6. Matriz de pruebas

Pruebas puras en Node y de navegador en Playwright con IndexedDB real, más el stack local (workerd + PG16/17).

| Id | Caso | Esperado |
|---|---|---|
| T-P1 | Cierre de sesión con documento `app` nunca enviado (sincronización apagada) | `PENDING` con el conteo de documentos; nada se borra |
| T-P2 | Igual, cubierto por un ZIP confirmado + aceptación | Cierre permitido; el ZIP contiene la copia con el SHA correcto |
| T-P3 | Documento modificado (`rev` +1) después del ZIP | No cubierto → `PENDING` |
| T-P4 | Solo documentos en el equipo + otro usuario inicia sesión | `OTHER_OWNER` |
| T-P5 | Documentos sin dueño (previos a la primera sesión) | Adopción con aviso y conteo |
| T-P6 | Cierre de sesión | `docFolder` se borra; los archivos de la carpeta quedan |
| T-M1 | Migración v4 → v5 con documentos de los tres modos, PDF grande y retirados | Campos agregados; 0 pérdidas; mismos SHA |
| T-M2 | Migración interrumpida (cierre de pestaña) | Todo o nada (transacción de actualización) |
| T-S1…S9 | `docState` para cada uno de los 9 estados (puro) | Coincide con la tabla de § 2.3 |
| T-S10 | Documento `carpeta` recibido en otro equipo | «Original en la carpeta de otro equipo»; sin «Abrir» |
| T-S11 | Solo miniatura | No cuenta como «en este equipo» |
| T-U1 | Subida `app` imagen y PDF; `hibrido`; `carpeta`; `hibrido` + PDF > 2,5 MiB | Copia y metadatos en orden; `pdf-grande` sin copia |
| T-U2 | Reintento tras red cortada entre PUT y metadatos | HEAD 200 → solo metadatos; sin doble carga |
| T-U3 | Copia local alterada | Rechazo permanente local; nada enviado |
| T-U4 | PDF inválido (422), 413, `forbidden`, contrato | `rechazado`, sin reintento automático |
| T-U5 | 429, 503, red | Transitorio con backoff |
| T-U6 | Documento cuyo padre sigue en la cola | Espera; luego `ok` |
| T-U7 | Conflicto de metadatos (PC y teléfono editan el título) | Conflicto visible; resolución mía o del servidor |
| T-D1 | Bajada de metadatos con copia local igual | Conserva la copia y la miniatura |
| T-D2 | Apertura bajo demanda | Descarga, verifica el SHA y guarda; si el SHA no coincide, no guarda |
| T-D3 | «Disponible sin conexión» con poco espacio | Se detiene al 90 % sin error |
| T-B1 | Backfill: servidor con documentos anteriores al cursor (como D1–D13) | Todos aplicados; `docSince` alcanza `since` y se descarta |
| T-B2 | Backfill interrumpido | Se retoma desde `docSince`; sin duplicados |
| T-B3 | Cambio de asignaciones | Backfill relanzado |
| T-R1 | Revincular desde la carpeta: archivo con SHA conocido | Revinculado |
| T-R2 | Revincular: archivo desconocido | Ofrecido como recuperado; no se adopta solo |
| T-R3 | ZIP de otro usuario o entorno | Aviso; no se mezcla sin confirmación |
| T-A1 | `features` ausente (Worker anterior) | `off` |
| T-A2 | `on` → `off` con documentos en cola | Quedan en cola; el cierre de sesión los protege |
| T-G1 | Gate actual | `DOC_SYNC` apagado y `documents` fuera de `SYNC_STORES` hasta F3 |
| T-G2 | Carga enviada | Sin `copy`, `thumb`, `blob` ni handles; ruta relativa o `null` |
| T-G3 | `document_guard` con `ownerId`, `env` y `folderDevice` | Aceptado (PG16 y PG17) |
| T-X1 | PC + teléfono, mismo usuario, flujo completo solicitud → reserva → entrega con documentos | Ambos ven los mismos documentos con el estado correcto |
| T-X2 | Sin conexión: adjuntar, cerrar la app, reabrir y sincronizar | Sin pérdidas |

Regresión: suites raíz e infraestructura (PG16 y PG17) y Release Gate, sin cambios en otros módulos.

## 7. Riesgos y costos

| Riesgo | Mitigación |
|---|---|
| H1 ocurre **hoy** en cualquier equipo con documentos | F0 primero; mientras tanto, instrucción operativa: exportar y confirmar un ZIP antes de cerrar sesión |
| Documentos ya perdidos por cierres anteriores | Solo recuperables desde ZIP o carpeta (§ 2.8); no hay copia en el servidor |
| Backfill costoso con muchos registros | Una vez por equipo; métrica de páginas. Si supera ~50, SQL aditiva `pull_store` (decisión aparte) |
| CPU en la carga de PDF del primer aislamiento | Riesgo excepcional ya documentado (1.5.6); sin pérdida (reintento) |
| Espacio del teléfono | Bajo demanda, liberación de copias recibidas y control al 90 % |
| Cuota del servidor (8 GB compartidos con fotos) | Copias optimizadas (150–500 KB) y PDF ≤ 2,5 MiB; avisos existentes |
| Confusión de estados | Dos ejes, textos verificables y prueba por estado |
| Orden padre → documento | Espera en la cola; prueba T-U6 |

**Costos:**
- US$0: sin servicios nuevos, sin bucket nuevo y sin SQL nueva.
- Operaciones R2: una A por copia nueva y una B por cada descarga bajo demanda.
- Desarrollo: F0 pequeña (2–3 archivos con pruebas); F1–F3 medianas.
- Publicar el frontend en F0, F1 y F3, cada vez con autorización.

## 8. Mejoras UX/UI documentales

1. **Chips de dos ejes** en cada documento: «Sincronizado / Pendiente / Error / Rechazado / Conflicto» y «En este equipo
   ✓ / En el servidor / Solo en carpeta (este equipo) / En carpeta de otro equipo / No disponible». Sin el chip fijo
   actual.
2. **Detalle del documento:** modalidad, tamaños, SHA (copia y original, con «verificado» o «declarado»), equipo de la
   carpeta, último error en lenguaje claro y acción sugerida.
3. **Acciones contextuales:** Reintentar, Descargar a este equipo, Disponible sin conexión, Revincular desde carpeta,
   Volver a adjuntar, Retirar o restaurar.
4. **Tarjeta «Documentos» en Sincronización:** conteos por estado y espacio usado; enlace a los pendientes y rechazados.
5. **Expediente del productor:** sección Documentos con filtros (tipo, reserva o entrega, estado, solo en este equipo).
6. **Reserva y entrega:** botón «Adjuntar comprobante» directamente en cada reserva o entrega, que preselecciona
   `reservationId` o `deliveryId` y el tipo.
7. **Cierre de sesión honesto:** el diálogo enumera los documentos no confirmados y su destino (servidor, ZIP o
   carpeta).
8. **Adjuntar en el teléfono:** la cámara como primera opción para documentos (foto de página), con aviso de
   legibilidad si la copia supera 500 KB o la imagen es muy pequeña.

## 9. Auditoría de Codex (estado)

> **F0 se implementó sin el texto de `AUDITORIA_VISITAS.md`** (no llegó adjunto). Lo que sigue era el pendiente del
> borrador; la matriz de § 10 lo resuelve para F0 y marca qué falta cruzar.

Antes de cerrar el diseño y modificar código se debe:
- contrastar H1–H12 con la auditoría independiente;
- incorporar sus hallazgos y discrepancias;
- fijar el alcance definitivo de F0.

Puntos donde su opinión es especialmente útil:
- cobertura por respaldo frente a bloqueo estricto en el cierre de sesión;
- descarga bajo demanda frente a descarga en bloque;
- interruptor `features` en el Worker frente a una alternativa sin cambios en el Worker;
- tratamiento de H12 para registros no documentales.

---

# F0 — Protección y recuperación documental (implementada)

## 10. Matriz de hallazgos y correcciones

> **1.6.1 F0-R1:** la validación independiente de Codex rechazó `4444fc3` (V-P1-01…V-P1-04, V-P2-01). La matriz
> vigente de esa validación y de la revisión cruzada, con las correcciones, está en `docs/VISITAS_V161_F0R1.md` § 2.
> Esta tabla queda como registro de F0 (1.6.0). En particular, «Es mío» y la comprobación de respaldo fuera del flujo
> ya no cuentan como evidencia en 1.6.1.

Estado: **Corregido** = implementado con prueba de regresión que afirma el comportamiento correcto · **Diseñado** =
criterio aprobado para una fase posterior · **Pendiente de cruce** = falta el texto de Codex.

Pruebas: `U` = `tests/visitas-f0-proteccion.test.mjs` (Node) · `C` = `tests/visitas-f0-chromium.test.mjs` (Chromium,
IndexedDB real) · `Q` = `tools/qa-visitas-f0.cjs` (app completa, evidencia visual) · `K` = `tests/visitas-consolidacion.test.mjs`.

| Hallazgo original | Evidencia de reproducción (antes de F0) | Archivo responsable | Corrección | Prueba de regresión | Fase | Estado |
|---|---|---|---|---|---|---|
| **H1** Cerrar sesión borraba documentos nunca enviados | `logout()` solo miraba la cola y los borradores; `wipePersonalData` vaciaba `documents` | `sync.js`, `store.js`, `views-more.js` | Tres acciones (`protection.js`): **cerrar sesión** (`endSession`, revoca y nunca borra), **bloqueo de acceso local** (`localLock`) y **retirar datos** (`removeLocalData`, barrera estricta). El diálogo ya no afirma «ya confirmados por el servidor» | C «barrera de retirada…»; U «barrera: no bastan…»; Q «Datos: cerrar sesión y retirar datos…» | F0 | Corregido |
| **H2** `wipePersonalData` solo comprobaba `outbox.count` | Con la cola vacía borraba todo | `store.js:225` | Relee **todos** los almacenes en la **misma transacción** de borrado y aplica `evaluateRemoval`; si algo no es recuperable, aborta (`PENDING`). Sin borrado forzado | C «…resiste otra pestaña que escribe» (escritura entre la comprobación y el borrado → `PENDING`; escritura simultánea → el documento nunca se pierde) | F0 | Corregido |
| **H3** `localDataCount` no contaba documentos (**mezcla de usuarios reproducida**) | Equipo con solo documentos de A: B entraba y los veía | `sync.js:47` | `localDataDetail` cuenta registros, fotos, **documentos (incluidos retirados y en revisión)**, respaldos, cola y formularios; `login` rechaza también por documentos de otra identidad (`ownerKey`/`ownerHint`) | C «aislamiento: equipo con SOLO documentos…» (B → `OTHER_OWNER`, nada borrado) | F0 | Corregido |
| **H4** El cursor remoto salta documentos | `pull()` avanza `since` sin aplicarlos | `sync.js` (pull) | Backfill con cursor propio `docSince` (§ 2.6) | T-B1…B3 (diseño) | F2 | Diseñado |
| **H5** Indicadores optimistas | «En este equipo» fijo; `local` con solo miniatura; `inFolder` = hay ruta | `documents.js:47`, `views-supports.js:72` | `docStatus` solo declara lo verificado: copia por SHA (`copyVerifiedAt`), original comprobado **en este equipo** (`folderVerified.device`), respaldo **comprobado**; 13 etiquetas (§ 12.4). Las aserciones de 1.5.1 que confirmaban el defecto se reemplazaron | K «indicadores solo verificados…», «sin verificación no se afirma…»; Q «Documentos: solo indicadores verificados» | F0 | Corregido |
| **H6** `docFolder` compartido entre usuarios | El siguiente usuario escribía/leía en la carpeta del anterior | `documents.js:115` | Acceso por identidad (`docFolder:<ownerKey>`); la carpeta de 1.5 queda como «anterior», solo ofrecida a su dueño probable y solo usada con confirmación y permiso; la retirada olvida el acceso del dueño y **nunca** borra archivos | C «barrera…» (clave `docFolder:` olvidada; `deviceId` intacto); C «migración v4 → v5» (`docFolder` conservado, no reutilizado) | F0 | Corregido |
| **H7** Documento sin dueño, entorno ni equipo de carpeta | Imposible decidir qué mostrar, enviar o adoptar | `documents.js`, `store.js:69` | Schema 2: `ownerKey`, `ownerHint`, `review`, `env`, `folderDevice`, `folderVerified`, `copyVerifiedAt`. Migración v5 **sin atribución** al dueño actual | U «migración v5 de un documento…»; C «migración v4 → v5…» | F0 | Corregido |
| **H8** `markError` trata todo error como transitorio | Reintento infinito de rechazos permanentes | `sync.js` (markError) | Clasificación transitorio/permanente (§ 2.9) | T-U4, T-U5 | F3 | Diseñado (sin efecto mientras `documents` no sincroniza) |
| **H9** Expediente sin documentos | `views-dossier.js` sin referencias | `views-dossier.js` | Sección Documentos con filtros | — | F1 | Diseñado |
| **H10** Documentos solo en la parte 1; `markExported` sin `docIds` | Respaldo sin base para cubrir documentos | `backup.js:51`, `backup.js` (markExported) | Partición conjunta fotos + documentos; `parts[].docs` (id, rev, SHA de copia o miniatura); **comprobación** (`verifyBackupFiles`) como única evidencia | U «P2-02 · partición…»; C «respaldo ZIP 4…» | F0 | Corregido |
| **H11** Restauración sin dueño/entorno, miniatura nula | Un ZIP de otro usuario se mezclaba | `backup.js:140`, `backup.js:238` | Validación previa con dueño; sin sesión no se restaura un respaldo con dueño; miniatura regenerada; documentos sin dueño confirmado → revisión | U «P1-03 · validación previa…»; C «…otra identidad» | F0 | Corregido |
| **H12** Ampliación de asignaciones no re-baja registros | `seq > since` con RLS | SQL `visitas_api.pull` | Para documentos, backfill al cambiar asignaciones; para todos los almacenes sincronizados (expansión y **revocación**), estudio aparte | — | Posterior | Diseñado (estudio pendiente) |
| **P1-03** (Codex) Restauración ZIP | Sin validación previa: un ZIP rechazado en la primera pasada **volvía a escribir documentos en una segunda ruta de importación**; escritura parcial; copia dañada → ficha sin aviso | `backup.js` (inspectBackup, restoreBackup) | Una sola ruta: `inspectBackup` (manifiesto, versión, rutas seguras, SHA de cada archivo de datos, dueño, SHA/tamaño/tipo de cada archivo) → solo partes aceptadas escriben, **una transacción por parte**; dañados excluidos e informados («solo ficha»); reparación desde un ZIP posterior; conflictos preservados | U «P1-03 · validación previa…», «P1-03/P2-03 · archivo… dañado»; C «respaldo ZIP 4…» (rechazado no escribe nada; dañado → solo ficha; parte buena posterior repara; fallo de escritura no deja la parte a medias) | F0 | Corregido · pendiente de cruce |
| **P2-02** (Codex) Tamaño de partes | El límite contaba solo fotos: los datos repetidos, las cabeceras ZIP y los documentos (todos en la parte 1) quedaban fuera | `backup.js:51` | `partition()` cuenta base repetida (datos + manifiesto), cabecera local + directorio central por entrada y documentos; un archivo mayor que el límite va solo y se marca `oversize` | U «P2-02 · partición…»; C «respaldo ZIP 4…» (todas las partes ≤ límite; documentos en varias partes) | F0 | Corregido · pendiente de cruce |
| **P2-03** (Codex) Extensión y MIME | La copia JPEG de un PNG se descargaba como `.png`; el ZIP no comprobaba que el contenido fuera del tipo declarado | `protection.js:120`, `protection.js:132`, `documents.js:255`, `backup.js` | `downloadName`: conserva el nombre original y usa la extensión real («Reserva_copia.jpg»); `docPath` por MIME; `sniffMime` + extensión estricta en ZIP 4; apertura rechaza una copia cuyo contenido no es del tipo declarado | U «P2-03 · tipo real…»; C «respaldo ZIP 4…» (nombre `_copia.jpg`); Q «Abrir la copia JPEG de un PNG» | F0 | Corregido · pendiente de cruce |
| **Mezcla entre usuarios** (Codex, reproducida) | Ver H3, H6, H11; también restauración sin sesión de un respaldo ajeno | `sync.js`, `documents.js`, `backup.js` | Identidad = usuario + entorno + servidor en todo: conteo, documentos, carpeta, respaldos y restauración; sin atribución automática | C «aislamiento…» (A/B, solo documentos, primera sesión, sesión vencida, otro servidor, otro entorno) | F0 | Corregido · pendiente de cruce |
| **Escenarios de Codex (13)** | No recibidos en texto | — | Cobertura propuesta en § 12.2 (A/B, solo documentos, primera sesión, sesión vencida, cambio de servidor, entornos, importados, dos pestañas, migración, interrupción, ZIP dañado/rechazado/ajeno, PNG→JPEG) | C, U, Q | F0 | **Pendiente de cruce** |
| **Adicional** Copia de un documento retirado | Un documento retirado lógicamente podía tener la única copia y no contaba | `protection.js:78` | La barrera incluye los retirados | U «barrera: documentos retirados…» | F0 | Corregido |
| **Adicional** Formularios sin guardar y sesión vencida | Cerrar sesión exigía red o tokens válidos | `sync.js:101` | `endSession` funciona sin red y con la sesión vencida; los formularios sin guardar bloquean solo la **retirada** | C «aislamiento…» (vencida, sin red); U «…formularios guardados» | F0 | Corregido |
| **Adicional** Base de una versión posterior | Un retorno desde v6 dejaría la app sin abrir | `store.js:125` | Compatibilidad hacia adelante: abre la versión vigente si conserva los almacenes; nunca la rebaja ni la borra | C «migración v4 → v5…» (v6) | F0 | Corregido |

## 11. Diseño definitivo de F0

### 11.1 Tres acciones distintas

| Acción | Cuándo se permite | Qué hace | Qué no hace |
|---|---|---|---|
| **Cerrar sesión** | **Siempre**: con pendientes, sin red, con la sesión vencida | Revoca el token en el servidor si hay conexión y **borra los tokens del equipo**. Si quedan datos, pone `localLock` | No borra registros, fotos, documentos, respaldos ni la carpeta. No obliga a conservar credenciales |
| **Bloqueo de acceso local** | Automático tras cerrar sesión con datos | Solo la pantalla Datos (sin registros, fotos ni documentos a la vista); no se exporta ni se restaura; otro usuario no puede entrar (`OTHER_OWNER`) | No impide revocar una sesión comprometida |
| **Retirar datos del equipo** | Solo si `evaluateRemoval` es `ok` (en la interfaz y **otra vez dentro de la transacción**) | Cierra la sesión y borra lo personal en una transacción; olvida el acceso a la carpeta de ese dueño | No borra archivos del sistema; no tiene variante forzada |

### 11.2 Evidencia que exige la retirada (`protection.evaluateRemoval`)

- **Registros y fotos:** `syncState = sincronizado`, `remoteRev ≥ rev` y, para fotos con original, el SHA confirmado
  igual al local; nada en la cola; sin formularios sin guardar.
- **Documentos** (incluidos retirados y en revisión), con la sincronización documental deshabilitada:
  - un **respaldo comprobado** de la misma identidad que contenga la ficha en su **revisión actual** y la **copia**
    con su SHA (o la **miniatura**, si es la única imagen local);
  - si hay original en carpeta: **comprobado en este equipo** (SHA del original).
- **No cuentan:** cola vacía, miniatura, ruta de carpeta, existencia de la ficha, ZIP generado, `markExported`,
  confirmación manual, estado «sincronizado» sin `remoteRev`.

### 11.3 Identidad y procedencia

- `ownerKey = id | entorno | servidor`. Otro valor en cualquiera de los tres es otra identidad.
- Documento nuevo con sesión: `ownerKey` propio. Sin sesión: `review` (se confirma al entrar, con «Es mío»).
- Migración v5: todos los históricos quedan `review` con `ownerHint` = dueño del equipo al migrar (pista, no
  atribución). Visibles solo para esa identidad; ocultos para cualquier otra; **nunca se envían**
  (`docSyncEligible`).
- Restauración: se conserva el dueño solo si el respaldo y la ficha son de la identidad actual; si no, `review` con la
  pista del respaldo. Un respaldo con dueño no se restaura sin sesión (evita que los registros queden a nombre de quien
  entre después).

### 11.4 Carpeta local

- Acceso por identidad (`docFolder:<ownerKey>` o `docFolder:local`). Nunca se usa el de otra identidad.
- Abrir un original: permiso, existencia (`MISSING` → «Original no encontrado») y **SHA del original**; si no coincide,
  no se abre (`MISMATCH`). Se registra `folderVerified` sin cambiar la revisión.
- «Revincular desde la carpeta»: recorre `Visitas_CASUR_documentos/`, comprueba por SHA y registra la comprobación; los
  archivos sin documento solo se informan (no se adoptan ni se crean).
- La carpeta de 1.5 (`docFolder`) se conserva intacta y solo se ofrece, como «carpeta anterior», a su dueño probable.

### 11.5 Respaldo ZIP 4

- Manifiesto: `owner {key, id, name, environment, endpoint}`, `data {archivo: {sha256, size}}`, `photos[]` y
  `documents[] {id, rev, kind: copia|miniatura, path, sha256, size, type}`. Sin handles, credenciales ni rutas
  absolutas (`docMeta` anula `folderPath` no relativo).
- Partición conjunta con control de tamaño y sobrecarga; documentos en cualquier parte.
- `markExported` registra lo **generado**; `verifyBackupFiles` registra lo **comprobado** (`backups.verified`), acumulable
  entre sesiones de lectura; también marca las fotos verificadas como «Respaldo confirmado».
- Restauración: `inspectBackup` → partes aceptadas, una transacción por parte; informe con rechazados, dañados, solo
  ficha, reparados, conflictos y elementos incompletos. Compatibilidad con esquemas 1–3 (documentos a revisión).

### 11.6 Base local v5

Aditiva (índice `ownerKey` y campos de procedencia); dentro de la transacción de actualización (todo o nada); no
reinicializa nada; conserva visitas, hallazgos, seguimientos, solicitudes con reservas y entregas, fotos, documentos y
copias, cola, revisiones y ajustes legítimos. Abre bases de una versión posterior sin rebajarlas.

## 12. Resultados de pruebas

### 12.1 Suites

| Suite | Resultado |
|---|---|
| Raíz `node --test tests/*.test.mjs` (incluye F0 Node y Chromium) | **242/242** (223 previas + 13 F0 Node + 6 F0 Chromium) |
| `tests/visitas-f0-proteccion.test.mjs` (Node, reglas puras y ZIP construido) | 13/13 |
| `tests/visitas-f0-chromium.test.mjs` (Chromium, IndexedDB real, servidor simulado) | 6/6 localmente · **omitida en CI** (el Release Gate no instala Playwright; lo dice al omitir) |
| `tools/qa-visitas-f0.cjs` (app completa, PC 1100 px y móvil 390 px) | **11/11**, 0 errores JS (§ 12.3) |
| Release Gate local (`tools/release-gate-local.sh origin/main`) | **OK** (§ 12.5) |
| Infra (Worker/SQL) | Sin cambios en `infra/` (183/183 PG16 y PG17 en 1.5.6) |

### 12.2 Escenarios cubiertos (C = Chromium real)

1. Migración v4 → v5 con documentos de los tres modos, solicitudes con reservas y entregas, fotos, cola y ajustes (C).
2. Migración interrumpida: la base queda en v4 intacta; la siguiente apertura migra (C).
3. Migración desde 1.0 (v1) a v5 en un paso (C). Base v6 (versión posterior) abierta sin rebajarla (C).
4. Usuarios A/B; equipo con **solo documentos**; primera sesión; sesión vencida sin red; otro servidor; otro entorno;
   bloqueo de acceso (C).
5. Documentos creados sin sesión e importados de respaldos: en revisión, no enviables, confirmación expresa (C, U).
6. Dos pestañas: escritura entre comprobación y borrado → `PENDING`; escritura simultánea → el documento no se pierde (C).
7. Barrera: ZIP solo generado no protege; ZIP comprobado sí; revisión o copia cambiadas vuelven a bloquear (U, C).
8. ZIP: partes ≤ límite con fotos y documentos; parte con datos alterados rechazada **sin escribir**; copia dañada →
   «solo ficha»; parte válida posterior repara; fallo de almacenamiento no deja la parte a medias; respaldo de otra
   identidad rechazado; respaldo 1.5 (esquema 3) aceptado (C, U).
9. PNG → copia JPEG: apertura verificada y descarga «…_copia.jpg» (C, Q).
10. Persistencia sin conexión: datos y bloqueo sobreviven a la recarga (C).
11. Actualización PWA: sin cambios en el protocolo; las pruebas raíz de SW/actualización siguen en verde y la
    migración corre en la primera apertura de la versión nueva (C 1–3).

### 12.3 Evidencia visual

`docs/evidencias-visitas-v16-f0/` (PC y móvil): indicadores verificados en la tarjeta de documentos, apertura de la
copia JPEG de un PNG, pantalla Datos con la barrera y su motivo, respaldo generado vs comprobado, acceso local
bloqueado y rechazo de otro usuario. Resultado de `tools/qa-visitas-f0.cjs` en `resultado.json`.

La QA visual encontró y se corrigieron, antes del commit:
- **Datos dejaba de abrir** («Cannot read properties of undefined (reading 'level')») si el servidor respondía la
  cuota sin `bytes`/`ops`. Defecto previo a F0 en `views-more.js`; ahora la nota de cuota se omite si falta el dato.
- Con el **acceso local bloqueado**, la barra inferior y el menú «Más» seguían visibles en móvil (la ruta ya redirigía
  a Datos). Ahora se ocultan; en escritorio la barra lateral solo muestra Datos.
- La fila de un respaldo se truncaba en móvil por la etiqueta de estado; la etiqueta pasa a su propia línea.

Tras comprobar el ZIP en la QA siguen bloqueados 2 documentos, y es lo correcto: el original en carpeta no está
comprobado en este equipo y el documento histórico sembrado con un SHA que no coincide se detecta como copia dañada
(«1 archivo dañado o de tipo distinto: no cuentan como respaldados»).

### 12.4 Etiquetas por documento

Solo ficha · Solo miniatura · Copia local verificada · Copia local sin verificar · Copia local dañada · Original
comprobado en carpeta · Original no encontrado · Original en carpeta sin comprobar · Archivo de carpeta distinto del
original · Elegible para respaldo · Respaldo generado · Respaldo comprobado · Procedencia por confirmar ·
Sincronización documental deshabilitada.

### 12.5 Release Gate

`bash tools/release-gate-local.sh origin/main` → **Release Gate local: OK** (versión PWA coordinada 1.7.0; Visitas
1.6.0 con instantánea de publicación MINOR; manifiesto de ejecución regenerado, 231 recursos de código).

## 13. Estrategia segura de retorno

> Vigente para 1.6.1: ver `docs/VISITAS_V161_F0R1.md` § 6 (retorno compatible con v5, probado contra `4444fc3`).

- **No volver al frontend 1.5.1.** Abre la base con `indexedDB.open(nombre, 4)`: con la base en v5 falla
  (`VersionError`) y la app no abre; además su «cerrar sesión» borraría documentos (H1).
- **Retorno compatible:** cualquier corrección se publica como **Visitas 1.6.x** con `store.js` (v5),
  `protection.js`, `sync.js` y `backup.js` de F0. Si un cambio de interfaz de F0 molestara, se revierten solo
  `views-supports.js`/`views-more.js` a una versión que use las funciones nuevas (nunca `logout` antiguo).
- **Compatibilidad hacia adelante incorporada en 1.6.0:** si en el futuro una 1.7 sube la base a v6, volver a 1.6.x
  abre la v6 sin rebajarla (prueba C).
- **Respaldo previo a publicar:** exportar y **comprobar** un ZIP en los equipos de QA antes de actualizar.
- La migración es aditiva: ningún retorno requiere borrar ni reinicializar la base.

## 14. Riesgos pendientes

> Actualizados para 1.6.1 en `docs/VISITAS_V161_F0R1.md` § 7. «Comprobar un respaldo marca fotos como confirmadas» ya no
> ocurre (V-P2-01).

| Riesgo | Estado |
|---|---|
| Equipos que aún tengan 1.5.x pueden perder documentos al cerrar sesión hasta que se publique F0 | **Vigente**: instrucción operativa — no cerrar sesión con documentos; exportar ZIP. F0 lista para preview QA |
| Documentos ya perdidos por cierres anteriores | Solo recuperables desde ZIP o carpeta («Revincular» los comprueba; los sin ficha se informan; recuperación manual en F3) |
| `AUDITORIA_VISITAS.md` no recibido | Cruce pendiente de § 10 |
| Suite Chromium omitida en CI | Ejecutarla localmente (§ 15); propuesta: instalar Playwright en el Release Gate (decisión aparte) |
| Comprobar un respaldo marca fotos como confirmadas: genera un cambio a sincronizar | La retirada espera a esa sincronización (comportamiento correcto, documentado) |
| Bloqueo de acceso: un técnico que cierra sesión sin red no puede trabajar hasta volver a entrar con red | Explícito en el diálogo; la sesión vencida no bloquea por sí sola |
| HEIC: el navegador puede no generar copia/miniatura | Sin cambios respecto de 1.5 (se rechaza la imagen ilegible) |
| H8, H9, H12, F1–F4 | Diseñados, sin implementar |

## 15. Instrucciones de auditoría para Codex (local)

SHA del código F0: **`56b141133b3c9c9d8a92b099936d1300d57e415b`** (la documentación va en el commit siguiente de la misma rama).

```bash
git fetch origin claude/maestro-central-visitas && git checkout 56b141133b3c9c9d8a92b099936d1300d57e415b
node --test tests/visitas-f0-proteccion.test.mjs
node --test tests/visitas-f0-chromium.test.mjs      # requiere playwright + chromium locales
node --test tests/*.test.mjs
bash tools/release-gate-local.sh origin/main
python3 -m http.server 8765 --bind 127.0.0.1 &      # desde la raíz del repositorio
node tools/qa-visitas-f0.cjs http://127.0.0.1:8765/ /tmp/f0-qa
```

Puntos a auditar:
1. `store.wipePersonalData`: la evaluación ocurre dentro de la transacción `readwrite` que borra (no antes).
2. `protection.evaluateRemoval`: ninguna vía acepta cola vacía, miniatura, ruta, ficha, ZIP generado o confirmación
   manual como evidencia.
3. `sync.endSession` nunca borra datos y funciona sin red; `login` rechaza cualquier identidad distinta con datos.
4. `backup.inspectBackup`/`restoreBackup`: una parte rechazada no escribe nada; escritura por parte en una transacción.
5. Que ningún camino atribuya un documento histórico al dueño actual sin «Es mío».
6. Reproducir sus 13 escenarios contra este SHA y señalar cualquier diferencia con § 10.
