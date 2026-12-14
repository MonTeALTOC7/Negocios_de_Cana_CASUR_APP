# Visitas 1.6.3 — Correcciones operativas y UX

Fecha: 14-Dic-2026. Rama `claude/maestro-central-visitas` sobre 1.6.2 (`215f6b5`). Preview: PR #79.

Esta versión solo cambia la app (frontend). No toca Worker, SQL, Supabase, Cloudflare, Maestro Central, el aforo del
12-Oct-2026 ni otros módulos. `SYNC_STORES` y `DOC_SYNC.enabled = false` siguen igual.

## 1. Pansaco y fincas grandes: «Registro demasiado grande»

**Causa confirmada.** El servidor rechaza todo registro cuyo `data` supere 65 536 B (`records_guard`,
`pg_column_size(new.data) > 65536`). En 1.6.2, cada visita guardaba una **copia completa del Maestro de toda la finca**
(`masterSnapshot` formato 1), aunque se visitara una sola suerte. Pansaco (Hacienda 993) tiene 49 suertes. Con una suerte
seleccionada, la visita medía unos 66 KB y el servidor la rechazaba en cada reintento.

**Corrección (instantánea formato 2, `js/snapshot.js`).**

- Se distinguen tres alcances: `suerte`, `suertes` (varias) y `finca` (finca completa).
- Una cabecera común guarda finca, zona, tenencia y procedencia (versión de datos, fuente, fecha). También guarda la lista
  de códigos de suertes de la finca, que usan mapas y etiquetas.
- **Suertes visitadas:** se guarda la copia completa de su registro del Maestro. Se quita solo lo que ya está en la cabecera.
- **Visita de finca completa:** el resto de suertes queda en una tabla esencial por columnas. Guarda área, variedad, edad,
  estados, estimado, ejecutado, fecha de plan, tenencia, zona y procedencia.
- Si una finca excepcional no cupiera en el presupuesto (40 KB), se degrada por pasos y se marca `truncated`. No se
  rechaza la visita.
- Al agregar una suerte a una visita existente, entra su copia completa con `addedAt`.
- Trazabilidad: la ficha agronómica (`agroCard`) de cada suerte es **idéntica** a la de 1.6.2, comprobado para todas las
  suertes de Pansaco y San Jerónimo. Las copias completas coinciden campo por campo con el Maestro.

**Tamaños medidos (Maestro real, 100 fincas):**

| Caso | 1.6.2 (formato 1) | 1.6.3 (formato 2) |
|---|---:|---:|
| Pansaco · 1 suerte | 65 790 B (rechazada) | 2 047 B |
| Pansaco · 5 suertes | 65 790 B | 6 448 B |
| Pansaco · finca completa | 65 790 B | 11 725 B |
| San Jerónimo (la mayor) · finca completa | 131 252 B | 22 278 B |
| Peor caso de las 100 fincas · finca completa | — | 22 278 B |

**Recuperación de pendientes sin pérdida ni duplicados.**

- Antes de cada envío, `repairOversizedVisits` compacta las visitas **pendientes** con formato antiguo que superan 56 KB:
  - el id y el contenido de la visita no cambian;
  - la revisión sube en 1;
  - la instantánea completa original se conserva **en este equipo** (`masterSnapshotOriginal`), no se envía al
    servidor y la sincronización la preserva al recibir cambios.
- La cola reemplaza la entrada de esa visita, así que no hay duplicados.
- Un registro que aún superase el límite no se envía: queda «Requiere atención» con un motivo legible y no consume una
  petición al servidor.
- Los registros ya sincronizados y las visitas pequeñas no se reescriben.
- Informes, expediente, mapas y etiquetas leen ambos formatos (`snapshotRecords`, `snapshotRecordOf`, `snapshotLotCodes`).

## 2. Fechas locales (America/Managua)

- Helper central `js/dates.js`: `civilDate`, `civilToday`, `civilAddDays`, `civilInput`, `fromCivilInput`,
  `sameCivilDay`, `civilDayStart`.
- Sustituye `toISOString().slice(0, 10)` en todas las fechas de calendario:
  - visitas de hoy, agenda e indicadores;
  - reservas y entregas;
  - filtros de periodo, expediente, informes y ciclo de cultivo.
- Los sellos técnicos (`createdAt`, `updatedAt`, cola) siguen en UTC. No se reescribe ningún registro existente.
- Editar una fecha-hora sin cambiarla conserva el valor exacto original.
- Probado a las 18:01 y en el cambio de día, cuando la fecha UTC ya es la del día siguiente.

## 3. Cantidades y unidades de las labores

- Cada concepto se mide en su unidad. Las labores por superficie (p. ej. aplicación aérea de madurante) se miden en ha.
  Nunca se suman unidades distintas: cada línea es concepto + unidad.
- Cuadro de saldos por concepto con:
  - Solicitado, Reservado y Entregado;
  - **Por reservar**, **Por entregar de reservas** y **Saldo de la solicitud**.
- Caso real: solicitado 3,5 ha, reservado 3,5 ha, entregado 1,5 ha. Muestra por reservar 0 ha, por entregar 2 ha y
  saldo 2 ha.
- Al registrar una entrega, el resumen queda fijo arriba del formulario.
- Los mensajes de tope incluyen la unidad («quedan 2 ha pendientes»).
- Reservas antiguas sin unidad toman la de la solicitud; corregido el caso en que no llegaban a «Entregada».
- Se conserva la lógica de insumos, multiconcepto, entregas parciales y anulación.

## 4. Indicadores de sincronización

