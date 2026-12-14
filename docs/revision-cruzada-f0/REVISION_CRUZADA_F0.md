# Visitas 1.6 · F0: revisión cruzada del candidato `4444fc3`

Estado: **documento HISTÓRICO** (diagnóstico de `4444fc3`). Las correcciones se implementaron en **Visitas 1.6.1
F0-R1** (código `16241bf`); la matriz vigente, con la numeración de la validación de Codex (V-P1-01…V-P2-01), está en
`docs/VISITAS_V161_F0R1.md` § 2.

- Las reproducciones de esta carpeta afirman el **defecto** de `4444fc3`: no son pruebas de aceptación. Las pruebas de
  aceptación (comportamiento corregido) son `tests/visitas-f0r1-chromium.test.mjs` y
  `tests/visitas-f0-proteccion.test.mjs`.
- Sobre `4444fc3` (worktree aparte): **11/11 reproducidas**. Sobre `16241bf`: 9 ya no se reproducen; **2a** sigue
  «pasando» porque llama a `evaluateRemoval` en vista previa (la foto se informa como `completable` y la retirada final
  la bloquea) y **P4b** porque en un equipo vacío dos entradas pueden terminar en serie (nunca hay dos dueños: la
  pestaña desplazada recibe `STALE_TAB`).

**Correspondencia con la validación de Codex sobre `4444fc3`**

| Punto (este documento) | Reproducción | Codex (validación) | Estado en 1.6.1 F0-R1 |
|---|---|---|---|
| 1 · cobertura sin integridad | 1a, 1b, 1c | V-P1-01 | Corregido |
| 2 · fotos sin SHA remoto, registros sin revisión | 2a, 2b | V-P1-02 | Corregido |
| 3 · mezcla de lecturas ZIP | P3 | V-P1-04 | Corregido |
| 4 · carreras de sesión | P4, P4b | V-P1-03 | Corregido |
| 5 · comprobar el ZIP toca fotos | P5 | V-P2-01 | Corregido |
| 6 · autorización y vigencia | inspección | — | Corregido |
| 7 · documentos sin dueño | P7 | — | Corregido (cuarentena) |

Los códigos P1-01…P3-01 de las secciones siguientes son los de la auditoría **anterior** (`AUDITORIA_VISITAS.md`,
1.5.6), no los de la validación de `4444fc3`.

**Referencias**

| Elemento | Valor |
|---|---|
| Informe de Codex | `AUDITORIA_VISITAS.md` (12-Dic-2026), sobre `a5e3d0f` (1.5.6 / app 1.5.1) |
| Candidato | `4444fc3998b83e971dda06bc09a7d1f8fedd35b5` (código F0 en `56b1411`) |
| Release Gate | Run 49050991771, exitoso |

**Reproducciones locales**

Cada aserción afirma el **defecto**: «ok» significa «reproducido» y **no es una aprobación**.

```bash
node --test docs/revision-cruzada-f0/repro-puras.test.mjs      # 6 (Node)
node --test docs/revision-cruzada-f0/repro-chromium.test.mjs   # 5 (Chromium + IndexedDB real, servidor simulado)
```

Para ejecutarlas sobre `4444fc3`, ver `docs/VISITAS_V161_F0R1.md` § 8. Su versión invertida está en las suites de
aceptación citadas arriba.

---

## 1. Corrección de numeración

La matriz § 10 del diseño (en `4444fc3`) usó tres códigos que **no corresponden** al informe original.

| Tal como figura en § 10 | Contenido de esa fila | Código correcto en el informe |
|---|---|---|
| «P1-03 (Codex) Restauración ZIP» | Mezcla dos hallazgos: la importación por la segunda ruta y la reparación bloqueada | **P1-03** = ZIP incompleto marca la ficha como restaurada y bloquea la reparación. **P2-02** = un ZIP inválido puede importar documentos |
| «P2-02 (Codex) Tamaño de partes» | Límite de partes | **P2-03** |
| «P2-03 (Codex) Extensión y MIME» | PNG → JPEG con nombre `.png` | **P2-04** |
| «Escenarios de Codex (13)» | — | Ver § 2.2: 9 tienen nombre en el informe y 4 no |

