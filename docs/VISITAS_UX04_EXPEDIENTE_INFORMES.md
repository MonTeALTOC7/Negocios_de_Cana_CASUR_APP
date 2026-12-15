# Visitas UX04 — Expediente técnico e informes gerenciales

- **Versión propuesta:** Visitas de Campo **1.10.0** (MINOR) y App Maestra **1.7.4** (PATCH, solo el manifiesto
  offline).
- **Base:** `main` `0370956f47d2f9610e1d671f226ccf81872764a5`: App Maestra 1.7.3 y Visitas 1.9.0, publicadas mediante el
  PR #82 (Pages 49441245134).
- **Rama:** `claude/visitas-ux04-expediente-informes`. El merge queda sujeto a autorización.
- **Alcance:** presentación, cálculo de lectura e informes.
  - No cambia: modelos persistentes, IndexedDB (`casur-visitas` v5), sincronización, borradores, recuperación
    fotográfica, SQL, Supabase, Worker, Maestro Central, aforo del 12-Oct-2026, geometrías oficiales, Control de
    Tarjetas ni otros módulos.
  - La sincronización documental remota sigue desactivada.
  - El indicador de entorno de desarrollo sigue visible.
  - Presupuesto: US$0. El PDF se genera con la impresión del navegador; no hay servicios pagos ni remotos.
- **Se conservan** UX01, UX02 y UX03: tokens, iconografía agronómica, mapas, etiquetas, galerías y rutas.

## 1. Arquitectura

No se creó ningún módulo de interfaz nuevo. Se reutilizan las piezas existentes:

| Pieza | Cambio |
|-------|--------|
| `js/dossier-metrics.js` (nuevo, puro) | Indicadores del expediente y de la gestión del período. No tiene interfaz ni almacenamiento: es la única fuente que comparten la pantalla, los informes y las pruebas. |
| `js/views-dossier.js` | Catálogo de productores y expediente técnico. |
| `js/views-more.js` | Centro de informes y barras de filtros de los informes. |
| `js/reports.js` | Informes del expediente, del período y de la visita (integridad histórica), y fotos con la miniatura identificada. |
| `js/report-engine.js` | Nueva opción `detail` (resumido o detallado). Las opciones anteriores no cambian. |
| `js/labels.js` | Contraste del punto GPS en el minimapa. |
| `css/visitas.css` | Estilos UX04 e impresión en carta. |
| `rules.js`, `snapshot.js`, `catalog.js`, `agro.js`, `components.js` | Sin cambios. Se usan `R.indicators`, `R.isOverdue`, `R.isRealPending`, `cropCycle` y `farmMapSvg`. |

## 2. Matriz de indicadores y fórmulas

### 2.1 Indicadores agronómicos (Maestro vigente, solo lectura)

Siguen los criterios oficiales del Cronológico (`docs/CRONOLOGICO_PARTICIPACION_OPERATIVA.md` y
`docs/QA_PR45_KPI_GENERALES.md`). Nunca se usan promedios simples ni se inventan o extrapolan valores. Cada indicador
muestra su denominador y su cobertura.

| Indicador | Fórmula | Denominador mostrado | Sin dato |
|-----------|---------|----------------------|----------|
| Área vigente | Σ área de las suertes con `state.participatesCurrentArea` | n.º de suertes activas | — |
| Suertes | Suertes presentes en el Maestro (`presence ≠ absent`) | activas / totales | — |
| TCH zafra anterior (Z25/26) | Σ(área activa × TCH ejecutado > 0) / Σ área activa con TCH ejecutado > 0 | ha con dato y cobertura sobre el área activa | «Sin TCH registrado» |
| TCH estimado (Z26/27) | Σ(área de molienda × TCH `estimate.status = usable` > 0) / Σ área de molienda utilizable | ha utilizables y ha pendientes de estimado | «Sin estimado utilizable» |
| Edad ponderada | Σ(área activa × edad en meses de 30,4375 días) / Σ área activa con edad válida | cobertura | Con cobertura parcial muestra **N/D** y el valor parcial aparte; nunca lo presenta como total. |
| Riego / secano | Área activa por clase: «Secano» → secano; Gravedad, Goteo, Aspersión, Ventana, Pivote y Mini-aspersión → riego. Si hay ambas clases, la finca es **mixta**; si falta el tipo, **no identificado**. | ha y n.º de suertes por clase | «No identificado» |

