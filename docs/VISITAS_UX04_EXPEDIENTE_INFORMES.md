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
| TCH zafra anterior (Z25/26) | Σ(área activa × TCH ejecutado ≥ 0) / Σ área activa con TCH registrado. Un TCH 0 registrado entra en numerador y denominador («cero no equivale a vacío», mismo criterio que `producer.tch` en Producción); solo se excluye el vacío. | ha con dato y cobertura sobre el área activa | «Sin TCH registrado» |
| TCH estimado (Z26/27) | Σ(área de molienda × TCH `estimate.status = usable` > 0) / Σ área de molienda utilizable | ha utilizables y ha pendientes de estimado | «Sin estimado utilizable» |
| Edad ponderada | Σ(área activa × edad en meses de 30,4375 días) / Σ área activa con edad válida | cobertura | Con cobertura parcial muestra **N/D** y el valor parcial aparte; nunca lo presenta como total. |
| Sistema productivo | Por **área vigente**, con el catálogo oficial (`IRRIGATION_CATALOG`): Gravedad, Goteo, Aspersión, Mini-Aspersión, Pivote y **Ventana** → riego; Secano → secano; cualquier otro valor o vacío → **no identificado**, nunca riego. Finca: riego (solo área irrigada), secano (solo área de secano), **mixto** (ambas), no identificado (sin área clasificada). Gravedad + Ventana es riego, no mixto. Con área sin tipo, el sistema lleva «cobertura incompleta». Las suertes inactivas no deciden. El **tipo** de riego (Gravedad, Ventana…) se muestra aparte como desglose (`areaByType`). | ha y n.º de suertes por sistema; riego + secano + sin dato = área vigente | «No identificado» |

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
  - **UX04-R1:** los pendientes se calculan **por solicitud** (`requestSupply`) y luego se suman. El excedente de una
    solicitud (reservado o entregado de más) se informa aparte y **no compensa** el saldo de otra. Una solicitud sin
    cantidad determinada no anula el saldo de las demás: se listan sus identificadores y el saldo mostrado cubre solo las
    determinadas. Las reservas anuladas no cuentan.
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
  - última atención, con su tipo: solo **visitas formales** y **atenciones al productor**;
  - «Último registro» cuando la actividad más reciente es otra (hallazgo, seguimiento o fotografía). Una foto o una
    actualización nunca se presenta como fecha de atención efectiva (UX04-R1);
  - un chip de situación.
- **Código compartido:** si productor y finca comparten código, se muestra una sola vez.
- **Ausencia de registros:**
  - «Sin atención registrada» (filtro y chip) se decide por la **última atención efectiva** (`lastAttention` de
    `activitySummary`: visita formal o atención al productor), no por la existencia de registros. Una foto, un hallazgo
    o una solicitud sueltos no son atención (UX04-R3);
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
- **Fotos:** tienen una altura máxima (55 mm), sin recorte ni deformación, verticales y horizontales. En los hallazgos,
  la leyenda va junto a la imagen y caben dos por fila, en lugar de una imagen por fila con dos tercios vacíos.
- **Distribución (UX04-R1):** los títulos quedan unidos a su contenido, las filas no se parten y el pie institucional
  nunca queda solo en una página. El mapa del informe de visita se limita a 105 mm. La letra no se redujo.
- **Hallazgos largos:** pueden continuar en la página siguiente, para evitar páginas vacías.
- **Grises:** el informe se lee en escala de grises, porque los estados también se distinguen por texto. Desde UX04-R1
  la versión en grises es **vectorial** (colores de texto, bordes y fondos en grises; solo fotos y mapa con filtro):
  conserva el texto seleccionable y pesa 543 KB en lugar de 3,6 MB rasterizados.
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

- **Pruebas unitarias:** `tests/visitas-ux04-metrics.test.mjs` tiene 36 pruebas (14 de UX04, 9 de R1, 7 de R2 y 6 de R3) y
  `tests/visitas-pdf-substance.test.mjs` 7. Cubren:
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
| Expediente largo de Pansaco | 7 (carta) | Encabezados de tabla repetidos, sin páginas vacías, fotos sin recorte. Versión en grises legible (`pag-pdf-expediente-pansaco-grises-*.jpg`). |
| Solicitud con entregas parciales | 1 | Unidades separadas y saldo por unidad. |
| Gestión del período | 2 | Filtros declarados; pendientes al día de consulta separados de la actividad. Antes de R2, la página 3 tenía solo dos filas (12 % del alto útil). |
| Visita histórica | 1 | Integridad histórica: histórico frente a vigente. Antes de R1, la página 2 contenía solo el pie. |
| Visita de Pansaco | 2 | Mapa con puntos numerados y miniatura identificada; fotos de hallazgo con leyenda al lado. |