- Datos se actualiza solo, sin salir de la pantalla. Usa los eventos ya existentes: ciclo de sincronización, cambios
  locales, cambios de otra pestaña y conexión. Muestra:
  - registros y fotos pendientes;
  - sincronizados, errores y conflictos;
  - originales por descargar;
  - última sincronización.
- Solo lee IndexedDB; no hace peticiones al servidor.
- Errores legibles: tipo, productor, finca, suerte(s), fecha, motivo y referencia corta. Ejemplo: «Visita · Pansaco ·
  Hacienda 993 · Suerte 22 · 13-Dic-2026 · El registro supera el tamaño máximo que acepta el servidor (64 KB)…».
- Cinco estados visibles: **Guardado localmente**, **Pendiente de sincronizar**, **Sincronizando**,
  **Sincronizado** y **Requiere atención**.

## 5. Visual

- **Mapas:**
  - con una sola finca en vista, las suertes se rotulan «S. NN» y una cabecera muestra «Pansaco · Hacienda 993»
    (+ fincas vecinas);
  - con varias fincas se mantiene finca + suerte;
  - la separación de etiquetas depende del zoom.
- **Solicitud en móvil:**
  - reservas plegables, con el pendiente en la línea de resumen;
  - saldos visibles y ayuda plegable;
  - el formulario de documentos queda plegado bajo «Adjuntar documento».
- Se mantiene la identidad CASUR.

## 6. Pruebas

| Prueba | Resultado |
|---|---|
| `node --test tests/*.test.mjs`: incluye 12 pruebas Node nuevas y 3 de Chromium con el Maestro real y un servidor simulado que aplica el límite de 65 536 B | **280/280** |
| `tools/qa-visitas-163.cjs` (PC 1536 y móvil 390, reloj a las 18:30 de Managua) | **10/10**, 0 errores JS |
| `qa-visitas` (escenarios generales, respaldo y restauración) | **28/28** |
| `qa-visitas-f0` (protección y respaldos; PC y móvil) | **17/17**, 0 errores JS |
| `qa-visitas-documentos` / `-consolidacion` / `-sync` / `-migracion` | **10/10 · 13/13 · 10/10 · 8/8** |
| `qa-visitas-solicitudes` / `-informes` / `-etiquetas` / `-evidencias` | **10/10 · 7/7 · 8/8 · 6/6** |
| `qa-visitas-remoto` (pila local: PostgreSQL + Worker local + R2 local) | **15/17**: los 2 fallos son anteriores a 1.6.3, ver abajo |
| Release Gate local (`tools/release-gate-local.sh origin/main`) | **OK** |

**Pruebas antiguas revisadas.** Se compararon contra la línea base 1.6.2 (`215f6b5`) servida aparte.

- **Las 2 pruebas antiguas de respaldo** (`qa-visitas`, «Respaldo» y «Restauración») esperaban el botón «confirmar»
  (`[data-confirm]`), que se quitó en 1.6.0 (F0).
  - Respaldo: ahora exporta y **comprueba** el ZIP. Sin sesión, el ZIP no tiene dueño verificable: sirve para
    restaurar, sigue «sin comprobar» y comprobar no toca las fotos.
  - Restauración: no se tocó. Solo fallaba porque dependía de las partes que genera la prueba de Respaldo.
- Otras herramientas antiguas, desactualizadas desde 1.6.0 y ajustadas al comportamiento vigente:
  - `qa-visitas-migracion`: espera IndexedDB v5.
  - `qa-visitas-consolidacion`: textos 1.6.x y «solo lo verificado».
  - `qa-visitas-remoto` «Cierre de sesión»: cerrar sesión ya no borra; bloquea el acceso local.
- Fallos de la propia 1.6.3, corregidos:
  - Datos dejó de mostrar «No configurada» sin servidor.
  - Los avisos de cuota de originales no aparecían; ahora están en el bloque que se actualiza en vivo.
- Pendientes, **también en 1.6.2** y ajenos a la app:
  - `qa-visitas-remoto` 6: tras una carga interrumpida, el Worker de la pila **local** responde «El servidor no pudo
    verificar el almacenamiento de originales».
  - `qa-visitas-remoto` 10: depende de esa foto.
  - No se modificó el backend, por la restricción de esta versión.

Pruebas existentes ajustadas porque el cambio es intencional:

- `tests/visitas-documentos.test.mjs`: el mensaje de tope ahora incluye la unidad («quedan 3 L pendientes»).
- `tools/qa-visitas-documentos.cjs`:
  - lee el cuadro de saldos;
  - abre el formulario plegable de documentos;
  - lee la ayuda plegable por su texto.
- `tools/qa-visitas.cjs` (mapa): con una sola hacienda en vista acepta «S. NN» con la hacienda en el encabezado.

**Capturas:**

- `docs/evidencias-visitas-v163/`: `pc-*` y `movil-*`. Error legible, sincronizando, sincronizado, solicitud de labor,
  entrega con resumen visible y mapa de Pansaco.
- `docs/evidencias-visitas-v163/antes-162/`: 1.6.2 en el equipo real, para comparar.

## 7. Limitaciones

- El umbral del cliente mide bytes JSON (56 KB de margen). El servidor mide bytes `jsonb`, que pueden diferir algo; el
  margen cubre la diferencia observada.
- En una visita de finca completa, las suertes **no visitadas** guardan datos esenciales, no la copia completa.
- La instantánea completa original de una visita compactada solo existe en el equipo donde se creó: entra en los
  respaldos ZIP, pero no en el servidor.
- Las fechas-hora que se escriben a mano se interpretan como hora de Managua.
- No se reescriben registros existentes; la única excepción son las visitas pendientes demasiado grandes.