**Fechas distintas:** la nota del expediente separa la **generación** del Maestro (por ejemplo `2026.11.22-aforo.1102`,
generada el 22-Nov-2026) del **aforo** del 12-Oct-2026, que origina el TCH estimado.

**Pansaco (993), con el Maestro vigente:** 368,44 ha vigentes, 49 suertes, todas de riego por gravedad. TCH Z25/26
66,2 y TCH estimado Z26/27 48,6, cada uno con su denominador. Edad ponderada 11,2 meses.

### 2.2 Gestión técnica del período

`gestionKpis` reutiliza `R.indicators`, el mismo motor de los informes del período, con el día civil de Managua. Cada
indicador lleva la lista de registros que lo componen. Así el detalle, el informe y la exportación muestran exactamente
los mismos registros, y `parity` comprueba la igualdad con `R.indicators`.

| Indicador | Criterio | Fecha usada |
|-----------|----------|-------------|
| Visitas formales | Visitas iniciadas en el período | `startedAt` |
| Atenciones | Atenciones al productor, de campo y de otro medio | `attendedAt` o `createdAt` |
| Hallazgos | Hallazgos de visita y de campo | `observedAt` |
| Evidencias | Fotografías | `takenAt` o `addedAt` |
| Recomendaciones emitidas | Recomendaciones creadas | `createdAt` |
| Recomendaciones ejecutadas | Su historial alcanzó *Ejecutada* o *Verificada* en el período. Una verificada también cuenta como ejecutada, una sola vez. | `history[].at` |
| Recomendaciones verificadas | Su historial alcanzó *Verificada* en el período | `history[].at` |
| Solicitudes | Solicitudes recibidas | `createdAt` |
| Compromisos acordados | Compromisos creados | `createdAt` |
| Seguimientos programados | Planes activados o reprogramados en el período, uno por registro | `followup.history[].at` |
| **Al día de consulta:** vencidos reales | `R.isOverdue`: solo obligaciones con fecha comprometida vencida | hoy |
| **Al día de consulta:** compromisos y seguimientos vigentes | `R.isRealPending` | hoy |
| **Al día de consulta:** hallazgos sin cierre | Hallazgos no finales. Se muestran como **informativos**: un hallazgo sin cierre no es una obligación. | hoy |

- **Actividad del período ≠ pendientes.** Los pendientes se calculan al día de consulta. El historial no permite
  reconstruir con certeza el estado pasado de los pendientes, y la pantalla y el informe lo dicen.
- **Sin doble conteo.** Por ejemplo, la verificada cuenta una vez como ejecutada, y los planes cuentan una vez por
  registro.
- **No es productividad.** La actividad del técnico no se presenta como productividad agrícola, y no hay rankings de
  productores por conteos.

### 2.3 Situación agronómica

Agrupa los hallazgos por familia y categoría UX03 y muestra, para cada categoría:

- n.º de hallazgos;
- recurrencia, como fechas distintas de observación;
- suertes identificadas;
- hallazgos de finca completa, en su propia columna;
- severidad registrada;
- última observación;
- recomendaciones relacionadas y su estado;
- sistema productivo de la suerte (riego, secano, mixto o no identificado).

No hay porcentajes de incidencia, área afectada ni pérdida de TCH. Un hallazgo de finca completa no se atribuye a cada
suerte.

### 2.4 Solicitudes, insumos y estados de gestión

