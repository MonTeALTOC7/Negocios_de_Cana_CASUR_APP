# Visitas 1.6.1 · F0-R1: cierre de protección documental

Estado: **candidata, sin desplegar** (ni producción ni preview) hasta una nueva auditoría independiente.

| Elemento | Valor |
|---|---|
| Rama / PR | `claude/maestro-central-visitas` · PR #79 (sin merge) |
| SHA rechazado | `4444fc3998b83e971dda06bc09a7d1f8fedd35b5` (1.6.0 F0, «NO APROBADO para preview QA») |
| SHA de código F0-R1 | **`16241bf8d1ed2282d8b42b89384f1d8b5a0dac9c`** (la documentación va en el commit siguiente) |
| Base local | IndexedDB **v5, sin cambios** · ZIP **esquema 4, sin cambios** (solo agrega `snapshot`) |
| Fuera de alcance | F1, F2, F3. `DOC_SYNC.enabled = false`, `documents` fuera de `SYNC_STORES`, sin `ACCEPT_DOCUMENTS` |
| Sin cambios en | Worker, SQL, Supabase, Cloudflare, `main`, Maestro Central, aforo del 12-Oct-2026, otros módulos |

## 1. Numeración

Hay **dos informes de Codex** con códigos que se repiten. En este documento:

- **V-P1-01…V-P2-01**: validación independiente de `4444fc3` (`INFORME-VALIDACION.md`). Es el informe que rechazó F0.
- **A-P1-01…A-P3-01**: auditoría previa de 1.5.6 (`AUDITORIA_VISITAS.md`), cruzada en
  `docs/revision-cruzada-f0/REVISION_CRUZADA_F0.md` § 2.
- **Punto 1…7**: puntos de la revisión cruzada (ChatGPT), con sus reproducciones **R** (1a, 1b, 1c, 2a, 2b, P3, P4, P4b,
  P5, P7).

## 2. Matriz de hallazgos y correcciones

Pruebas: **A** = `tests/visitas-f0r1-chromium.test.mjs` (aceptación, Chromium + IndexedDB real) · **U** =
`tests/visitas-f0-proteccion.test.mjs` (Node) · **C** = `tests/visitas-f0-chromium.test.mjs` · **Q** =
`tools/qa-visitas-f0.cjs` (app completa).