Cada página de cada PDF (incluido el de grises) pasa por `tools/pdf-substance.cjs`; el detalle está en
`docs/evidencias-visitas-ux04/pdf-paginas.json`.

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
- **Estimados o edades incompletos:** en la generación `2026.11.22-aforo.1102` ninguna finca tiene estimado o edad
  incompletos; ese caso solo está cubierto por las pruebas unitarias.
- **Impresión:** la paginación final depende del motor de impresión del navegador. Se validó en Chromium.

## 9. Versionado

- **Visitas 1.10.0 (MINOR):** nuevas capacidades de lectura y de informe, sin cambio de modelo.
- **App Maestra 1.7.4 (PATCH):** solo cambia el manifiesto offline.

## 10. UX04-R1 — Exactitud y calidad documental

Correcciones sobre la revisión del SHA `572182c`. Las versiones candidatas no cambian: Visitas 1.10.0 y App Maestra
1.7.4. No se modificaron Producción, el Maestro, el aforo, los modelos persistentes, la sincronización ni otros módulos.

### 10.1 Paginación PDF

- **Visita histórica:** la página 2 contenía solo el pie institucional. Ahora el pie no puede quedar solo
  (`break-before: avoid`) y es más compacto; el mapa de visita se limita a 105 mm. Queda en **1 página**.
- **Informes extensos:** los títulos quedan unidos a su contenido, las filas no se parten y las fotos de hallazgo llevan
  la leyenda al lado. El expediente baja de 8 a 7 páginas y la visita de Pansaco de 3 a 2. La letra no se redujo.
- **Prueba de páginas sin contenido** (`tools/pdf-substance.cjs` y `tests/visitas-pdf-substance.test.mjs`):
  - descarta las líneas institucionales: «Negocios de Caña · CASUR», «Consulta: …», «Página n de m» y los números
    sueltos;
  - una página es sustantiva si conserva al menos 40 caracteres o una imagen de al menos 1 pulgada² impresa (el logo
    no cuenta);
  - la QA UX04 falla si cualquier página de cualquier PDF, incluido el de grises, no es sustantiva, y avisa cuando la
    última página tiene poco contenido.

### 10.2 Sistema productivo

- **Catálogo oficial** (`IRRIGATION_CATALOG`, `irrigationClass`): riego, secano o **no identificado**. Antes,
  cualquier texto distinto de «Secano» se tomaba como riego. (R1 trató Ventana como sistema propio; R2 lo corrigió:
  Ventana es riego, ver §11.)
- **Finca** (`farmSystemDetail`): solo cuentan las suertes con área vigente. Una suerte inactiva no vuelve mixta a una
  finca. Una finca sin área vigente queda como no identificada y se indica el motivo.
- **Varias suertes** (`recordSystem`): se evalúan todas las suertes del registro. El resultado es riego, secano, mixto o
  no identificado, y no depende del orden de selección.
- **Procedencia:** primero el dato histórico registrado en el hallazgo o en la instantánea de la visita. Si no existe, se
  usa el Maestro vigente y se declara: «con el dato registrado», «con el Maestro vigente (sin dato histórico)» o mixta.
  En Gestión del período, la línea de filtros dice cuántos registros se clasificaron de cada forma.

### 10.3 Conciliación con Producción

Herramienta: `tools/conciliacion-visitas-produccion.cjs`. Calcula los valores oficiales con las mismas funciones de
Producción (`CASUR_CRONO_PARTICIPATION.summary`, `currentAgeSummary`, `producer.tch`). Usa la misma generación del
Maestro y la misma fecha de consulta (15-Dic-2026, America/Managua) que Visitas, y compara 15 indicadores con tolerancia
0,005. Resultado en `docs/evidencias-visitas-ux04/conciliacion-produccion.md` y `.json`.

| Caso | Finca | Resultado |
|------|-------|-----------|
| Pansaco | 993 | 15/15 |
| Secano | NORMA LUICIA CASTRO JIMENEZ (24) | 15/15 |
| Mixta (riego y secano) | Ochomogo (1) | 15/15 |
| Con Ventana | Amayo (7) | 15/15 (R2: ver §11) |
| Semilla activa | Ochomogo (1) | 15/15 |
| Suertes inactivas | La Pradera (9) | 15/15 |
| Estimado o edad incompletos | — | No existe en la generación vigente |
| **Todas las fincas** | 100 | **100/100** |

