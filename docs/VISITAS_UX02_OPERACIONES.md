# Visitas UX02: formularios y operaciones de campo (Visitas 1.8.0)

Rama `claude/visitas-ux02-operaciones`, creada desde `main` `8f8e856` (App Maestra 1.7.1 · Visitas 1.7.0, UX01 publicado).

El alcance es solo presentación y organización. No cambian:
- los modelos de datos, IndexedDB, la sincronización, las fotografías ni los respaldos;
- SQL, el Worker ni la infraestructura;
- los cálculos de saldos, las unidades ni los vínculos entre registros.

Tampoco se tocan otros módulos, el Maestro Central, el aforo ni Control de Tarjetas. No se activa la sincronización
documental remota. El indicador de entorno de pruebas sigue siempre visible.

## 1. Alcance

| Área | Cambio |
|------|--------|
| **A. Registrar** | Seis operaciones con icono y color propios (`data-op`): evidencia rápida (petróleo, rellena), hallazgo (verde), visita formal (azul), solicitud (terracota), atención (violeta) y seguimiento (ocre). Cada una abre su destino directo, sin pasos adicionales. Hay 2 columnas en el teléfono, 3 en tableta y 6 en escritorio ancho. |
| **B. Contexto agronómico** | Nuevo bloque reutilizable `agroContextHtml` (`components.js`, `[data-agro-ctx]`). Muestra productor y hacienda, código de finca, suerte(s), área, variedad, edad, número de corte y sistema de riego. Solo aparece lo disponible. Con una suerte se ve una ficha de datos; con varias, una fila por suerte. Una etiqueta indica si el dato es **vigente** («Maestro al dd») o **histórico** («Histórico · Maestro al dd»), según la fecha del registro. Lee el Maestro con las funciones existentes (`agroCard`, `ageLabel`), sin recalcular ni escribir nada. |
| **C. Visita formal** | **Nueva visita:** las suertes se eligen con tarjetas que muestran área, variedad y edad del Maestro, con un contador de seleccionadas. **Ficha:** secciones separadas (`data-vsec`): información general, observaciones, hallazgos, recomendaciones, solicitudes y seguimientos, y evidencias. Una barra de acciones (Hallazgo, Recomendación, Solicitud, Compromiso, Atención y Finalizar o Reabrir) queda fija al desplazarse en escritorio; en el teléfono es una cuadrícula completa de 3×2. La observación general conserva su guardado manual. No hay pasos obligatorios. |
| **D. Hallazgos y recomendaciones** | El formulario de hallazgo se organiza en tres secciones: observación, diagnóstico y recomendación. Conserva el registro sin visita y el guardado automático. La ficha separa «Recomendaciones, solicitudes y compromisos» de «Estado del hallazgo y cronología». Hay etiquetas de tipo (`kindTag`) para observación, recomendación, compromiso, solicitud y atención. La recomendación lleva siempre la nota «Emitida no significa que se haya implementado». Su estado se llama **Estado de ejecución**, y el seguimiento y la verificación siguen siendo opcionales. |
| **E. Solicitudes** | El formulario tiene secciones Suertes, Conceptos y Detalle, con un contador de conceptos, una nota de unidades («cada concepto conserva su unidad; no se suman unidades distintas») y un botón ancho «Agregar otro concepto». La ficha reutiliza el resumen de saldos existente (Solicitado, Reservado, Entregado, Por reservar, Por entregar y Saldo), las reservas SIAGRI compactas, las entregas parciales y los soportes. En el formulario de entrega, el resumen de cantidades sigue visible y fijo mientras se registra. |
| **F. Atención** | El medio se elige con botones con icono (Campo, Oficina, Teléfono, WhatsApp, Reunión y Otro, con `aria-checked`). Las secciones son «Medio y fecha» y «Asunto», con el contexto agronómico de la finca. La atención general sin finca sigue disponible y se indica de forma explícita. |
| **G. Seguimientos** | Una cabecera por tipo muestra la etiqueta, el título y el estado con su nombre propio (Estado de ejecución, de la solicitud, del compromiso o del hallazgo). Un bloque de fechas (`[data-fu-dates]`) reúne: registrada, fecha de atención, fecha del compromiso (en rojo si está vencida), requerida por el productor, seguimiento programado y última actualización. Las filas de seguimiento muestran la etiqueta de tipo. |
| **Refinamientos UX01** | **Cabecera móvil:** el título ya no se trunca (el subtítulo y los textos de GPS y menú se ocultan visualmente por debajo de 560 px). **Búsqueda:** etiqueta compacta en el teléfono, «Hacienda, productor o suerte». **Indicadores:** dos columnas por debajo de 420 px, sin cortar palabras. **Formularios:** controles de al menos 44 px. **Filas de seguimiento:** la columna lateral ya no se monta sobre el título. El indicador «Solicitudes recibidas» usa la familia solicitud. |

