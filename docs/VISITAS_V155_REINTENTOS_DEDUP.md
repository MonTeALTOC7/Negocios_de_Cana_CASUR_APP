# Visitas 1.5.5 · Reintentos, deduplicación y cierre de rendimiento

Fecha: 11-Dic-2026 · Rama `claude/maestro-central-visitas` (PR #79) · Base 1.5.4 (`021b5a2`).

## Alcance

- Cambia el Worker (`PUT /v1/blobs/:sha`, solo cuando el original **ya existe** y en la ruta en memoria).
- Se agrega una propuesta SQL **aditiva, opcional y reversible**: `20261211000100`.
- Cambian además las pruebas, las herramientas y la documentación.
- La carga nueva en flujo de 1.5.4 **no cambia**. La r3 no se modifica.
- El frontend servido sigue siendo el de 1.5.1 (`387e964`): no hay versión nueva de la app ni republicación de la
  preview.
- No se desplegó nada ni se intervino Supabase o Cloudflare. **No se declara el cumplimiento del plan Free.**

## 1. Diagnóstico: reintentos reales frente a pruebas sintéticas

Work midió en QA el Worker 1.5.4 (CPU en ms, P50 / máximo):

| Formato y tamaño | Nueva | «Reintento» |
|---|---|---|
| JPEG 1 / 3 / 5 MB | 3/4 · 3/4 · 3/4 | 4/6 · 7/11 · 11/14 |
| PNG 1 / 3 / 5 MB | 3/5 · 3/3 · 3/4 | 4/5 · 7/7 · 9/10 |

**El «reintento» medido era un `PUT` directo del mismo técnico. La PWA no hace eso.** En
`modules/visitas/js/sync.js`, `uploadBlob` hace primero `HEAD /v1/blobs/:sha`. Desde 1.5.3 ese `HEAD` responde 200
solo a quien **posee** el archivo, y con 200 la PWA no vuelve a subir. Por eso:

- **El reintento real del mismo usuario** (respuesta perdida, otro equipo de la misma cuenta, doble toque) **ya era
  barato**: un HEAD de ~1 ms. El caso sintético sirve como cota, pero no representa el uso real.
- **La ruta costosa real era la D:**
  - Un supervisor (o cualquier usuario con lectura) edita una foto ajena: pie, etiquetas, vínculos.
  - La PWA tiene el original (lo descargó con `downloadOriginals`) y recibe HEAD 404, porque no lo posee.
  - Entonces vuelve a subir **el archivo completo**. El Worker 1.5.4 lo recibía, calculaba su SHA-256 y acreditaba una
    posesión `duplicado`.
  - Eso ocurre en **cada primera edición** de una foto ajena: datos móviles y unos 1,6 ms de CPU por MB.
  - Y no hacía falta: la r3 (`visitas.file_link_check`) ya permite una edición que conserva el archivo sin exigir
    posesión.

## 2. Causa del costo de `flujo-existente`

Cuando el original ya existe, el Worker 1.5.4 no puede delegar la verificación en R2: no se reescribe un original. Por
eso recibía el cuerpo completo en el aislamiento (`FixedLengthStream` → `arrayBuffer`) y calculaba
`crypto.subtle.digest`. Es proporcional al tamaño: unos 1,6 ms/MB en QA, frente a los 3 ms planos de la carga nueva,
cuyo cuerpo bombea el runtime de forma nativa hacia R2.

## 3. Solución (el menor cambio técnico)

Cuando `reserve_upload` informa `exists`, el Worker consulta `authorize_read` **sin cobrar** operación (es la misma
consulta de HEAD):

| Condición, en orden | Respuesta | ¿Calcula el SHA? | ¿Acredita? |
|---|---|---|---|
| El usuario ya posee el archivo, y el tipo y el tamaño coinciden con lo registrado | **200** `{existed: true, verified: false, held: true, confirmation: 'posesion'}` · `X-Visitas-Carga: poseido` | no | nada nuevo |
| No lo posee, pero el registro de foto `X-Photo-Id` (cabecera que la PWA ya envía) es visible por RLS y refiere este SHA (`visitas_api.record_has_file`, propuesta SQL 20261211000100) | **200** `{verified: false, held: false, confirmation: 'registro'}` · `registro-existente` | no | **nada** |
| Cualquier otro caso, incluidos un error de la consulta o la propuesta sin aplicar | verificación completa + `claim_blob` (igual que 1.5.4): 201 `flujo-existente` / `memoria-existente`, o 422 `SHA` | sí | posesión `duplicado` |

- Las confirmaciones responden **200**, nunca 201, con `verified: false`. Nunca afirman haber verificado bytes que no
  se comprobaron en esa petición. El contrato de `PUT` no cambia: el cliente 1.5.1 acepta cualquier `ok` con el SHA
  correcto.
- El cuerpo de una confirmación se **descarta** por la vía nativa (`FixedLengthStream` → `arrayBuffer`, sin SHA) antes
  de responder. Responder con la subida a medias cortaba la conexión (ECONNRESET en HTTP/1.1, visto en el perfil
  local), y la PWA lo habría tratado como falta de red. Hay una prueba de regresión con 8 `PUT` consecutivos.
- **PDF nuevo** (y cuerpo sin longitud), ruta en memoria:
  - La validación estructural 1.5.2 sigue **antes** de reservar.
  - El SHA-256 de un archivo **nuevo** lo verifica R2 con la opción `sha256`, igual que las imágenes desde 1.5.4. El
    Worker ya no lo calcula dos veces.
  - Sigue exigiendo tamaño y suma del objeto antes de registrar.

Alternativas descartadas:

- **Objeto temporal en R2** para que R2 verifique la deduplicación: escritura extra, objetos que habría que borrar,
  ciclo de vida, cuota y recuperación. El pedido lo excluye.
- **Conceder posesión por tener lectura:** los no poseedores deben enviar los bytes completos.
- **Drenaje del cuerpo en JavaScript:** más caro que el propio SHA.
- **`DigestStream`:** más lento en las mediciones de 1.5.4.
- **URL prefirmada:** no se activa (alternativa B de 1.5.4, documentada).

## 4. Antes y después (local, workerd, CPU V8 en ms)

Los valores locales **no** son CPU de Cloudflare. La carga nueva cuesta 3 ms en QA y 14–25 ms en local, porque aquí
la recepción del cuerpo y las consultas se hacen en JavaScript del simulador. La máquina cambió durante la medición,
así que solo valen las rondas alternadas. Mediana de 4 rondas × 7 repeticiones (`--directo`); PDF en 3 rondas:

| Caso | 1.5.4 | 1.5.5 |
|---|---|---|
| JPEG 1 MB · PUT del poseedor | 10,1 (verifica) | 9,9 (`poseido`) |
| JPEG 5 MB · PUT del poseedor | 21,4 (verifica) | 17,0 (`poseido`) |
| JPEG 1 / 5 MB · carga nueva (sin cambios) | 13,5 / 22,1 | 14,7 / 25,3 (ruido) |
| JPEG 1 / 5 MB · deduplicación verificada | 10,0 / 20,5 | 11,9 / 23,6 (+1 consulta) |
| PDF 500 KB · nuevo | 13,8 | 13,9 |
| PDF 2,5 MiB · nuevo / poseedor / duplicado | 24,4 / 13,5 / 14,1 | 22,5 / 11,7 / 14,1 |
| Caso D (edición de foto ajena), 5 MB | verificación completa (~ deduplicación) | confirmación sin SHA (~ poseedor) |

Qué esperar en QA (orientativo, solo Work puede confirmarlo):

- `poseido` y `registro-existente`: la consulta más la recepción nativa del cuerpo. Deberían quedar por debajo del
  reintento de 1.5.4 y crecer poco con el tamaño, como la carga nueva (3 ms planos).
- La deduplicación verificada queda como en 1.5.4, más ~0,3–0,5 ms. Con 5 MB puede rozar o pasar 10 ms; es una ruta
  rara.

## 5. Comportamiento por tipo de caso

| Caso | Qué hace la PWA | Worker 1.5.5 | Prueba |
|---|---|---|---|
| A · carga nueva | HEAD 404 → PUT | 201 `flujo` (R2 verifica). Sin cambios | `reintentos-dedup` A, `carga-flujo` |
| B · mismo usuario, respuesta perdida | HEAD 200 → no sube | (si hay PUT directo) 200 `poseido` | A/B/H/G |
| C · objeto en R2, registro pendiente | HEAD 404 → PUT | 201 `flujo`, una sola cuenta, reserva consumida, posesión `carga` | C |
| D · lector que no posee y edita | HEAD 404 → PUT con `X-Photo-Id` | con SQL: 200 `registro-existente` sin posesión; sin SQL: 201 `flujo-existente` + `duplicado` | D sin / con propuesta |
| E · sin lectura, solo el SHA | — | 422 `SHA` (el `X-Photo-Id` no ayuda sin lectura); sin posesión | E/F |
| F · otro usuario con todos los bytes | HEAD 404 → PUT | 201 `flujo-existente` + `duplicado` | E/F |
| G · concurrencia | — | un objeto, una cuenta; las confirmaciones concurrentes no tienen efecto | A/B/H/G, `carga-flujo` |
| H · otro equipo de la misma cuenta | HEAD 200 → no sube | (PUT directo) 200 `poseido` | A/B/H/G |
| I · reintento de PDF válido | `syncPlan` (cuando se active) | poseedor: 200 `poseido`; otro: 201 `memoria-existente`; PDF nuevo con otro SHA: 422 sin objeto | I |
| J · alterado como duplicado | — | sin lectura ni registro: 422 `SHA`. Con un registro existente o siendo poseedor, el cuerpo se descarta: nada se escribe ni se acredita, y el original sigue intacto | D, E/F |

También se prueban: perfil desactivado (403), asignación revocada (vuelve a exigir bytes), tipo o tamaño distintos
de lo registrado (verificación: 422), `X-Photo-Id` de un registro que refiere otro archivo (422), y reversión de la
propuesta (el Worker vuelve a verificar, sin errores).

## 6. Seguridad de la deduplicación

- **Conocer un SHA-256 nunca concede posesión.** La única acreditación sigue siendo `claim_blob`, tras verificar todos
  los bytes, o `register_blob` tras la verificación de R2.
- La confirmación `registro-existente`:
  - **No acredita posesión.** Solo evita reenviar un archivo que el registro **ya** refiere.
  - Es lo mismo que la r3 ya admite en `/v1/changes`: una edición que conserva el archivo no exige posesión.
  - Exige perfil activo, lectura del registro por RLS (`records_read`, `security invoker`) y que el registro refiera
    ese SHA exacto.
  - Si el usuario intenta asociar el archivo a un registro **nuevo**, la r3 lo rechaza (`forbidden`). Para un registro
    nuevo, el `PUT` exige los bytes completos.
- No se reescribe ningún original: R2 conserva el objeto, su clave, sus metadatos y su autoría (`uploaded_by`).
- No hay escrituras extra, objetos temporales ni borrados.

## 7. Rendimiento PDF (local)

Validación 1.5.2 intacta, límite de 2,5 MiB intacto. CPU local, P50 / máximo en ms. La carga nueva de imágenes cuesta
3 ms en QA y 14–25 ms en local:

| PDF | 1.5.4 nuevo | 1.5.5 nuevo | 1.5.5 poseedor | 1.5.5 duplicado |
|---|---|---|---|---|
| Fixtures (digital, escaneado, multipágina, incremental, linealizado, xref comprimida) | 6,6–10,1 / ≤ 16 | 5,7–9,1 / ≤ 13 | 4,3–7,5 | 6,4–7,8 |
| Generado 150 / 300 / 500 KB | 10,2 / 9,9 / 11,5 | 9,4 / 9,1 / 9,3 | 4,5–5,6 | 6,2–7,4 |
| Generado ~1 MB | 12,9 | 8,8 | 6,5 | 9,6 |
| Generado 2,5 MiB | 24,4 | 16,1 (otra ronda: 22,5) | 9,5–11,7 | 11,3–14,1 |

En QA solo hay una cota indirecta: no se puede medir sin `ACCEPT_DOCUMENTS`. Los PDF pequeños, de 1 MB o menos,
deberían quedar claramente por debajo de 10 ms. Para ~2,5 MiB no hay estimación fiable: la ruta en memoria recibe el
cuerpo en JavaScript. Procedimiento controlado: `CPU_WORKER_WORK.md` § 3.8, «PDF: comprobación controlada del backend».

## 8. Resultados de QA local (aislamiento)

- Suite de infraestructura: **174/174** en PostgreSQL 16 y en 17, incluidas `reintentos-dedup` (7 pruebas A–J,
  huella de la propuesta), `carga-flujo`, `archivos-seguridad`, `worker-documentos` y `medir-carga-qa`.
- Una primera corrida en PG17 detectó un caso legítimo nuevo en la prueba de concurrencia: el segundo `PUT` del mismo técnico llega después
  del registro y recibe 200 `poseido`. Se ajustó la aserción y se repitió 4 veces en PG17 sin fallos.
- Pruebas raíz: **223/223**. Release Gate local: **OK**.
- El frontend no cambia: `git diff 387e964 -- . ':!infra' ':!docs' ':!tests'` vacío.

## 9–10. Commit y SHA-256 de los archivos críticos

El SHA del commit está en el PR #79. Los SHA-256 de los archivos están en `infra/visitas/DOCUMENTOS_WORK.md` § 9:

| Archivo (`infra/visitas/…`) | SHA-256 |
|---|---|
| `worker/src/index.js` | `7a21a80f8157b35b7efcb0bda6de665168c1a678d0f9f06b3199d73ed0b1c720` |
| `worker/src/pdf.js` (sin cambios) | `532cd91bf12a96b24a546fddfa3293a0c6aee39aac2c857ce62329a206b2eeb3` |
| `supabase/propuestas/20261211000100_visitas_confirmacion_archivo.sql` | `6c44881d2feff14c4a6f38846c3968e4db54f16f4e27b7d0c429603808bc1f7f` |
| `supabase/propuestas/20261211000100_visitas_confirmacion_archivo.rollback.sql` | `670cb810625cb285e6fb8cd5fada222f800a0a5f871e5c224635651ae5130847` |
| `supabase/propuestas/20261210000100_visitas_documentos.sql` (r3, sin cambios) | `1ad85ecc931c947df05e421460e395b124975da433850f12b09ff032e8e0155e` |
| `tools/huella-visitas.sql` (sin cambios) | `6ee78bdc9649741740c9a6b64cec8e4cb4308c9f109ce5dc42fef5c2154b7c7d` |
| `tools/medir-carga-qa.mjs` | `57811b65f1f71c7f7f03cce768c33f7be6ba5ee0e828f29efa1589b17f25e309` |

## 11–13. PR, Release Gate y despliegue

- PR #79 actualizado; CI Release Gate sobre el commit entregado.
- Despliegue en QA, en este orden: `infra/visitas/DOCUMENTOS_WORK.md` § 4.3.
  1. Worker primero. Funciona sin la SQL.
  2. Medir.
  3. Respaldo y huella.
  4. Aplicar la propuesta. Huella esperada: solo cambian `funciones` (+1), `funciones_md5`, `ejecucion_md5`,
     `settings_claves` y `audit`.
  5. Pruebas C7–C12.
- Reversión: volver a desplegar el Worker 1.5.4 (`021b5a2`). La SQL puede quedar o revertirse con su `.rollback.sql`,
  siempre antes de cualquier reversión de la r3.

## 14. Medición real reutilizando los archivos sintéticos existentes

En `CPU_WORKER_WORK.md` § 3.8. En resumen:

- `medir-carga-qa.mjs reutilizar --lista=lista-qa.tsv` usa la lista de originales sintéticos que Work ya cargó,
  obtenida con una consulta de solo lectura a `visitas.blobs`. Mide HEAD, la confirmación del poseedor y la
  deduplicación verificada **sin crear objetos en R2**.
- Con `--semilla`, las cargas nuevas son reproducibles y no necesitan lista.
- El caso D se mide desde la PWA: unas 10 ediciones de fotos ajenas por un supervisor.
- Las instrucciones para completar la **conciliación con objetos presentes** (lotes de 3 y 5) también están en § 3.8.
  Se crean pendientes reales, sin tocar código, desactivando y reactivando el perfil de un técnico sintético durante
  una subida lenta.

## 15. Criterios de activación de documentos

Son cuatro puertas **separadas**: aprobación del backend documental, rendimiento PDF, activación del cliente y
liberación final. Están en `infra/visitas/DOCUMENTOS_WORK.md` § 7. `ACCEPT_DOCUMENTS` solo se enciende en QA y en
ventanas de prueba. `DOC_SYNC.enabled` sigue en `false` y `documents` sigue fuera de `SYNC_STORES`.

## 16. Riesgos residuales

- **Sin medición real de 1.5.5:** las cifras locales eligen, pero no certifican. P99 no estimable con muestras
  pequeñas.
- **Deduplicación verificada de 5 MB o más:** puede superar 10 ms. Es poco frecuente (casos E, F, J y registros nuevos
  de no poseedores). Hay que decidir con su frecuencia real.
- **Más consultas:** la ruta de deduplicación paga una consulta más (dos con `X-Photo-Id`).
- **Confirmación sin bytes:** quien ve un registro puede confirmar su archivo sin enviarlo. No obtiene posesión ni
  acceso nuevo, porque ya podía leerlo.
- **Respuesta 200 con `verified: false`:** un cliente futuro que exija 201 debe tratar el 200 como confirmación (el
  1.5.1 ya lo hace).
- **Rendimiento PDF de ~2,5 MiB en QA:** desconocido hasta la ventana controlada.
- **Conciliación con objetos presentes:** pendiente de medición. Lote 5 por ahora.
- **Riesgos previos:** siguen vigentes los de 1.5.3 y 1.5.4 (`DOCUMENTOS_WORK.md` § 8).

## 17. ¿Hace falta publicar el frontend?

**No.** El cliente 1.5.1 ya:

- hace HEAD antes de subir;
- envía `X-Photo-Id`;
- acepta cualquier respuesta `ok` con el SHA correcto.

Todo el beneficio está en el Worker y en la SQL opcional.