Además, el informe tiene hallazgos que § 10 no recogía con su código: **P1-01, P1-02, P1-04, P2-01, P2-05 y P3-01**.
La matriz cruzada de § 2 sustituye a la de § 10 cuando se consolide.

## 2. Matriz cruzada: informe de Codex × H1–H12 × F0

Estados:

- **Corregido en F0**: hay una prueba de regresión que afirma el comportamiento correcto.
- **Parcial**: está corregido, pero hay un resto reproducido o pendiente.
- **Abierto**: no está resuelto en F0.
- **Fase posterior**: diseñado para F2/F3, fuera de F0.

Fuentes de las pruebas:

- **U**: `tests/visitas-f0-proteccion.test.mjs`
- **C**: `tests/visitas-f0-chromium.test.mjs`
- **Q**: `tools/qa-visitas-f0.cjs`
- **K**: `tests/visitas-consolidacion.test.mjs`
- **R**: las reproducciones de esta carpeta

### 2.1 Hallazgos

| Codex | H | Evidencia de Codex | Archivo responsable | Corrección en `4444fc3` | Prueba | Fase | Estado |
|---|---|---|---|---|---|---|---|
| **P1-01** Cierre de sesión elimina documentos sin garantía | H1, H2 | `logout_borra_documento_sin_cola` | `sync.js`, `store.js`, `views-more.js` | `endSession` nunca borra. `removeLocalData` usa una barrera evaluada dentro de la transacción de borrado. No existe borrado forzado | C «barrera…», U, Q «Datos…» | F0 | **Parcial**: la evidencia que la barrera acepta tiene huecos (puntos 1, 2, 3 y 6 de § 3) |
| **P1-02** Cambio de usuario no detecta documentos únicos | H3, H6 | `cambio_usuario_documento_solo` | `sync.js` (`localDataCount`, `login`) | Cuenta documentos, respaldos, cola y borradores. Identidad = id + entorno + servidor. `OTHER_OWNER` | C «aislamiento…» | F0 | **Parcial**: la reclamación del equipo no es atómica (R «P4b», punto 4), y los documentos sin dueño probable son visibles para cualquiera (R «P7», punto 7) |
| **P1-03** ZIP incompleto marca la ficha como restaurada y bloquea la reparación | H11 | `zip_faltante_bloquea_reparacion` | `backup.js` (`restoreBackup`) | Informe `fichaOnly`, `damaged` e `incompleteItems`. Repara una copia que falta si la revisión y el SHA coinciden. No pisa una copia distinta (conflicto) | U «P1-03…», C «respaldo ZIP 4…» | F0 | Corregido |
| **P1-04** El cursor avanza por documentos que el cliente ignora | H4 | `cursor_ignora_documento_remoto` | `sync.js` (`pull`, línea 311) | Sin cambios en F0: diseñado como `docSince` para F2 | — | F2 | **Abierto**. Se propone una medida mínima para F0 (§ 4, punto 8) |
| **P2-01** Disponibilidad y respaldo como hechos sin verificación | H5 | `indicadores_miniatura_y_carpeta`, `chip_zip_sin_respaldo_creado` | `documents.js`, `views-supports.js` | `docStatus` y 13 etiquetas que solo declaran lo verificado (copia por SHA, carpeta comprobada en este equipo, ZIP comprobado). Sin verde no verificado | K, Q «Documentos…» | F0 | Corregido (con el matiz del punto 5: «Respaldada» en fotos) |
| **P2-02** Un ZIP inválido puede importar documentos | H11 | `zip_invalido_aun_importa_documentos` | `backup.js` | Una sola ruta: `inspectBackup` valida antes de cualquier escritura. Una parte rechazada no escribe nada. Una transacción por parte | U «P1-03 · validación previa…», C | F0 | Corregido |
| **P2-03** Copias documentales fuera del límite de partes | H10 | `zip_documentos_supera_limite_parte` | `backup.js` (`partition`), `zip.js` | Partición conjunta de fotos y documentos, con datos repetidos y cabeceras ZIP. Un elemento mayor que el límite va solo y se marca `oversize` | U «P2-02 · partición…» (numeración a corregir), C | F0 | **Parcial**: `createStoredZip` sigue materializando cada entrada para el CRC (memoria). No se probó en Android con poca memoria |
| **P2-04** Copia JPEG con el nombre del PNG | — | `imagen_png_guardada_como_jpeg` | `documents.js`, `views-supports.js` | `downloadName` («…_copia.jpg») conserva el nombre original. `sniffMime` y extensión estricta | U «P2-03 · tipo real…» (numeración a corregir), Q | F0 | Corregido. Falta probar HEIC/HEIF en un Samsung físico |
| **P2-05** La carpeta no es un respaldo portable y sobrevive al cambio de sesión | H6, H7 | Derivado del código | `documents.js` | `docFolder:<identidad>`. La carpeta 1.5 se ofrece, no se adopta. Al abrir: permiso, existencia y SHA (`DENIED`/`MISSING`/`MISMATCH`). La retirada olvida el acceso y no borra archivos | C «barrera…», C «migración…» | F0 | Corregido en código. Sin prueba con selector físico, permiso revocado ni unidad desconectada |
| **P3-01** Cobertura y lenguaje operativo | H5 | Derivado del código | `views-more.js` | Tarjeta «Documentos en este equipo» por estado. Ayuda «Cerrar sesión ≠ Retirar datos». Motivo de la barrera | Q | F0 | Corregido. Pendiente: conteo por modalidad (app/carpeta/híbrido) |
| Arquitectura 2–6 (outbox documental, recepción, descarga, idempotencia) | H4, H8, H9, H12 | — | — | Fuera de F0 por instrucción | — | F1–F3 | Fase posterior |
| — | **H12** Las asignaciones ampliadas no vuelven a bajar registros | — | SQL `pull` | Estudio aparte | — | Posterior | Abierto (estudio) |