Indicadores: área vigente, área de molienda, TCH Z25/26 y TCH estimado Z26/27 con numerador y denominador, edad
ponderada con numerador y área con edad válida, y área de riego, secano, ventana y sin sistema.

**Diferencias encontradas y su tratamiento:**

- **TCH Z25/26 con TCH 0** (fincas 38 y 6): Visitas excluía las suertes con TCH 0 registrado; Producción las incluye.
  Se alineó Visitas al criterio oficial («cero no equivale a vacío»). Antes: 93/100. Después: 100/100.
- **Numerador del estimado sin base** (5 fincas): sin área utilizable, Producción informa el numerador como N/D y Visitas como 0 t. Ambos
  significan «sin estimado utilizable» con denominador 0. La herramienta los trata como equivalentes y lo anota. No es
  una diferencia de cálculo.

### 10.4 Solicitudes y actividad

- **Solicitudes** (`supplyByConcept`): los saldos se calculan por solicitud y se suman. Un excedente o una cantidad no
  determinada no ocultan el saldo pendiente de otra solicitud (ver 2.4). Hay pruebas con varias solicitudes del mismo
  insumo y unidad, reservas anuladas y entregas parciales.
- **«Última atención» y «Último registro»** (`activitySummary`): «Última atención» solo considera visitas formales y
  atenciones al productor. La actividad más reciente de cualquier tipo, incluidas fotos y actualizaciones, se muestra
  como «Último registro».

### 10.5 Validación R1

- **Pruebas unitarias:** 308/308 (`node --test tests/*.test.mjs`).
- **QA UX04:** 50/50 controles en 390, 768 y 1536, PDF y JavaScript. Capturas y PDF regenerados en
  `docs/evidencias-visitas-ux04/`.
- **Regresiones y Release Gate:** detalle en la descripción del PR.

## 11. UX04-R2 — Clasificación agronómica y PDF

Versiones candidatas sin cambio: Visitas 1.10.0 y App Maestra 1.7.4. No se modificaron Producción, el Maestro, el aforo
ni otros módulos.

### 11.1 Riego y secano

- **Corrección:** R1 trataba Ventana como un sistema independiente, de modo que Amayo (código 7) aparecía como «Ventana»
  y Gravedad + Ventana como «mixto». En Producción, Amayo tiene riego dominante Ventana, 31,64 ha de riego y 0 ha de
  secano. Ahora Ventana es riego, igual que Gravedad, Goteo, Aspersión, Mini-Aspersión y Pivote.
- **Sistema de la finca por área vigente** (`farmSystemDetail`): riego si solo hay área irrigada, secano si solo hay área
  de secano, mixto si hay de ambas, no identificado si no hay área clasificada. Devuelve `areaRiego`, `areaSecano`,
  `areaSinDato` y `coverage`. Con área sin tipo, el encabezado dice «Riego (cobertura incompleta: X ha sin tipo de
  riego)».
- **Tipo frente a sistema:** el desglose por tipo (`areaByType`, `typeBreakdown`) aparece en el indicador «Área de
  riego», por ejemplo «Gravedad 10 ha, Ventana 4 ha». No es un sistema productivo: desaparecen el indicador «Área de
  ventana» y la opción «Ventana» de los filtros.
- **Filtro del informe gerencial y registros con varias suertes:** las opciones son riego, secano, mixto y no
  identificado. Un hallazgo sobre suertes de Gravedad y Ventana es riego, en cualquier orden.
- **Pruebas** (`tests/visitas-ux04-metrics.test.mjs`, R2.1–R2.6 y una de varias suertes y filtro):
  1. Solo Ventana = Riego.
  2. Gravedad + Ventana = Riego.
  3. Gravedad + Secano = Mixto.
  4. Riego + área desconocida = Riego con cobertura incompleta.
  5. Solo Secano = Secano.
  6. Sistema completamente desconocido = No identificado.

### 11.2 Conciliación independiente con Producción

La conciliación de R1 reclasificaba los tipos de riego con la misma regla en ambos lados, así que no validaba el
sistema de forma independiente. Ahora `tools/conciliacion-visitas-produccion.cjs` compara contra los **campos oficiales
del productor** en Producción (`areaRiego`, `areaSecano` y `areaSinDatoRiego`, calculados por `casur-enhancements.js`), sin
clasificar nada en la herramienta. El sistema esperado se deriva solo de esas áreas.

Controles adicionales por finca:

- riego, secano y sin dato frente a los campos oficiales;
- riego + secano + sin dato = área vigente, en cada lado;
- sistema productivo esperado frente al de Visitas;
- desglose por tipo de riego, informativo y separado.