- **Insumos** (`supplyByConcept`): agrupa por concepto **y unidad**: solicitado, reservado, entregado, por reservar, por
  entregar y saldo. Nunca suma unidades distintas; por ejemplo, Urea 20 qq y Urea 50 kg quedan en filas separadas. Se
  conservan las entregas parciales y los documentos.
- **Estados de gestión** (`managementStates`), cada uno por separado:
  - recomendación emitida, ejecutada y verificada;
  - solicitud gestionada;
  - insumo entregado;
  - compromiso cumplido o abierto.
- **Seguimiento:** es opcional y no se cuenta como faltante, salvo en los compromisos acordados.

## 3. Pantallas

### 3.1 Catálogo de productores

- **Búsqueda:** por nombre o código.
- **Filtros:**
  - zona;
  - tenencia (los filtros previos se conservan);
  - sistema productivo;
  - situación de gestión: con vencidos, con pendientes, al día, sin atención registrada o sin datos disponibles.
- **Cada fila muestra:**
  - hacienda y «Cód. X»;
  - zona;
  - sistema productivo;
  - última atención, con su tipo;
  - un chip de situación.
- **Código compartido:** si productor y finca comparten código, se muestra una sola vez.
- **Ausencia de registros:**
  - «Sin atención registrada» no indica incumplimiento;
  - «Sin datos disponibles» significa que el Maestro aún no cargó;
  - el dato faltante no es incumplimiento.

### 3.2 Expediente técnico

**Encabezado**

- Identidad, «Cód.», zona, tenencia y sistema productivo.
- Acciones: registrar, mapa e informe.

**Pestañas**

| Pestaña | Contenido |
|---------|-----------|
| Resumen | Indicadores agronómicos, gestión del período, pendientes al día de consulta, situación agronómica, agenda y última visita. |
| Suertes | Búsqueda y filtros, y lista con su ficha. |
| Cronología | Cronología integral filtrable. |
| Seguimiento | Estados de gestión y tablero de seguimiento. |
| Solicitudes | Pestaña nueva: se evaluó y se incorporó porque concentra la gestión de insumos que antes estaba dispersa. |
| Evidencias | Galerías por suerte. |

**Indicadores y gestión (Resumen)**

- Período: 7 días, 30 días, fechas personalizadas o todo el historial. Queda en la URL (`?p=&desde=&hasta=`) y pasa al
  informe.
- Cada indicador es un botón que abre la lista de sus registros, con enlace al registro original.

**Suertes**

- Búsqueda por número, código o variedad.
- Filtros: estado productivo, riego o secano, planta o soca, y con hallazgos.
- Orden: n.º de suerte, mayor área, mayor edad, más cortes, mayor TCH de la zafra anterior o mayor TCH estimado.
  Las suertes sin el dato van al final; nunca se les inventa un valor.
- Cada fila muestra área, variedad, edad, corte, riego, y el TCH histórico y estimado.
- Se conservan la ficha, el mapa y los registros de cada suerte.

**Cronología integral**

- **Tipos:**
  - visita, hallazgo, cambio de estado, verificación y actualización;
  - recomendación, solicitud, compromiso y atención;
  - reserva y entrega;
  - seguimiento;
  - evidencia, agrupada por origen, día y suerte.
- **Fechas:** de ocurrencia, de registro y de actualización.
- **Filtros:** suerte (incluida «Finca completa»), tipo, categoría y período.
- **Cada evento** enlaza a su registro original.
- **Sin duplicados:** las notas automáticas de reserva o entrega del historial de seguimiento no se repiten, porque
  la reserva y la entrega ya son eventos propios.
- **Sin etapas inventadas.**

**Solicitudes**

- Insumos por concepto y unidad.
- Lista de solicitudes con reservas, entregas parciales y documentos.

**Evidencias**

- Indica cuándo solo existe la miniatura porque el original no está en este teléfono.

### 3.3 Centro de informes

Se organiza en cuatro grupos, en una cuadrícula de 2×2 en escritorio:

| Grupo | Contenido |
|-------|-----------|
| Informes técnicos | Expediente con búsqueda, visita y ficha de suerte. |
| Informes gerenciales | Gestión del período y técnico. |
| Gestión y solicitudes | Solicitudes y atenciones recientes. |
| Evidencias | Fotografías y anexos. |

- **Exportaciones:** se conservan Excel, GeoJSON y el ZIP de respaldo, con una nota de su alcance.
- **Rutas:** no se eliminó ninguna. El período elegido pasa a cada informe.

### 3.4 Informes

**Encabezado común:** CASUR · Negocios de Caña, título, alcance y fecha de consulta. Cada informe tiene solo sus
secciones pertinentes.

**Expediente del productor**

- Contenido:
  - datos del Maestro vigente;
  - gestión del período;
  - pendientes al día de consulta;
  - mapa con norte, escala, leyenda y puntos GPS numerados verificables;
  - situación agronómica y suertes;
  - hallazgos, recomendaciones, solicitudes, compromisos y atenciones;
  - insumos y entregas;
  - visitas;
  - cronología integral.
- Modo **resumido** o **detallado**, desde el motor de informes.

**Gestión del período**

- Filtros: período, zona, productor o hacienda, suerte, sistema, categoría, tipo y estado.
- Una línea «Filtros:» declara el alcance aplicado.
- Usa los mismos indicadores que el expediente.

**Visita**

- Tabla «Suertes visitadas · dato registrado en la visita».
- Nueva sección **Integridad histórica**: calidad de la instantánea y la tabla *Histórico (visita)* frente a *Vigente
  (Maestro actual)*.

**Sin conclusiones automáticas:** ningún informe emite conclusiones agronómicas automáticas.

## 4. Integridad histórica

- **Fuente de cada dato:** el informe de una visita muestra el dato **registrado en la visita**, de su instantánea, y
  aparte el **vigente** del Maestro actual.
- **Diferencias:** se comparan variedad, área, tipo de riego, corte, fecha de siembra y último corte. Un valor histórico
  nunca se reemplaza en silencio.
- **Calidad de la instantánea** (`snapshotQuality`):
  - *ausente*;
  - *truncada*;
  - *compactada*: las suertes no visitadas se resumieron;
  - *compacta*;
  - *completa*.
- **Formato:** el de almacenamiento de las instantáneas no cambió.

## 5. Mapas y fotografías

- **Mapas:**
  - se reutiliza `farmMapSvg` con norte, escala, leyenda y puntos GPS numerados;
  - solo se numeran los GPS verificables; nunca se usa un centroide como posición de captura;
  - la geometría es siempre la vigente, y el informe histórico lo aclara.
- **Fotografías:**
  - el antes/después aparece solo con pares reales hallazgo–seguimiento;
  - las fotos se ven sin deformar, verticales y horizontales;
  - no hay descarga masiva nueva;
  - cuando falta el original se muestra la miniatura, con la leyenda «Se muestra la miniatura: el original no está en
    este teléfono».
- **Minimapa de la etiqueta:** el punto GPS lleva un halo petróleo oscuro, un anillo blanco y un núcleo rojo o ámbar,
  que contrasta con la suerte resaltada en amarillo.

## 6. Exportación e impresión

- **Página:** `@page` en carta con márgenes de 13/12/15 mm.
- **Tablas:**
  - los encabezados se repiten en cada página (`thead`);
  - las filas no se parten;
  - en escritorio, de 700 px en adelante, las tablas ocupan el ancho completo.
- **Fotos:** tienen una altura máxima, sin recorte ni deformación, verticales y horizontales.
- **Hallazgos largos:** pueden continuar en la página siguiente, para evitar páginas vacías.
- **Grises:** el informe se lee en escala de grises, porque los estados también se distinguen por texto.
- **Sin servicios:** el PDF se genera con «Imprimir» del navegador, sin servicios remotos ni pagos.
- **Alcance:** el Excel y el GeoJSON se conservan y declaran su alcance.

## 7. Validación