### 2.2 Escenarios del informe (13)

El informe nombra 9 escenarios de su arnés; los otros 4 no tienen nombre en el texto.

| Escenario de Codex | Cobertura en F0 | Resultado esperado sobre `4444fc3` |
|---|---|---|
| `logout_borra_documento_sin_cola` | C «barrera…» | El documento se conserva y `endSession` no borra |
| `cambio_usuario_documento_solo` | C «aislamiento…» | B recibe `OTHER_OWNER` (salvo documentos sin dueño probable: punto 7) |
| `zip_faltante_bloquea_reparacion` | C «respaldo ZIP 4…» | Se informa «solo ficha» y la reparación posterior funciona |
| `cursor_ignora_documento_remoto` | — | **Sigue reproduciendo** (P1-04 abierto) |
| `indicadores_miniatura_y_carpeta` | K, Q | No se declara «local» ni «en carpeta» sin verificar |
| `chip_zip_sin_respaldo_creado` | K, Q | No aparece «En respaldo ZIP» sin un ZIP comprobado |
| `zip_invalido_aun_importa_documentos` | U, C | Rechazado sin escritura |
| `zip_documentos_supera_limite_parte` | U, C | Partes ≤ límite (salvo un elemento `oversize`, informado) |
| `imagen_png_guardada_como_jpeg` | C, Q | `…_copia.jpg` |
| 4 escenarios sin nombre | Probablemente la migración v3→v4, la recarga sin conexión de un Blob, el Service Worker y la mezcla con PostgreSQL (§ «Alcance y método») | Hay que identificarlos en `pruebas/resultados-chromium.ndjson` |

## 3. Puntos señalados por ChatGPT: diagnóstico

| # | Punto | ¿Reproducido? | Gravedad | Efecto real |
|---|---|---|---|---|
| 1 | `coversDoc` no compara los metadatos | Sí (R 1a, 1b) | Media | Una ficha distinta con la misma revisión «cubre» el documento local |
| 2 | Fotos sin SHA remoto y registros sin revisión | Sí (R 2a, 2b) | Media | La barrera acepta como confirmado lo que no tiene prueba |
| 3 | `verifyBackupFiles` acumula lecturas sin identidad | Sí (R P3) | Media | Un ZIP con el mismo `backupId` y otro manifiesto completa un respaldo parcial |
| 4 | Carreras en sesión | Sí (R P4, P4b) | **Alta** | Tokens resucitados tras cerrar sesión; dos identidades reclaman el mismo equipo |
| 5 | Comprobar el ZIP toca las fotos | Sí (R P5) | Media | Entradas de cola, la retirada se bloquea y se envía estado local al servidor |
| 6 | Autorización y vigencia de la retirada | Por inspección | Media | Cualquiera puede retirar en un equipo bloqueado; la evidencia no caduca |
| 7 | Documentos sin dueño confirmado | Sí (R P7) | **Alta** | Otra identidad los ve y se los atribuye |

