# Visitas de Campo 1.5.1: ajustes de consolidación funcional

Actualizado: 10-Dic-2026 · Visitas 1.5.1 · App Maestra 1.7.0 (candidata, sin publicar). Parte de 1.5.0
(`8f70ee2`, PR #79). Sin cambios de backend, de datos oficiales, del aforo del 12-Oct-2026 ni de otros módulos.

## 1. Soportes documentales: dónde está cada documento

La tarjeta «Soportes documentales» muestra indicadores compactos:

| Indicador | Significado |
|-----------|-------------|
| Disponible en este equipo (n de m) | Hay una copia en la app, el original en la carpeta local o una miniatura. Sin documentos no se muestra |
| Sincronización documental no habilitada | Los documentos **no** viajan al servidor (`DOC_SYNC.enabled = false`) |
| En respaldo ZIP (n de m) | Documentos cuya copia viaja dentro del respaldo ZIP |
| Original en carpeta local (n) | Documentos cuyo original vive en la carpeta elegida |

- Cada documento lleva sus etiquetas: «En este equipo», «ZIP», «ZIP: solo ficha», «Carpeta» y «Sin sincronización
  documental». «ZIP: solo ficha» significa que el original está solo en la carpeta local: el respaldo lleva la ficha
  del documento, no el archivo.
- La sincronización de **datos del registro** se rotula aparte: «Datos del registro: …» en la ficha del seguimiento y
  «Datos de la solicitud» en la tarjeta de reservas. Así no se confunde con la documental.
- Preparación para la sincronización documental real (`documents.js`):
  - `DOC_SYNC`, `DOC_SYNC_LABELS`, `docStatus(doc)` y `docsSummary(docs)`.
  - Al habilitarla, el estado de cada documento se lee de `doc.remote.state`: `pendiente`, `sincronizado` o `error`.
  - **No se aplicó la propuesta documental** en Supabase ni en el Worker.

## 2. Informes

Todos los informes anteriores se conservan. Novedades:

- **Expediente del productor desde Informes.** Una tarjeta con búsqueda por productor, finca o código de suerte. Usa la
  misma búsqueda del Maestro. Sin texto, muestra los productores con registros recientes. Abre `#/informe/productor/CÓDIGO`.
- **Evidencias con filtros en cascada opcionales.** Período, zona, productor, finca, suerte y tema.
  - Cada nivel ofrece solo las opciones posibles según los niveles anteriores.
  - Los filtros quedan en la URL (`#/informe/evidencias/DESDE_HASTA?productor=7&tema=cat:plagas`) y sobreviven a la
    recarga.
  - «Quitar filtros» vuelve al conjunto completo, y el encabezado del informe lista los filtros aplicados.
  - El tema es la categoría de la foto o del hallazgo. Si no hay ninguna, es el tipo de seguimiento; si tampoco, «Sin tema».
  - La barra de filtros no se imprime.
- **Agenda de seguimiento con cuatro modos** (`#/informe/pendientes/MODO_DESDE_HASTA`; la ruta anterior
  `pendientes/todo` sigue funcionando):
  - **Todos los pendientes reales.** Compromisos acordados y seguimientos activados.
  - **Pendientes vencidos.**
  - **Seguimientos del período.** Los vencidos con fecha anterior al período **no se ocultan**: aparecen en la sección
    «Vencidos con fecha anterior al período».
  - **Sin fecha programada.**
  - La lógica es pura (`rules.js` → `agendaSelect`) y parte siempre de `agenda()`. No crea pendientes: una
    recomendación sin seguimiento activado no aparece en ningún modo.

## 3. Productos documentales individuales

Todos usan el motor común (`report-engine.js` + `reports.js`), con opciones de color o gris y la impresión a PDF.

| Producto | Dónde se genera | Ruta |
|----------|-----------------|------|
| Evidencia de campo | Ficha de la foto → «Informe» | `#/informe/evidencia/ID` |
| Reporte de hallazgo técnico | Ficha del hallazgo (ya existía) | `#/informe/hallazgo/ID` |
| Informe de visita técnica | Ficha de la visita (ya existía) | `#/informe/visita/ID` |
| Informe de atención al productor | Ficha de la atención → «Informe de atención» | `#/informe/atencion/ID` |
| Reporte de solicitud | Ficha de la solicitud → «Informe de solicitud» | `#/informe/solicitud/ID` |
| Ficha de seguimiento técnico | Ficha del hallazgo o del seguimiento vinculado → «Ficha de seguimiento» | Imagen PNG |

Detalle de algunos productos:

- **Evidencia de campo:** la foto etiquetada con la variante elegida, los datos clave y el SHA-256 del original cuando
  existe.
- **Solicitud:**
  - Conceptos con su origen: Catálogo SIAGRI o manual.
  - Cantidades y unidades: solicitado, reservado y entregado.
  - Reservas SIAGRI con sus totales, entregas parciales y anuladas.
  - Referencias documentales con almacenamiento y SHA-256, fotos y cronología.

Expediente, Gestión del período, Agenda y Evidencias consolidadas siguen en Informes.

## 4. QA

| Prueba | Resultado |
|--------|-----------|
| Pruebas unitarias (`node --test tests/*.test.mjs`) | 220/220, de ellas 9 nuevas en `tests/visitas-consolidacion.test.mjs` |
| `tools/qa-visitas-consolidacion.cjs` (nueva) | 13/13 |
| Regresiones E2E: base, evidencias, solicitudes, etiquetas, informes, documentos, migración, remoto, sync, update | Ver el cuerpo del PR #79 |

Las capturas curadas están en `docs/evidencias-visitas-v15/` con el prefijo `v151-`.