| Codex | Punto · R | Defecto en `4444fc3` | Corrección F0-R1 | Pruebas | Estado |
|---|---|---|---|---|---|
| **V-P1-01** Cobertura sin integridad de la ficha | 1 · 1a, 1b, 1c | Cambiar el título con la misma revisión y retirar borraba la ficha: `coversDoc` solo comparaba id, rev y SHA de copia | Evidencia = ficha canónica completa (SHA-256 de todos los campos salvo los transitorios explícitos), estado retirado, registro, modo, SHA **real** de copia (tamaño, MIME) o de miniatura, e instantánea. Los SHA reales se recalculan al preparar | A «P1-01…», U «barrera F0-R1 (P1-01)…», U «forma canónica…» | Corregido |
| **V-P1-02** Foto sin SHA remoto confirmado se borraba | 2 · 2a, 2b | `s.blob` ausente se tomaba como confirmación; registros sin `remoteRev` pasaban | `remoteRev` entera explícita ≥ `rev` local, sin valores por defecto. Toda foto con binario local exige `syncState.blob === sha256`. Al preparar se completa por el protocolo existente: `HEAD /v1/blobs/<sha>` 200 con el tamaño → confirma; 404 → vuelve a la cola. Nunca se inventa | A «P1-02…», U «barrera F0-R1 (P1-02)…» | Corregido (2a solo «pasa» en vista previa, donde se informa como `completable`; la retirada final la bloquea) |
| **V-P1-03** Refresh tardío resucita el token | 4 · P4, P4b | Tras cerrar sesión, una renovación en vuelo guardaba tokens y reanudaba envíos | Época de sesión persistente (`sync.epoch`), anulada al **inicio** del cierre. Escrituras de sesión por CAS. Peticiones con `AbortController` cancelables. Toda respuesta comprueba la época antes y después; los datos del servidor se escriben con la época dentro de la misma transacción (`STALE_SESSION`). El token emitido tarde se revoca. Renovación con **Web Lock** entre pestañas. Adquisición del equipo atómica (`claimOwner`, `authSeq`). Pestaña ligada a su identidad (`STALE_TAB`) | A «P1-03 · refresh tardío…», «dos pestañas renuevan…», «dos usuarios…», «pestaña antigua…» | Corregido. P4b: en un equipo **vacío** dos entradas pueden terminar en serie; nunca hay dos dueños y la pestaña desplazada no escribe (A) |
| **V-P1-04** Mezcla de instantáneas ZIP | 3 · P3 | Un ZIP con el mismo `backupId` y otro manifiesto completaba las partes faltantes | Instantánea en cada manifiesto: dueño, entorno, servidor, inventario (fichas, fotos, copias, miniaturas y su parte), huellas y total de partes; `snapshotId` = SHA-256 del núcleo canónico. Cada parte se valida contra su instantánea. La evidencia se agrupa por instantánea y nunca se combina | A «P1-04…» (mismo `backupId` con otro contenido, otro dueño, revisión distinta, copia y ficha de instantáneas distintas, duplicadas, faltantes, alteradas, acumulación entre sesiones) | Corregido |
| **V-P2-01** Comprobar un ZIP reencola fotos | 5 · P5 | `verifyBackupFiles` escribía `backupState` en las fotos: nueva revisión, cola y envío | Comprobar solo escribe el registro del respaldo. El estado de respaldo de una foto se **deriva** de la evidencia local (`photoBackupState`); los campos locales (`backupState`, `exports`, `confirmedAt`, `restoredAt`) nunca se envían ni se toman del servidor | A «P2-01…», U «P2-01…», Q «Respaldo generado ≠ comprobado…» | Corregido. Contrato remoto sin cambios |
| — | 6 (inspección) | Cualquiera podía retirar en un equipo bloqueado; la evidencia no caducaba | Ver § 3.1 | A «autorización…», U «autorización…», C «barrera…» | Corregido |
| — | 7 · P7 | Documentos sin dueño: visibles a cualquier identidad, «Es mío» los atribuía | Cuarentena (§ 3.3) | A «cuarentena…», U «visibilidad F0-R1…», U «recuperación…», Q | Corregido |
| Nota de Codex: login concurrente en la misma pestaña, ambos ok | 4 | — | `claimOwner` atómico con `authSeq` | A «dos usuarios…» (misma pestaña: uno solo) | Corregido |
| Nota de Codex: F0-10, un cliente v4 no abre v5 | — | Límite conocido de IndexedDB | Sin cambios: F0-R1 no sube la versión. No volver a 1.5.x (§ 5) | A «retorno a 1.6.0…» | Documentado |
| Nota de Codex: F2-01, el cursor salta documentos | — | `pull` avanza `since` sobre cambios de `documents` | Marcador durable mínimo `docReplay` `{from, reason, skipped}`: `from = 0` si la historia es desconocida. El cursor general no se modifica destructivamente; no se descargan documentos | A «cursor documental…» | Preparado para F2 (sin activar) |

Reproducciones históricas: `docs/revision-cruzada-f0/` (afirman el **defecto**). Sobre `4444fc3`: 11/11 reproducidas.
Sobre `16241bf`: 9 ya no se reproducen; 2a y P4b siguen «pasando» por las razones de la tabla.

## 3. Decisiones implementadas

### 3.1 Retirada de datos (`sync.prepareRemoval` → `sync.removeLocalData` → `store.wipePersonalData`)

1. Solo con sesión activa, conexión y sin bloqueo de acceso (`removalAvailability`). Cerrar sesión sigue siendo posible
   sin red y no borra nada.
2. **Reautenticación** del mismo usuario y entorno; la sesión anterior se revoca y empieza una época nueva.
3. Sincronización en pausa mientras dura el flujo.
4. Se completan las confirmaciones de originales (HEAD) y se leen **los ZIP elegidos en el flujo**. Una comprobación
   anterior es referencia informativa (30 días), nunca evidencia.