| Caso | Finca | Riego dominante | Áreas oficiales (riego / secano / sin dato) | Sistema | Resultado |
|------|-------|-----------------|---------------------------------------------|---------|-----------|
| Ventana | Amayo (7) | Ventana | 31,64 / 0 / 0 | Riego | 18/18 |
| Otro riego + Ventana | San Fernandito (15) | Ventana (Goteo 18,95 + Ventana 56,15 ha) | 75,10 / 0 / 0 | Riego (no mixto) | 18/18 |
| Pansaco | 993 | Gravedad | 368,44 / 0 / 0 | Riego | 18/18 |
| Mixta | Ochomogo (1) | Secano | 142,28 / 137,37 / 0 | Mixto | 18/18 |
| Secano | NORMA LUICIA CASTRO JIMENEZ (24) | Secano | 0 / 8,2 / 0 | Secano | 18/18 |
| **Todas las fincas** | 100 | | | | **100/100** |

En las 100 fincas, `areaRiego + areaSecano + areaSinDatoRiego` coincide con el área vigente. Todos los tipos de la
generación vigente están en el catálogo (Secano, Aspersion, Gravedad, Ventana, Goteo, Pivote y Mini-Aspersion).
Producción cuenta como riego cualquier texto no vacío distinto de Secano; Visitas deja como no identificado un valor
fuera del catálogo. Hoy no existe ninguno, por lo que no hay diferencia. Si aparece, la conciliación lo mostrará como
discrepancia en el área sin dato.

### 11.3 Gestión del período y detector de uso visual

- **PDF:** la página 3 tenía solo dos filas de compromisos (12 % del alto útil). Se ganó espacio sin reducir la letra ni
  quitar información:
  - los indicadores de conteo van en 5 columnas al imprimir (2 filas en lugar de 3);
  - las fechas no se parten («11-Dic-» / «2026» duplicaba la altura de las filas);
  - las filas de la situación agronómica ocupan una línea.

  Gestión del período queda en **2 páginas** (97 % y 69 % de uso).
- **Detector** (`tools/pdf-substance.cjs`):
  - rasteriza cada página en grises a 30 ppp y mide hasta dónde llega la tinta dentro del alto útil (`fill`);
  - `underusedPage` marca la **última** página de un documento de varias páginas con menos del 30 % de uso y sin imagen
    de contenido;
  - las páginas intermedias, los documentos de una página y las páginas finales con mapa o fotografía no se marcan, así
    que no hay falsos positivos por mapas o fotos;
  - la QA UX04 ahora **falla** ante una última página subutilizada (antes solo avisaba);
  - pruebas en `tests/visitas-pdf-substance.test.mjs`.

## 12. UX04-R3 — Filtro «Sin atención registrada»

- **Problema:** en `views-dossier.js` el filtro `sin-atencion` del catálogo evaluaba `records`, la cantidad de
  registros de cualquier tipo. Una hacienda con solo una foto, un hallazgo de campo o una solicitud suelta quedaba
  fuera del filtro, como si hubiera sido atendida. Además, si los datos locales no se podían leer, todas las haciendas
  aparecían como «sin atención».
- **Corrección** (`dossier-metrics.js`):
  - `matchesSituation(stats, situation, {available})` decide el filtro. «Sin atención» = sin `lastAttention`, la última
    visita formal o atención al productor según `activitySummary`. «Con registros» sigue contando cualquier registro.
  - `producerStatus` usa el mismo criterio para el chip: los vencidos y pendientes reales tienen prioridad; luego, sin
    `lastAttention`, «Sin atención registrada»; con atención, «Sin pendientes».
- **Datos locales inaccesibles ≠ ausencia de atención:** con un error de lectura el estado es «Sin registros
  disponibles». Ningún filtro de situación devuelve haciendas, y el contador explica que no se puede determinar la
  situación («no significa “sin atención”»). Sin filtro de situación, el catálogo se sigue mostrando.
- **Texto:** la nota del catálogo aclara que una foto, un hallazgo o una solicitud sueltos no cuentan como atención.
- **Pruebas:**
  - unitarias (`tests/visitas-ux04-metrics.test.mjs`, R3): fotografía sola, hallazgo solo y solicitud suelta (sin
    atención), visita formal (atención; una foto posterior no cambia la fecha de atención), atención registrada, error
    de lectura local, y pendientes con prioridad en el chip;
  - QA UX04: la finca de secano, con solo un hallazgo de campo, aparece en «Sin atención registrada» con su «Último
    registro», y Pansaco, que tiene visita formal, no aparece.
- El error de lectura local se cubre con pruebas unitarias de la función pura. La QA no simula un IndexedDB
  ilegible, para no tocar la persistencia.