### Punto 1 · `coversDoc` no compara íntegramente los metadatos

- **Código.** `protection.js:59-64` compara solo `id`, `rev`, el SHA de la copia y la **existencia** de `thumbSha256`.
  `backup.js:208` construye `verified.docs` sin ningún dato de la ficha.
- **Reproducido** (R 1a, 1b):
  - Una ficha con otro título, otro registro asociado y otro `originalSha256` se considera cubierta si coinciden la revisión y la copia.
  - Una miniatura distinta también se considera cubierta.
- **Cómo ocurre en la práctica:**
  - **Divergencia en dos equipos.** Se restaura un ZIP en el equipo Y y se edita el documento allí (rev 3). El equipo X edita el mismo documento de otra forma (también rev 3). Un ZIP de Y comprobado en X «cubre» el documento de X, y la retirada en X perdería sus metadatos.
  - **ZIP manipulado.** Basta conservar la copia y cambiar la ficha.
- **Resto descartado.** El caso «retirado después del respaldo sin subir `rev`» (R 1c) **no es alcanzable** por la API: `removeDocument` y `restoreDocument` suben `rev`, y `note()` solo toca campos locales de verificación. Se mantiene como prueba de contrato.

### Punto 2 · `evaluateRemoval`: fotos sin SHA remoto confirmado y registros sin revisión explícita

- **Código.** `protection.js:86-88`:
  - `(s.remoteRev ?? 0) < (r.rev ?? 0)` acepta que **ambos** falten (0 < 0 es falso).
  - La comprobación del original solo se hace **si** `s.blob` existe: `r.blob && s.blob && s.blob !== r.sha256`.
- **Reproducido** (R 2a, 2b):
  - Una foto con original local y `syncState` sin `blob` permite retirar.
  - Un registro sin `rev`, con `syncState` sin `remoteRev`, permite retirar.
- **Cómo ocurre en la práctica.** `pull()` (`sync.js:318`) y la resolución de conflictos (`sync.js:352`) escriben `syncState` **sin** `blob` en fotos cuyo original se conserva localmente.
  - El servidor, desde la 1.5.3, exige la posesión antes de aceptar la foto, así que el riesgo real es bajo.
  - Aun así, la regla de F0 («confirmación verificable») no se cumple: hoy la prueba es una inferencia, no una confirmación registrada.
  - El caso «registro sin revisión» no se produce con el modelo actual (siempre `rev: 1` o más), pero puede venir de datos antiguos o de una respuesta del servidor sin `remoteRev`.

### Punto 3 · `verifyBackupFiles` acumula lecturas sin probar identidad de manifiesto, contenido y propietario

- **Código.** `backup.js:196-226`:
  - Agrupa solo por `backupId`.
  - Toma `parts` y `owner` del manifiesto de **cada** lectura.
  - Combina las lecturas con `{...anterior, ...nueva}` campo a campo. Una entrada nueva sin `copySha256` hereda el SHA de copia de otra lectura y de otra revisión.
  - `coverageIndex` acepta `verified.ownerKey === null`, es decir, un ZIP sin dueño (esquema ≤ 3), como evidencia para la identidad actual.
- **Reproducido** (R P3):
  - Se genera un respaldo de 2 o más partes y se comprueba solo la parte 1.
  - Luego se comprueba un ZIP **fabricado** con el mismo `backupId`, otro `createdAt`, `parts: 1` y sin archivos.
  - Resultado: no se rechaza y el respaldo pasa a «comprobado completo» (`missingParts: []`).

### Punto 4 · Carreras entre `endSession`, `refreshSession`, `login` y escrituras concurrentes