5. Evaluación final (`evaluateRemoval`, modo `final`) con los SHA **reales** de copias y miniaturas y la carpeta
   comprobada en ese momento (permiso, existencia, tamaño y SHA; `folderVerified` antiguo no cuenta).
6. Si todo puede recuperarse: autorización `removalAuth` **de un uso y 5 minutos**, ligada a identidad, entorno,
   servidor, equipo, época, generación de datos (`dataGen`) y huella síncrona del contenido (`stamp`). La UI la muestra
   con el resumen exacto.
7. **Consentimiento explícito** (casilla). Sin él: `CONSENT`.
8. En la transacción de borrado se relee todo y se vuelve a evaluar; la autorización se **consume** en la misma
   transacción. Cualquier escritura posterior (otra pestaña, sincronización, restauración, migración) cambió `dataGen`
   o `stamp` y la anula. Cerrar sesión, cambiar de cuenta o reiniciar el flujo la borra.
9. Nunca se borran: documentos en cuarentena, de otra identidad ni archivos de la carpeta local.

### 3.2 Generación de datos y pestañas

`store.guardedWrite` hace en **la misma transacción** de cada escritura personal (`putMany`, `update`, restauración,
cola): comprobar que el dueño del equipo sigue siendo el de la pestaña (`STALE_TAB`), que la época de la respuesta
sigue vigente (`STALE_SESSION`) e incrementar `dataGen`. La interfaz muestra «Esta ventana quedó desactualizada» con
un botón para recargar. BroadcastChannel solo avisa; la barrera es la transacción.

### 3.3 Cuarentena y recuperación

- `ownerHint` no es propiedad. Un documento sin `ownerKey` queda en **cuarentena**: no se muestra su contenido (la
  lista solo muestra tipo y fecha), no se envía ni se retira. Sin sesión, solo es visible lo creado en modo local.
- «Es mío» se eliminó. «Recuperar» exige evidencia (`recoveryEvidence`): registro vinculado presente y confirmado por
  el servidor para la sesión vigente (`remoteRev` entera ≥ revisión local), productor y entorno coherentes. Queda la
  traza `{method: 'registro-confirmado', by, at, recordStore, recordId, recordRev, remoteRev, producerCode,
  previousHint, previousProvenance}` y la revisión aumenta.
- Respaldos antiguos (esquema ≤ 3 o esquema 4 sin instantánea): se restauran **en cuarentena**; no son evidencia; no se
  atribuyen al usuario actual.

### 3.4 IndexedDB y sistema de archivos no son atómicos juntos

La carpeta se comprueba al autorizar y el borrado nunca toca archivos: si el archivo cambiara entre la autorización y
el borrado, la ficha retirada sigue en el ZIP comprobado (que cubre la ficha y su SHA declarado) y el original sigue en
la carpeta. Si el original no puede comprobarse (sin permiso, ausente, otro tamaño o SHA), la retirada se bloquea.

## 4. Archivos modificados (`16241bf`)

