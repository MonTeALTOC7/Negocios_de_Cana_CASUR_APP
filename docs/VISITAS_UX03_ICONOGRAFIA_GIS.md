# Visitas UX03 — Iconografía agronómica, mapas y evidencias

- **Versión propuesta:** Visitas de Campo **1.9.0** (MINOR) y App Maestra **1.7.3** (PATCH, solo el manifiesto
  offline).
- **Base:** `main` `8f2b7a1` (App Maestra 1.7.2, Visitas 1.8.0, publicada mediante el PR #81).
- **Rama:** `claude/visitas-ux03-iconografia-gis`.
- **Estado:** publicada mediante el PR #82 (squash autorizado sobre `aac5268`). `main`
  `0370956f47d2f9610e1d671f226ccf81872764a5`, Pages 49441245134; producción sirve App Maestra 1.7.3 y Visitas 1.9.0.
- **Alcance:** solo presentación.
  - No cambia: modelos de datos, IndexedDB, sincronización, protección de borradores, recuperación fotográfica, SQL,
    Supabase, Worker, Maestro Central, aforo del 12-Oct-2026, Control de Tarjetas ni otros módulos.
  - La sincronización documental remota sigue desactivada.
  - El indicador de entorno de desarrollo sigue visible.
  - Presupuesto: US$0.

## 1. Sistema de iconografía agronómica CASUR

**Archivo:** `modules/visitas/js/agro-icons.js`. Es una colección propia de SVG vectoriales.

- Usa una paleta controlada: verdes de caña, tierra, agua, maquinaria amarilla y petróleo CASUR.
- No hay recursos externos, fuentes de íconos ni licencias.
- Todo funciona offline y está incluido en el manifiesto de la PWA.

### 1.1 Variantes

| Variante | Medida | Uso |
|----------|--------|-----|
| A · Ilustrada | 64×64, semirrealista con volumen y suelo | Tarjetas de Registrar, categorías de hallazgo, acciones rápidas del inicio |
| B · Compacta | 24×24, trazo `currentColor` con relleno tonal | Listas, chips, mapa, etiquetas fotográficas, informes y navegación contextual |

- Las dos variantes de cada nombre comparten silueta y lectura. La compacta es la reducción de la ilustrada.
- Se validan a 24, 32, 48 y 64 px en la lámina `tools/visitas-lamina-iconos.html`.

### 1.2 Representaciones

| Familia | Categoría | Figura |
|---------|-----------|--------|
| Cultivo | Desarrollo | Tallos de caña con entrenudos, follaje y regla de crecimiento |
| | Malezas | Coquito (umbela) junto a la caña, distinto del cultivo |
| | Fertilización | Saco de fertilizante y gránulos cayendo al suelo |
| | Despoblación | Surco con cepas y un hueco marcado (faltante) |
| | Resiembra | Brote nuevo entre cepas establecidas |
| | Siembra | Esquejes colocados en el surco (corte transversal) |
| | Renovación | Transición de cepa vieja a plantación nueva con flecha de ciclo |
| | Semilleros | Tablón de caña con rótulo de material de propagación |
| Sanidad | Plagas | Tallo con orificio de barrenador y larva |
| | Enfermedades | Hoja con lesiones características y lupa (nunca la misma figura que plagas) |
| Agua | Riego | Agua por los surcos con tubería de compuertas (no un grifo doméstico) |
| | Estrés hídrico | Caña marchita, suelo agrietado, sol y gota tachada |
| | Drenaje | Canal agrícola trapezoidal con flujo |
| Labores y cosecha | Labores | Tractor con implemento de discos |
| | Cosecha | Cosechadora de caña con elevador, troceado y orugas (no tijeras) |
| | Madurantes | Helicóptero agrícola con barra de aspersión |
| | Caminos | Camino de finca entre cañales |
| Gestión | Atención | Técnico (gorra) y productor (sombrero) conversando |
| | Seguimiento | Ficha técnica con verificación |
| | Otros | Etiqueta neutra |

La identidad se extiende a otros elementos:

- **Tipos de registro:** hallazgo (pin dorado en el cañal), visita (técnico con planilla y calendario), evidencia
  (cámara en el campo), solicitud, recomendación, compromiso (apretón de manos y acta), reserva (estante con sacos) y
  entrega (camión).
- **Tipos de solicitud:**
  - maquinaria → labores;
  - insumos → reserva;
  - servicios → solicitud.
- La navegación convencional (inicio, mapa, buscar, cerrar, cámara) conserva sus íconos claros.

### 1.3 Integración y Canvas

- `icons.js` reemplaza los trazos genéricos por la variante compacta. Conserva `LEGACY_ICON_PATHS` para la lámina
  comparativa, e `iconPaths` sigue exportando el mapa vigente.
- `labels.js` incorpora `paintSvg`, que interpreta relleno, trazo, grosor, guiones y opacidad por elemento:
  - `drawIcon`: compacta, caja 24.
  - `drawIllustration`: ilustrada, caja 64, con respaldo en `drawIcon`.
- Las etiquetas y los informes siguen generándose en Canvas sin dependencias.
- Los identificadores de categoría y los registros existentes no cambian. Solo cambia el campo `icon` del catálogo.

## 2. Distribución de categorías (Registrar y Hallazgo de campo)

- Cada familia es una tarjeta con su color y crece en proporción a su número de categorías.
- Las columnas dividen el número de categorías de cada familia, según el ancho disponible (consultas de contenedor):

  | Familia | Estrecho | Medio | Ancho |
  |---------|----------|-------|-------|
  | Cultivo (8) | 3·3·2, con la última fila repartida | 4×2 | 8 en una fila |
  | Labores y cosecha (4) | 2×2 | 4 | 4 |
  | Agua y Gestión (3) | 3 | 3 | 3 |
  | Sanidad (2) | 2 | 2 | 2 |

- No hay tarjetas huérfanas estiradas, huecos internos ni alturas desiguales en una fila.
- Las tarjetas ya no superan los 150 px de alto. Antes, Sanidad quedaba demasiado alta.
- Cada tarjeta tiene la ilustración como protagonista (54–60 px) y un rótulo de hasta dos líneas.

## 3. Mapas (`views-map.js`, sin tocar `shared/geo/geo-map.js`)

- **Identificación:** el encabezado muestra «PANSACO · Cód. finca 993 · +N vecinas». Las etiquetas por zoom se
  conservan.
- **Límite de la hacienda:**
  - Es el contorno de la unión de sus suertes, en un canvas propio: trazo y borrado del interior con
    `destination-out`.
  - Las suertes vecinas no comparten vértices, por eso no se usan bordes compartidos.
  - Las suertes propias usan un trazo fino y translúcido; el límite de la hacienda, blanco con halo oscuro.
- **Suerte elegida:** relleno amarillo con borde oscuro y amarillo encima del contorno.
- **Encuadre:**
  - El encuadre descuenta la ficha: a la derecha en PC y abajo en móvil.
  - Durante el arranque no se anima, porque una animación pendiente pisaba el último encuadre.
- **Evidencias georreferenciadas:** capa opcional que se activa en Filtros y Capas, y se recuerda.
  - Se dibujan solo las coordenadas reales:
    - hallazgos con GPS del dispositivo;
    - fotos con GPS de la cámara (EXIF) o con lectura del dispositivo.
  - Las lecturas imprecisas o con desplazamiento se marcan como «GPS aproximado», con anillo hueco ámbar.
  - Los puntos a ≤ 44 px se agrupan en un círculo con el número, que acerca el mapa al tocarlo.
  - Los registros sin coordenadas no se dibujan, nunca en el centroide: la ficha de la suerte los cuenta, por ejemplo
    «3 fotos (2 con GPS) · 10 hallazgos (9 con GPS)».
- **Leyenda:** dos filas.
  - Color: clasificación, condición u hacienda.
  - Marcas: límite de hacienda, suerte elegida, GPS, GPS aproximado y tu ubicación.
- **Ficha agronómica:**
  - En PC, panel lateral con los datos agronómicos abiertos.
  - En móvil, ficha compacta: encabezado, chips, evidencias y acciones en 3 columnas, con los datos del Maestro
    plegables.
- **Se conservan:** el universo Productores / Todo CASUR, la distinción secano/riego, las capas base, las geometrías
  oficiales, el uso sin GPS y offline.

## 4. Etiquetas fotográficas (`labels.js`, `label-model.js`)

- **Minimapa:**
  - Muestra la finca completa: el catálogo de suertes del Maestro vigente, en solo lectura y sin bloquear la etiqueta
    si no responde.
  - La suerte va resaltada en amarillo con borde oscuro.
  - En fincas muy extensas frente a la suerte, el encuadre se acota alrededor de la suerte para que siga legible.
  - Ocupa el 15–22 % del ancho, como antes.
  - El punto GPS solo aparece cuando es verificable.
- **Se conservan:**
  - la identidad «Pansaco · Suerte 21» y «Cód. finca: 993»;
  - la fecha y hora;
  - las coordenadas reales o la nota de ubicación aproximada o ausente;
  - el tipo de evidencia («Evidencia de campo» si no hay visita ni categoría) y la observación;
  - las variantes compacta, técnica y sin mapa.
- La etiqueta es un derivado: el original, su resolución, el SHA-256 y la sincronización no se tocan. La QA lo
  verifica recalculando el SHA-256.

## 5. Galerías y evidencias

- **Miniatura identificable:**
  - etapa: inicial, seguimiento o verificación, con color propio;
  - «S. 21 · 14-Dic»;
  - GPS o GPS aproximado;
  - respaldo;
  - «Solo miniatura» cuando falta el original en el equipo.
- La rejilla es adaptable (≥ 104 px en móvil, ≥ 132 px en PC).
- **Visor:** conserva la navegación (flechas, teclado y deslizamiento) e identifica finca, suerte, etapa, fecha, GPS,
  respaldo y la falta del original.
- **Antes/después:** solo con el par real, la foto del hallazgo frente a la del seguimiento de su recomendación. Nunca
  se inventan asociaciones.
- No se descargan originales en masa ni aumenta el almacenamiento. Se conservan la captura, la importación, la
  vinculación y la exportación.

## 6. Refinamientos de UX02

- **Selector de suertes:**
  - búsqueda: por número de suerte, o por texto en variedad, estado o riego;
  - «Marcar visibles» y «Limpiar»;
  - estado productivo del Maestro vigente: Molienda, Semilla, Sin caña, Baja rentabilidad, Baja definitiva;
  - resumen «N de 49 suertes elegidas: …»;
  - lista con desplazamiento propio, de hasta 52 vh.
- Se probó con las 49 suertes de Pansaco.
- «Finca completa» sigue siendo una elección explícita con la misma semántica (`scope: 'finca'`). Marcar las 49 suertes
  no equivale a finca completa.
- **Escritorio (≥ 1280 px):** formularios y listas con hasta 1120 px de ancho útil.
- **Acciones de la visita en el móvil:** la barra fija de UX02 (`vc-actbar`) se conserva sin ocultar campos.
- **Histórico frente a vigente:** se conservan las marcas de UX02 («Histórico · Maestro al …» / «Maestro vigente»). El
  dato actual no se presenta como antecedente histórico exacto.
- El valor «VARIEDADES» no se corrige desde Visitas: es un dato del Maestro.

## 7. Validación

- Herramienta: `node tools/qa-visitas-ux03.cjs BASE_URL OUT_DIR` (360, 390, 412, 768 y 1536 px).
- Cubre:
  - iconos: sin repetidos y con render en Canvas;
  - categorías equilibradas;
  - mapa de Pansaco y de otra hacienda;
  - GPS verificable, aproximado y ausente;
  - selector de suertes: una, varias, todas y finca completa;
  - galería y antes/después;
  - etiquetas verticales y horizontales, con y sin minimapa;
  - integridad del original;
  - reapertura sin conexión.
- Resultados y evidencias: `docs/evidencias-visitas-ux03/`.