Toda la paleta sale de los tokens Petróleo CASUR. Solo se añaden `--act-solicitud`, `--act-atencion`,
`--act-recomendacion` y `--act-compromiso`. No hay degradados ni sombras decorativas.

## 2. Funciones conservadas

- **Guardado:** sigue el guardado automático del hallazgo y el guardado manual de la observación general de la visita,
  las solicitudes, las atenciones y las entregas. También sigue la protección de borradores.
- **Selectores, eventos y funciones:** se conservan todos los existentes, como `data-f`, `data-rec`, `data-add-rec`,
  `data-gal`, `data-save-general`, `data-close`, `data-add-item`, `data-del-add` y `data-medium`.
- **Contexto:** la navegación, el contexto de finca seleccionado y la operación offline funcionan igual.
- **Datos:** no cambian la sincronización entre pestañas, los vínculos entre registros, las evidencias ni los soportes
  documentales.
- **Cálculos:** saldos y unidades usan las mismas funciones (`supplyHtml`, `REQUEST_TYPES`); no se suman unidades
  distintas.

## 3. Archivos

- `modules/visitas/js/components.js`: `agroContextHtml`, `kindTag` y `stateLabel`; filas de seguimiento con etiqueta de
  tipo.
- `modules/visitas/js/icons.js`: iconos `phone`, `chat` y `office`.
- `modules/visitas/js/views-main.js`: Registrar (`data-op`), formulario y ficha de hallazgo, búsqueda móvil y familia
  del indicador de solicitudes.
- `modules/visitas/js/views-more.js`: nueva visita, ficha de visita, nuevo seguimiento y ficha de seguimiento.
- `modules/visitas/js/views-requests.js`: nueva solicitud y nueva atención.
- `modules/visitas/css/visitas.css`: sección UX02.
- **Versiones y manifiestos:** `core/versions/versions.js`, `core/module-registry/registry.js`,
  `modules/visitas/js/app.js`, más los manifiestos derivados (`sw.js`, `index.html` y
  `core/versions/runtime-assets.json`).
- **Pruebas que fijan la versión de la app:** `tests/app-version.test.mjs`, `tests/runtime-bundles.test.mjs` y
  `tests/sw-bundle-transaction.test.mjs`.
- `tools/qa-visitas-ux02.cjs`: QA nueva (semilla, 15 capturas por ancho, comprobaciones funcionales y reapertura
  offline).

## 4. Versiones propuestas

- **Visitas 1.8.0 (MINOR):** reorganiza formularios y fichas y añade componentes nuevos, sin cambiar los datos.
- **App Maestra 1.7.2 (PATCH):** solo la actualización coordinada del manifiesto offline, igual que en UX01.

`tools/check-release-policy.mjs origin/main` lo acepta: shell 1.7.1 → 1.7.2 y visitas 1.7.0 → 1.8.0.

## 5. Validación

QA nueva: `node tools/qa-visitas-ux02.cjs BASE_URL OUT_DIR`. Usa servidor simulado y entorno de pruebas.

**Semilla:**
- una visita con dos suertes y una observación general;
- hallazgos dentro y fuera de la visita;
- recomendaciones (una con seguimiento programado) y un compromiso vencido;
- una solicitud de tres conceptos con unidades distintas (12 qq, 8 L y 3.5 ha), con reserva SIAGRI y entrega parcial;
- una atención telefónica, una atención general sin finca y dos fotos.

**Anchos:** 360, 390, 412 y 1536 px. Cada ancho genera 15 capturas: formularios vacíos, completos y de varios conceptos,
más las fichas.

