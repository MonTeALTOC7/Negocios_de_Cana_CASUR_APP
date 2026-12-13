# Visitas 1.6 · Integración documental bidireccional — diseño (BORRADOR)

Fecha: 13-Dic-2026 · Rama `claude/maestro-central-visitas` (PR #79) · Base: Visitas 1.5.6 (`a5e3d0f`).

> **Estado: borrador para revisión.** No se cierra hasta conciliarlo con la auditoría independiente de Codex.
> **No modifica código oficial.** `DOC_SYNC.enabled = false`, `documents` fuera de `SYNC_STORES` y
> `ACCEPT_DOCUMENTS` sin activar. Tampoco cambia infraestructura, SQL aplicada ni otros módulos.
>
> Las referencias `archivo:línea` corresponden a `a5e3d0f`.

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
| **0. Protección** (puede publicarse con la sincronización apagada) | H1, H2, H3, H5, H6, H10, H11 y la migración v5. No envía ni recibe documentos | Ninguno: son correcciones | Volver al frontend 1.5.1. La migración v5 solo agrega campos, que 1.5.1 ignora |
| **1. Solo bajada** | Metadatos y backfill; copias bajo demanda. No se envían documentos | `DOC_SYNC.mode = 'pull'` (cliente) **y** `features.documents ≥ 'pull'` del servidor | Servidor: `features.documents = 'off'`. El cliente conserva lo recibido y deja de pedir |
| **2. Subida controlada** | Envío de documentos de usuarios piloto (lista en el Worker) | `features.documents = 'on'` + `ACCEPT_DOCUMENTS=1` (PDF) | `features.documents = 'pull'` o `'off'`: los documentos locales **siguen en la cola** (no se borran ni se pierden; el cierre de sesión los protege) |
| **3. General** | Todos los técnicos | Igual, sin lista | Igual |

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

## 9. Pendiente de la auditoría de Codex

Antes de cerrar el diseño y modificar código se debe:
- contrastar H1–H12 con la auditoría independiente;
- incorporar sus hallazgos y discrepancias;
- fijar el alcance definitivo de F0.

Puntos donde su opinión es especialmente útil:
- cobertura por respaldo frente a bloqueo estricto en el cierre de sesión;
- descarga bajo demanda frente a descarga en bloque;
- interruptor `features` en el Worker frente a una alternativa sin cambios en el Worker;
- tratamiento de H12 para registros no documentales.