| Archivo | Cambio |
|---|---|
| `modules/visitas/js/protection.js` | Visibilidad y cuarentena, `recoveryEvidence`, forma canónica, `coversDoc` íntegro, índice de cobertura por instantánea, estado de fotos derivado, `stamp`, `authProblem`, `evaluateRemoval` en modos vista previa/final |
| `modules/visitas/js/store.js` | `guardedWrite` (dueño, época, `dataGen`), `claimOwner`, `endSessionTx`, `updateSession` (CAS), `saveRemovalAuth`, `wipePersonalData` con autorización, `deleteOutboxIf`, `readSnapshot` |
| `modules/visitas/js/sync.js` | Época de sesión, peticiones cancelables, revocación, renovación con Web Lock y CAS, login atómico, flujo de retirada, confirmación de originales por HEAD, `docReplay`, `remoteRev` estricta |
| `modules/visitas/js/backup.js` | Instantánea ZIP, validación por instantánea, `evidenceFromParts/Files`, comprobación sin tocar fotos, restauración sin campos locales |
| `modules/visitas/js/documents.js` | Cuarentena, `recoverDocument`, `removalFingerprints` (SHA reales y carpeta), `confirmOwnership` retirado |
| `modules/visitas/js/photos.js` | `refreshBackupIndex`, `backupStateOf` |
| `modules/visitas/js/views-more.js` | Flujo de retirada, cuarentena con «Recuperar», estados de respaldo (generado / anterior / parcial / comprobado), vista bloqueada sin retirada |
| `views-supports.js`, `views-main.js`, `views-dossier.js`, `components.js`, `reports.js`, `app.js` | Estado de respaldo derivado, sin «Es mío», aviso de pestaña desactualizada, versión 1.6.1 |
| `core/versions/*`, `core/module-registry/registry.js`, `sw.js` | Visitas 1.6.1 (PATCH), manifiesto de ejecución regenerado (231 recursos) |
| `tests/visitas-f0r1-chromium.test.mjs` | **Nuevo**: 15 pruebas de aceptación |
| `tests/visitas-f0-proteccion.test.mjs`, `tests/visitas-f0-chromium.test.mjs` | Semántica F0-R1 |
| `tools/qa-visitas-f0.cjs` | QA visual F0-R1 (15 comprobaciones) |

## 5. Resultados

| Verificación | Resultado |
|---|---|
| `node --test tests/*.test.mjs` | **262/262** (Chromium real, no omitida) |
| `tests/visitas-f0r1-chromium.test.mjs` | 15/15, estable en 4 corridas seguidas |
| `tests/visitas-f0-chromium.test.mjs` | 6/6 |
| `tests/visitas-f0-proteccion.test.mjs` | 18/18 |
| QA visual PC (1100 px) y móvil (390 px) | **15/15**, 0 errores JS. Evidencia: `docs/evidencias-visitas-v161-f0r1/` |
| `bash tools/release-gate-local.sh origin/main` | OK (versiones, manifiesto, integridad de producción, PWA 1.7.0) |
| Migración y PWA | Cubiertas por la suite raíz (v1→v5, v4→v5 con upgrade interrumpido, base v6, Service Worker) |
| Reproducciones históricas sobre `4444fc3` | 11/11 (worktree aparte) |

Escenarios de aceptación: cambio de metadatos con la misma revisión; copia y miniatura alteradas; foto sin hash
remoto (HEAD 404 → cola; HEAD 200 → procede); registro sin `remoteRev` o no entera; mezcla de instantáneas (mismo
`backupId`, otro dueño, otra revisión, ficha y copia de instantáneas distintas, duplicadas, faltantes, alteradas,
acumulación); autorización vencida, reutilizada, modificada tras consentir, de otra sesión, de otro flujo, sin
consentimiento, otro usuario; refresh tardío (otra pestaña y misma pestaña); renovación simultánea; cierre sin
conexión; sesión vencida; login tardío; dos usuarios en dos pestañas; misma pestaña; escritura desde pestaña antigua;
cuarentena; carpeta OPFS (cambiada, ausente, sin permiso, correcta; el archivo nunca se borra); `docReplay`; ZIP
antiguo restaurado en cuarentena; retorno a 1.6.0; flujo positivo completo (cerrar sesión sin pérdida, reingreso,
exportar y comprobar, retirada autorizada, restauración completa, nueva foto sincronizada).

## 6. Retorno compatible con v5

- F0-R1 **no** cambia `DB_VERSION` (5) ni el esquema ZIP (4). Agrega ajustes (`dataGen`, `authSeq`, `removalAuth`,
  `docReplay`) y campos (`snapshot`, trazas) que 1.6.0 ignora.
- Probado (A «retorno a 1.6.0…»): el código de `4444fc3`, servido desde git, abre la base escrita por 1.6.1, lee sus
  registros, fotos y documentos, acepta sus ZIP y escribe; 1.6.1 vuelve a leer esos datos.
- Diferencias visibles al volver a 1.6.0: las fotos exportadas después de 1.6.1 se ven como «solo en el teléfono» (1.6.1
  ya no escribe `backupState`); los documentos en cuarentena vuelven a verse «por confirmar». **No** reabre los
  defectos de datos ya corregidos, pero 1.6.0 conserva sus defectos: no usar su «Retirar datos» ni «Es mío».