| Prueba | Resultado |
|--------|-----------|
| QA UX02 en la rama, 4 anchos | **66/66 PASS**, 0 errores JS |
| QA UX02 sobre `main` `8f8e856`, antes | 20/66 (los 46 fallos son las mejoras de UX02 que aún no existen en `main`), 0 errores JS |
| Pruebas Node (`node --test tests/*.test.mjs`) | 280/280 |
| `tools/check-release-policy.mjs origin/main` | OK (shell 1.7.1 → 1.7.2 · visitas 1.7.0 → 1.8.0) |
| Release Gate local (`tools/release-gate-local.sh origin/main`) | OK · versión PWA coherente 1.7.2 |
| `qa-visitas` | 28/28 |
| `qa-visitas-solicitudes` | 10/10 (ver nota) |
| `qa-visitas-migracion` | 8/8 |
| `qa-visitas-163` | 12/12 |
| `qa-visitas-165` | 10/10 |
| `qa-visitas-166` | 43/43 |
| `qa-visitas-f0` | 17/17 |
| `qa-visitas-sync` | 10/10 |
| `qa-visitas-ux01` | 19/19 |
| `qa-visitas-consolidacion` | 13/13 |
| `qa-visitas-documentos` | 10/10 |
| `qa-visitas-etiquetas` | 8/8 |
| `qa-visitas-evidencias` | 6/6 |
| `qa-visitas-informes` | 7/7 |
| `qa-visitas-update` | 6/6 |

**Nota sobre `qa-visitas-solicitudes`.** Esta prueba buscaba el texto literal «Requerida por el productor: 15-Ene-2026».
La fecha sigue visible, ahora en el bloque de fechas, con la etiqueta y el valor en líneas separadas. La comprobación
acepta ambos formatos y el dato verificado es el mismo.

**Qué comprueba la QA UX02:**
- **Registrar:** seis operaciones en orden, cada una con su color de familia y su destino.
- **Hallazgo:**
  - un toque crea el registro, con guardado automático;
  - se ve el contexto agronómico (área, variedad, edad y riego);
  - la ficha distingue observación, recomendación y estado.
- **Nueva visita:** las suertes muestran datos del Maestro; se pueden elegir varias y crear la visita.
- **Ficha de visita:**
  - secciones en el orden general, observaciones, hallazgos, recomendaciones, seguimientos y evidencias;
  - barra de acciones visible;
  - guardado manual de la observación y cierre de la visita.
- **Solicitud:**
  - aviso de campo obligatorio sin guardar;
  - tres conceptos con contador, sin sumar unidades distintas.
- **Ficha de solicitud:**
  - saldos por concepto;
  - al registrar una entrega, el resumen de cantidades sigue visible arriba y junto a «Guardar»;
  - la entrega se guarda.
- **Atención:** seis medios con icono, texto obligatorio, WhatsApp y atención general sin finca.
- **Recomendación:** texto obligatorio; «Estado de ejecución»; aviso de que emitida no es implementada; bloque de
  fechas; cambio de estado.
- **Compromiso:** fecha del compromiso con su etiqueta y estado vencido en rojo.
- **Teléfono:**
  - controles y acciones de al menos 44 px;
  - título de cabecera completo, también con contadores de sincronización de dos cifras;
  - texto de búsqueda de 30 caracteres o menos;
  - nombres de indicadores en dos líneas como máximo;
  - sin desbordes horizontales.
- **Sin conexión:** vuelven a abrirse la visita, la ficha de solicitud y el formulario de nueva solicitud.

**Evidencias:** `docs/evidencias-visitas-ux02/`, pares `antes` y `despues` a 390 px (`movil-*`) y a 1536 px (`pc-*`).
No hay captura «antes» de la entrega (`09-solicitud-entrega`), porque en `main` la entrega no mantiene el resumen de
cantidades visible.


## 6. Limitaciones pendientes

- El bloque de contexto agronómico depende de que el Maestro local tenga la suerte. Si falta, se muestra solo lo
  disponible: código, hacienda y suerte.
- Lo «histórico» se decide comparando la fecha del registro con la generación del Maestro cargada. No se reconstruye
  el Maestro vigente en la fecha de la visita, porque el módulo no guarda generaciones anteriores.
- Las fichas de informe, expediente y mapa no se rediseñan en UX02.
- En el Maestro de origen, la suerte 21 de Pansaco tiene la variedad «VARIEDADES», un valor genérico. Se muestra tal
  cual, porque UX02 no modifica el Maestro; conviene corregirlo en la fuente.
- **Teléfono:** la barra de acciones de la visita es una cuadrícula de 3×2, no fija, para que ninguna acción quede
  oculta. En escritorio sí queda fija al desplazarse. Cada sección conserva además su propio botón de alta.
- La validación en dispositivos físicos Android e iOS queda para Work. Las capturas son de Chromium emulado.