- **4a. Tokens resucitados** (R P4, **reproducido**):
  - `endSession` espera como mucho 5 s al ciclo en curso y luego anula los tokens.
  - Si el ciclo recibe un 401 después, `refreshSession` (`sync.js:144-158`) renueva con el `refreshToken` que tenía en memoria. `patchConfig` **fusiona** los tokens nuevos en una configuración con `sessionEnded: true`.
  - Después `call()` **reenvía** el cambio con el token resucitado.
  - Consecuencias: la revocación local queda anulada, quedan tokens válidos guardados en el equipo y se envían datos con la sesión ya cerrada.
  - Lo mismo ocurre con una segunda pestaña que sincroniza: `endSession` solo espera al ciclo de **su** pestaña.
  - Si entre medias entra otro usuario (o el mismo con una sesión nueva), `patchConfig` mezclaría los tokens del ciclo viejo con la sesión nueva. La comprobación `s.user.id !== cfg.user.id` compara con la configuración **vieja**.
- **4b. Reclamación del equipo no atómica** (R P4b, **reproducido**):
  - `login` comprueba `localDataCount()` y `foreignDocuments()` y después escribe `deviceOwner`, en pasos separados.
  - Dos pestañas que entran a la vez como A y B en un equipo vacío pasan las dos. Gana la última escritura (`deviceOwner = B`).
  - Lo que A cree en su pestaña antes de enterarse queda a nombre de B. Las visitas, hallazgos y seguimientos **no llevan `ownerKey`**: su dueño es el del equipo.
- **4c. Escrituras de `pull` tras cerrar sesión.** Un ciclo en curso sigue escribiendo registros bajados. Son del mismo dueño, así que no hay mezcla, pero contradice «sesión cerrada: no se envía ni se recibe nada».

### Punto 5 · Comprobar un ZIP modifica fotografías y genera entradas de cola

- **Código.**
  - `verifyBackupFiles` (`backup.js:222-224`), `markExported` (`backup.js:109`) y `confirmBackup` (`:117`) reescriben `photos` (`backupState`, `exports`, `confirmedAt`) con `putMany`, sin `fromSync`.
  - Como `photos` está en `SYNC_STORES`, cada foto entra en la cola con la misma `rev`.
- **Reproducido** (R P5): antes, cola vacía y retirada posible. Después de generar y comprobar, `photos:p1` está en la cola y la retirada queda **bloqueada** («cola:photos»).
- **Efectos derivados** (por inspección; es comportamiento previo a F0, desde la 1.x, en `markExported`):
  - `meta()` (`sync.js:210`) solo quita `blob` y `thumb`, así que `backupState`, `exports` y `confirmedAt` **se envían al servidor**.
  - `pull()` los aplica en los demás equipos: una foto aparece «Respaldada» en el teléfono Y por un ZIP que solo existe en el equipo X. Eso es P2-01 aplicado a fotos.
  - Hay reenvíos inútiles y riesgo de conflicto si otro equipo editó la foto.

### Punto 6 · Autorización explícita de la retirada y su vigencia

Por inspección:

- **Quién puede retirar.** En un equipo con **acceso local bloqueado** (`viewLocked`, `views-more.js:505`) el botón «Retirar datos del equipo» está disponible para **cualquiera** que tenga el equipo. No se pide la identidad del dueño.
  - La barrera impide perder datos **si** la evidencia es válida.
  - Pero la decisión de retirar es del dueño, y la evidencia puede haber dejado de existir (siguiente punto).
- **Vigencia de la evidencia.** `backups.verified.at` no caduca. Un ZIP comprobado hace meses sigue valiendo aunque se haya borrado de OneDrive o del equipo donde se guardó.
- **Vigencia de la decisión.**
  - La confirmación (`confirmBox`) es genérica: no muestra qué se borrará ni qué respaldos sirven de evidencia.
  - La decisión no queda ligada a lo que se evaluó: entre el diálogo y el borrado la evaluación se repite (bien), pero no se comprueba que coincida con lo que el usuario aceptó.

### Punto 7 · Aislamiento de documentos sin propietario confirmado

- **Código.** `docVisibility` (`protection.js:37`) devuelve `'revision'` para **cualquier** identidad cuando `ownerKey` y `ownerHint` son nulos.
  - `foreignDocuments` no los cuenta como ajenos.
  - `confirmOwnership` acepta que cualquier identidad que los vea se los atribuya.