### 7.1 Datos de prueba (`tools/qa-visitas-ux04.cjs`)

| Caso | Contenido |
|------|-----------|
| Pansaco | Visita formal con tres suertes, hallazgos de suerte y de finca completa, y 16 hallazgos de campo para alargar el expediente. |
| Recomendaciones | Una ejecutada y verificada, y otra sin seguimiento. |
| Seguimiento y compromisos | Un seguimiento programado sobre un hallazgo de finca completa y un compromiso vencido. |
| Atenciones | Una telefónica y una general sin finca. |
| Solicitud | Urea 20 qq + Urea 50 kg + aplicación aérea de 12,5 ha; reserva RS-1001 (15 qq, 12,5 ha); entregas parciales de 6 y 4 qq. |
| Visita histórica | Instantánea del Maestro `2026.04.01-qa.histórica`, con una variedad distinta de la vigente. |
| Fotografías | Una vertical, una horizontal, y una sin original (solo miniatura) y sin GPS. |
| Otras fincas | Una finca de secano con un hallazgo y un productor sin registros. |

### 7.2 Resultados

- **Pruebas unitarias:** `tests/visitas-ux04-metrics.test.mjs` tiene 14 pruebas. Cubren:
  - ponderación, área pendiente, edad parcial y suertes inactivas;
  - paridad de 7 días, 30 días y todo;
  - situación agronómica, eventos e insumos (qq, kg y ha);
  - estado del catálogo y calidad de la instantánea;
  - `scopeFilter`, y que `R.indicators` no cambia.
- **QA UX04:** 16 controles por ancho, en móvil (390), tableta (768) y escritorio (1536), más PDF y errores de
  JavaScript. Resultado en `docs/evidencias-visitas-ux04/resultados-qa-ux04.json`.
- **Regresiones y Release Gate:** detalle en la descripción del PR.

### 7.3 Muestras PDF (`docs/evidencias-visitas-ux04/pdf/`)

| PDF | Páginas | Revisión visual |
|-----|---------|-----------------|
| Expediente largo de Pansaco | 8 (carta) | Encabezados de tabla repetidos, sin páginas vacías, fotos sin recorte. Versión en grises legible (`pag-pdf-expediente-pansaco-grises-*.jpg`). |
| Solicitud con entregas parciales | 1 | Unidades separadas y saldo por unidad. |
| Gestión del período | 3 | Filtros declarados; pendientes al día de consulta separados de la actividad. |
| Visita histórica | 2 | Integridad histórica: histórico frente a vigente. |
| Visita de Pansaco | 3 | Mapa con puntos numerados y miniatura identificada. |

### 7.4 Capturas

En `docs/evidencias-visitas-ux04/capturas/`:

- composiciones *antes* (`main` 0370956) y *después* para móvil 390 y escritorio 1536;
- solo *después* para tableta 768 y para la pestaña Solicitudes, que no existía.

## 8. Limitaciones

- **Pendientes de fechas pasadas:** no se reconstruyen. El historial de estados no guarda todas las transiciones de
  fecha comprometida; por eso los pendientes se informan **al día de consulta** y se dice explícitamente.
- **Geometría:** el mapa usa la geometría vigente. No se guarda una geometría histórica por visita, y el formato de
  almacenamiento no se cambió.
- **Fotos sin original en el teléfono:** el informe usa la miniatura y lo indica; no descarga originales remotos.
- **Edad ponderada:** con cobertura parcial se muestra N/D. El valor parcial queda disponible con su cobertura.
- **Fotos grandes en grises:** al imprimir en escala de grises con muchas fotos, el tamaño del PDF depende del
  navegador.
- **Impresión:** la paginación final depende del motor de impresión del navegador. Se validó en Chromium.

## 9. Versionado

- **Visitas 1.10.0 (MINOR):** nuevas capacidades de lectura y de informe, sin cambio de modelo.
- **App Maestra 1.7.4 (PATCH):** solo cambia el manifiesto offline.