- **Nunca volver a 1.5.x**: abre la base con versión 4 y falla (`VersionError`).
- Procedimiento: exportar y **comprobar** un ZIP en el equipo; publicar el frontend anterior sin tocar la base; no
  borrar datos para forzar una reversión.

## 7. Riesgos residuales

| Riesgo | Mitigación / estado |
|---|---|
| IndexedDB y la carpeta no son atómicos juntos | § 3.4. Nunca se borran archivos; se bloquea si no se puede comprobar |
| Una pestaña con código 1.6.0 abierta durante la actualización no incrementa `dataGen` | `stamp` (huella síncrona del contenido, en la transacción de borrado) detecta sus escrituras |
| Documentos sin dueño en un equipo que nunca tuvo dueño | Recuperables por el primer usuario cuyo registro vinculado el servidor confirme (evidencia de procedencia, con traza). Sin registro confirmado quedan aislados |
| Revocación al cerrar sesión | Mejor esfuerzo (8 s). Sin red, el token vence solo; los datos quedan bloqueados igual |
| Token emitido por el servidor cuya respuesta se canceló | No llega al cliente y no puede revocarse; depende de la rotación del servidor (el token de renovación anterior ya se usó) |
| HEAD de un original prueba posesión, no la revisión de la foto | La revisión se prueba con `remoteRev`; HEAD solo confirma que el servidor tiene esos bytes (200 solo al poseedor, con tamaño) |
| Web Locks no disponible (navegadores antiguos) | Sin bloqueo entre pestañas: la renovación simultánea puede vencer la sesión (pedir login de nuevo); nunca se pierden datos |
| Suite Chromium omitida en CI | Ejecutarla localmente (§ 8) |
| Sin prueba en Android/iOS físicos ni selector de carpeta real | Carpeta probada con OPFS en Chromium |

## 8. Instrucciones para la auditoría (Codex)

```bash
git fetch origin claude/maestro-central-visitas
git checkout 16241bf8d1ed2282d8b42b89384f1d8b5a0dac9c
node --test tests/visitas-f0r1-chromium.test.mjs     # aceptación (playwright + chromium locales)
node --test tests/visitas-f0-proteccion.test.mjs tests/visitas-f0-chromium.test.mjs
node --test tests/*.test.mjs
bash tools/release-gate-local.sh origin/main
python3 -m http.server 8765 --bind 127.0.0.1 &       # desde la raíz
node tools/qa-visitas-f0.cjs http://127.0.0.1:8765/ /tmp/f0r1-qa
```

Reproducciones históricas (deben reproducir en `4444fc3` y no en `16241bf`, salvo 2a y P4b, § 2):

```bash
git worktree add /tmp/wt-160 4444fc3 && cp docs/revision-cruzada-f0/*.mjs /tmp/wt-160/docs/revision-cruzada-f0/
(cd /tmp/wt-160 && node --test docs/revision-cruzada-f0/*.test.mjs)
```

Puntos a auditar:

1. `store.wipePersonalData`: autorización, evaluación final y consumo dentro de la transacción que borra.
2. `store.guardedWrite`: ninguna escritura personal evita la guardia. Las únicas otras transacciones `readwrite` del
   módulo están en `store.js` y son las propias de identidad y retirada: `claimOwner`, `endSessionTx`,
   `saveRemovalAuth`, `clearRemovalAuth` y `wipePersonalData` (cada una con sus comprobaciones en la misma transacción).
3. `protection.coversDoc` y `backup.evidenceFromParts`: ninguna combinación de instantáneas.
4. `sync.refreshSession`, `sync.call`, `sync.pull`: ninguna respuesta tardía escribe tokens, datos ni cursor.
5. `backup.verifyBackupFiles`: solo escribe `backups`.
6. UI: no hay botón de borrado forzado; la vista bloqueada no ofrece retirar.

**No desplegar preview** hasta el resultado de esta auditoría.