- **Reproducido** (R P7): un documento creado sin sesión, seguido del login de B. B lo ve y «Es mío» lo atribuye a B.
- **Otras vías hacia `ownerHint: null`:**
  - restaurar un ZIP sin dueño (esquema ≤ 3) con sesión activa (`hint` = dueño del manifiesto, que es nulo);
  - migrar a v5 un equipo sin `deviceOwner` (`hint` nulo).
- **Matiz.** Los documentos con `ownerHint` = A ya están aislados: son invisibles para B y bloquean su login.

## 4. Soluciones propuestas (para consolidar tras la auditoría de Codex)

Criterios comunes:

- Sin borrar nada.
- Sin activar la sincronización documental.
- Sin tocar el servidor, SQL ni Cloudflare.
- Sin cambiar `SYNC_STORES`.
- Cada solución con una prueba de regresión que **afirme el comportamiento correcto**: las reproducciones de esta carpeta, invertidas.

1. **Cobertura con metadatos íntegros.**
   - `verifyBackupFiles` guarda por documento la **ficha canónica**: JSON con claves ordenadas, sin `copy`, `thumb`, `copyVerifiedAt`, `copyCorrupt`, `folderVerified` ni `relinkCandidate`. Guarda también `thumbSha256` además de `copySha256`.
   - `coversDoc` exige ficha canónica idéntica (incluidos `title`, `recordId`, `originalSha256` y `removedAt`), la misma revisión, el mismo SHA de copia y, sin copia, el **mismo** SHA de miniatura.
   - El SHA de la miniatura local se guarda al crearla. A las miniaturas antiguas se les calcula fuera de la transacción de borrado («Comprobar copias»). Sin él, no cuentan como cubiertas.
   - Es una comparación síncrona, así que puede seguir corriendo dentro de la transacción de borrado.
2. **Confirmación explícita en la barrera.**
   - Para registros se exige `Number.isInteger(r.rev)`, `Number.isInteger(s.remoteRev)` y `remoteRev ≥ rev`. Si falta, el motivo es «sin revisión confirmada» y se ofrece «Reenviar».
   - Para fotos con original local se exige `s.blob === r.sha256`, **o** un ZIP comprobado que incluya esa foto con ese SHA (nueva vía, coherente con los documentos).
   - `pull` y la resolución de conflictos registran `blob` solo después de un `HEAD /v1/blobs/<sha>` autorizado con respuesta 200, el mismo que ya se usa para deduplicar. Si no, la foto queda «original sin confirmar».
3. **Comprobación de respaldos con identidad fija.**
   - La primera lectura fija la identidad del respaldo: `backupId`, `createdAt`, `parts`, `schemaVersion`, `owner.key` y un **sello de inventario**.
   - El sello es el SHA-256 del inventario completo de todas las partes. Se añade al manifiesto como campo nuevo y opcional del esquema 4, idéntico en todas las partes.
   - Una lectura con otra identidad o sello se **rechaza** («manifiesto distinto del ya comprobado»).
   - Si el respaldo se generó en este equipo, cada elemento comprobado debe figurar en `parts[].docs` o fotos con el mismo SHA.
   - Las entradas se reemplazan enteras por `id+rev+ficha`; nunca se mezclan campos.
   - Sin sello (ZIP 4 de `4444fc3`), solo cuenta una comprobación con **todas** las partes en la misma lectura.
   - Un ZIP sin dueño (esquema ≤ 3) se puede restaurar, pero **no** cuenta como evidencia para retirar.
4. **Sesión con época y reclamación atómica.**
   - `login` crea `sessionEpoch` (aleatorio).
   - `patchConfig` pasa a ser un `update` atómico condicionado: solo escribe si la época coincide y `sessionEnded` es falso.
   - `refreshSession` que llega tarde no escribe y revoca el token nuevo (`/auth/logout` con ese token, si hay conexión).
   - `call()` y `pull` comprueban la época antes de cada petición y de cada escritura.
   - `endSession` marca `sessionEnded` **primero** (atómico) y después espera, aborta las peticiones en vuelo (`AbortController`) y revoca. Con `BroadcastChannel` (`locked`), las demás pestañas abortan su ciclo.
   - `login` reclama el equipo con `store.claimOwner(key)`: una transacción `readwrite` sobre `settings` y los almacenes de datos que reevalúa los datos ajenos y escribe `deviceOwner` atómicamente. La segunda pestaña recibe `OTHER_OWNER`.
5. **El estado de respaldo no toca las fotos.**
   - `markExported`, `confirmBackup` y `verifyBackupFiles` dejan de reescribir `photos`.
   - El estado («Exportada», «Respaldo comprobado») se deriva de `backups` con `coverageIndex`, como en los documentos, en `components.js`, `views-dossier.js`, `views-main.js`, `views-more.js` y `reports.js`.
   - `push` quita los campos locales (`backupState`, `exports`, `confirmedAt` y `restoredAt`) y `pull` no los aplica.
   - No requiere migración: los valores antiguos se ignoran.
6. **Autorización de retirada, efímera y ligada a lo evaluado.**
   - Retirar requiere una autorización `{ownerKey, digest, expira}` con una validez propuesta de 10 minutos, de un solo uso. Se obtiene de dos formas:
     - (a) sesión activa de la **misma** identidad, renovada en el momento si hay conexión;
     - (b) sin conexión o con el acceso bloqueado, volviendo a elegir los ZIP en el mismo flujo para que la comprobación tenga como mucho 10 minutos.
   - La transacción de borrado comprueba la autorización: misma identidad, no vencida y `digest` igual al resumen de la evaluación actual. Si algo cambió, deja de valer. La autorización se borra en la misma transacción.
   - La evidencia ZIP para retirar caduca a los **N días** (propuesta: 30). Después aparece «Comprobá de nuevo».
   - La confirmación lista qué se borra (por tipo) y qué respaldos sirven de evidencia (fecha y partes).
7. **Documentos sin dueño, aislados.**
   - En `claimOwner` (primera sesión del equipo), los documentos con `ownerHint: null` reciben `ownerHint` = esa identidad. Es la misma regla que ya adopta los registros locales en la primera sesión.
   - Desde ese momento ninguna otra identidad los ve.
   - «Es mío» exige `ownerHint === identidad actual`; se elimina la vía con hint nulo.
   - Al restaurar un ZIP sin dueño, `ownerHint` = la identidad actual.
   - En modo sin sesión siguen visibles, marcados, como ahora.
8. **P1-04, medida mínima en F0, sin activar nada.**
   - Si `pull` recibe una página con almacenes que el cliente no procesa, registra `replayFrom[store] = min(actual, since previo a esa página)` en la configuración.
   - El cursor general sigue avanzando, así que no hay bucles ni cambios en el servidor.
   - F2 reprocesa desde ese punto. Las filas siguen en el servidor, así que no se pierde nada.

Pruebas a añadir al consolidar:

- Las 11 reproducciones con la aserción invertida.
- Dos pestañas que cierran sesión y sincronizan.
- Una renovación tardía con otro usuario entrando.
- La caducidad de la autorización y de la evidencia.
- Las fotos que no entran en la cola al comprobar un ZIP.
- Un ZIP de 4444fc3 sin sello comprobado parcialmente (no debe contar).
- `replayFrom` con una página mixta.

## 5. Decisiones que corresponden al responsable

- Validez de la autorización de retirada (propuesta: 10 min) y de la evidencia ZIP (propuesta: 30 días).
- Si se permite retirar **sin conexión** con el acceso bloqueado (vía b del punto 6) o solo con sesión activa de la misma identidad.
- Si `replayFrom` (P1-04) entra en F0 o queda para F2.
- Si los ZIP sin dueño (esquema ≤ 3) dejan de contar como evidencia (propuesto: sí; se siguen pudiendo restaurar).

## 6. Riesgos que persisten tras estas correcciones

- La memoria de `createStoredZip` con elementos grandes (P2-03). Las partes acotan el riesgo, pero no hay prueba en Android real.
- HEIC/HEIF, el selector de carpeta, el permiso revocado y la unidad desconectada solo se pueden comprobar en dispositivos físicos.
- La evidencia ZIP prueba que el archivo existía y estaba íntegro al comprobarlo, no que siga existiendo. La caducidad del punto 6 reduce el riesgo, pero no lo elimina.
