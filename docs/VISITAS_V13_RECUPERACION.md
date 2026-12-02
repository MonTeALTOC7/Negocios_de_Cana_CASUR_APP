# Visitas de Campo 1.3 — recuperación funcional, datos reales, registro independiente y sincronización

Candidata **App Maestra 1.7.0 · Visitas de Campo 1.3.0** · Draft PR #79 · base `main` `21a9004`, sin cambios.

Sin cambios en:
- El Maestro de Suertes V1.8.3.
- El Estimador TCH 2.8.1 y sus cálculos.
- La generación 1102 y los datos oficiales.
- SIAGRI.

## 1. Diagnóstico de causa raíz (etapa A)

**Síntoma.** Con datos de una prueba anterior en el teléfono, Inicio mostraba «Cannot read properties of null (reading
'code')». Productores, Evidencias e Informes también fallaban; Informes con `reading 'name'`.

**Causa.**
1. En Visitas 1.0.0 (VC01), «Nueva visita» guardaba de inmediato un borrador con `producer: null`, antes de elegir el
   productor.
2. La migración v1 → v2 de 1.1 conservaba ese borrador y lo pasaba al estado «abierta».
3. Visitas 1.2 accedía a `v.producer.code` y `v.producer.name` sin tolerar nulos.

Un perfil nuevo no reproducía el error, y por eso las pruebas sintéticas pasaban. Se reprodujo de forma exacta
creando en el navegador una base VC01 real con ese borrador (`tools/qa-visitas-migracion.cjs`).

**Corrección (sin borrar nada):**
- Las visitas sin productor se muestran en «Por completar», se conservan y se pueden completar eligiendo el productor;
  el cambio queda en el historial de revisiones.
- Todas las pantallas toleran registros incompletos y distinguen:
  - Cargando («Leyendo los registros de este teléfono…»).
  - Sin registros («Todavía no hay registros en este teléfono»).
  - Error de lectura, con una tarjeta que ofrece Reintentar.

  No se muestran ceros mientras la lectura no termina.
- Cuando una pantalla falla, el enrutador muestra un diagnóstico (mensaje, ruta y stack trace) con «Copiar
  diagnóstico», y deja constancia de que los registros no se modificaron.

**Defectos previos encontrados durante la auditoría:**
- El visor de mapa compartido (`shared/geo/geo-map.js`, `setLots`) se queda con **un solo fragmento por suerte**. El
  GIS tiene 8242 fragmentos para 1047 suertes, así que el mapa de 1.1 y 1.2 mostraba solo una parte de cada suerte.
  Visitas une ahora los fragmentos de cada suerte en un MultiPolygon, sin modificar el componente compartido que usan
  otros módulos.
- En 1.1 y 1.2, registrar desde una visita retrospectiva creaba el hallazgo en una visita de hoy. Esto ya se había
  corregido en 1.2 y se mantiene.

## 2. Plan por etapas y estado

| Etapa | Contenido | Estado |
|---|---|---|
| A | Estabilidad, causa raíz, registros incompletos, diagnóstico | Implementada y verificada (migración 8/8) |
| B | Maestro Central y GIS reales; conciliación | Implementada; matriz en el §4 |
| C | Mapa de productores | Implementado y verificado (navegador) |
| D | Productores e Inicio | Implementados y verificados |
| E | Registros independientes de la visita formal | Implementados y verificados |
| F | Fotografías etiquetadas | Implementadas y verificadas (navegador). Falta Android real |
| G | Persistencia y sincronización | Cliente implementado y verificado con un servidor de **desarrollo**. **Sin backend autorizado:** `docs/VISITAS_SINCRONIZACION.md` |
| H | Gestión agronómica | Implementada |
| I | Informes y exportaciones | Implementados y verificados |

## 3. Modelo de datos v3 y migraciones

IndexedDB `casur-visitas` pasa de la versión 2 a la **3**. La migración ocurre dentro de la transacción de
actualización: o termina completa o no cambia nada.

- **Hallazgos, fotos y seguimientos** tienen contexto propio:
  - `producer {code, name, zone}`.
  - `lotKey`.
  - `record`: la instantánea agronómica de la suerte al registrar.
  - `dataVersion`.
  - `author`.
  - `visitId`, ahora **opcional**. No se crean visitas ocultas para sostener un registro.
- **Índices nuevos:**
  - `findings.lotKey`.
  - `photos.findingId` y `photos.producerCode`.
  - `followups.findingId` y `followups.producerCode`.
- **Almacenes nuevos:** `outbox`, la cola de sincronización, y `syncState`.
- **Migración v1 → v3 y v2 → v3** (`migrateItemV3`, pura y probada):
  - Completa el contexto desde la visita de cada registro.
  - Conserva ids, fechas, revisiones, relaciones y originales.
  - Normaliza el estado «abierto» de VC01.
  - Un registro sin visita ni productor queda **por identificar**; nunca se inventa su productor.
- **Respaldos:** el esquema pasa de 2 a 3. Los respaldos anteriores se migran al restaurar con la misma regla. Las fotos
  sin visita se guardan en `fotos/AAAA/MM/<hacienda>/campo-<hallazgo>/` o en `…/evidencias/`.

Verificación (`tools/qa-visitas-migracion.cjs`, 8/8):
- Base VC01 con un borrador sin productor y una visita completa con hallazgos embebidos, foto y seguimiento.
- Base 1.2 con visita, hallazgo, foto y seguimiento.
- En ambos casos, todas las pantallas abren, no se pierde nada y el borrador se completa.

## 4. Matriz de conciliación Maestro–GIS

Fuente: `tools/visitas-conciliacion-maestro-gis.mjs`, con el detalle en `docs/evidencias-visitas-v13/conciliacion-maestro-gis.json`.

- **Maestro:** generación `2026.11.22-aforo.1102`.
  - La **fecha oficial del aforo se conserva: 12-Oct-2026**. La generación de noviembre actualizó la planificación y
    otros atributos; no es un aforo nuevo.
  - 100 haciendas y 1053 suertes.
- **GIS:** versión `2026-07-24-maestro-26-27-r2`, en EPSG:4326, con 1047 suertes y 8242 fragmentos.

| Resultado | Cantidad | Detalle |
|---|---|---|
| Coinciden por código oficial de suerte | **1046** | |
| Suertes del Maestro sin geometría | 7 | 5 particiones nuevas (A/B) de suertes con geometría: El Javillo 37A, El Polígono 01A, La Pradera 02A (ausente de la fuente), Leyla Román 13A y San Fernando 21B. Además: Freddy Sovalvarro 06 y Pansaco 47A (baja definitiva) |
| Geometrías sin registro en el Maestro | 1 | `2209B`, partición de la suerte 2209 (1-Sur). En el mapa se dibuja con borde rojo discontinuo y la leyenda «Sin Maestro» |
| Diferencia de zona Maestro/GIS | 0 | |
| Suertes inactivas con geometría | 55 | Sin caña, baja rentabilidad, baja definitiva, investigación o ausentes. Se ven con el filtro «Condición» |

**Clasificación de negocio.** Es la tenencia de cada **suerte**: CA Arriendo, CV Compra Venta, PR Propio, según
`modules/tch/README.md`. Es independiente de la zona geográfica.
- La tenencia Compra Venta incluye las 262 suertes de 5-Productores y **también Rodeo Grande 16A, en 3-Norte**. Por eso
  no se asume que todo productor está en 5-Productores.
- San Jerónimo abarca 1-Sur y 2-Centro.
- Tres haciendas tienen tenencias mixtas.

## 5. Mapa agrícola (etapa C)

- **Abre sin visitas, sin GPS y sin selección previa** con el alcance **Productores**: suertes con tenencia Compra
  Venta, 52 haciendas y 259 suertes con geometría.
- **«Todo CASUR»** muestra las 1047 suertes de las cuatro zonas.
- **Ninguna dependencia de 1-Sur:** el encuadre inicial es la extensión real de los datos visibles.
- **Base:** híbrido (por omisión), satélite o mapa claro, con el control de capas del visor compartido.
- **Filtros:**
  - Zona.
  - Clasificación de negocio, incluida «Sin Maestro».
  - Condición productiva: Molienda, Semilla, Sin caña u Otras.
- **Colorear por:** clasificación, condición o hacienda.
- **Búsqueda:**
  - Por nombre o código de hacienda.
  - Por código completo de suerte («99321», «993-21»).
  - Por nombre y suerte («pansaco 21», «Pansaco S. 21»).
- **Encuadre de la finca:** se ajusta a todas sus suertes, aunque estén en varias zonas.
- **Etiquetas propias en dos líneas (HACIENDA / S. 21):** compactas, con contraste y tamaño según el zoom.
  - Con zoom 10 a 14 se ve el nombre de la hacienda; desde 15, hacienda y suerte.
  - Control de colisiones por prioridad: suerte seleccionada, finca seleccionada y área.
  - Máximo de 260 etiquetas a la vez.
- **GPS:** círculo de precisión. Botón «Mi ubicación» y selección manual independiente del GPS.
- **Ficha de la suerte:** datos agronómicos, tenencia, zona y etapa probable, con las acciones Hallazgo, Evidencia,
  Visita, Ficha y Expediente.
- **Navegación móvil:** Inicio · **Mapa** · Registrar · Productores · Gestión. «Más» está en la cabecera y en Inicio.

## 6. Productores e Inicio (etapa D)

**Productores.** Abre con el **catálogo completo del Maestro**: 100 haciendas, paginadas de 25 en 25 con el aviso
«Mostrando X de Y», sin cortes silenciosos.
- **Filtros:**
  - Todos, Compra Venta, Arriendo y Propio.
  - Con registros y Con pendientes.
  - Zona.
- **Búsqueda:** también por código de suerte.
- **Datos de cada hacienda:**
  - Códigos y zonas.
  - Número de suertes y área activa.
  - Tenencias, variedad dominante y riego dominante.
  - Registros y pendientes.

**Expediente → Suertes.** Cada suerte muestra:
- Área y variedad.
- Edad, ciclo (planta o soca) y número de corte.
- Riego o secano, y textura.
- Siembra y último corte.
- Cosecha programada.
- TCH histórico y estimado.
- Estado y destino.
- Etapa probable.

La ruta continúa: Ficha de la suerte → Expediente técnico.

**Inicio** prioriza el trabajo:
1. Contexto: finca y suerte, con variedad, edad, ciclo, riego y etapa.
2. Cuatro acciones: Evidencia rápida, Hallazgo de campo, Visita formal y Dar seguimiento.
3. Búsqueda en el catálogo y acceso al Mapa.
4. «Por completar».
5. Indicadores compactos: visitas formales, hallazgos de campo, evidencias, productores atendidos, recomendaciones
   abiertas, solicitudes pendientes y compromisos vencidos.
6. Agenda, visitas formales en curso y atendidos recientemente.

## 7. Registros independientes (etapa E) y fotografías (etapa F)

- **A. Evidencia rápida.**
  1. Foto con la cámara o desde la galería.
  2. Identificación de hacienda y suerte. Si no hay contexto, queda como borrador por identificar.
  3. Comentario y categoría opcionales.
  4. Compartir o descargar la etiquetada, o descargar el original.
  5. Opcional: convertir en hallazgo de campo.

  **No crea visitas.**
- **B. Hallazgo de campo.** Contexto, categoría por familia (un toque), observación o dictado, fotos, diagnóstico o
  hipótesis, recomendación, detalles, severidad, fecha y técnico responsable. Si se empieza sin contexto, queda como
  borrador que se identifica después. **No cuenta como visita.**
- **C. Visita formal.** Se conserva: finca o varias suertes, evaluación general, hallazgos, recomendaciones,
  solicitudes, compromisos y evidencias. Registrar dentro de la visita vincula el registro a ella.
- **D. Seguimiento.** Sobre un hallazgo, recomendación, solicitud o compromiso, con o sin visita formal. Incluye nota,
  responsable y evidencia de seguimiento o de verificación (después).
- **Indicadores separados:** visitas formales, hallazgos de campo, evidencias y productores atendidos (contando visitas,
  hallazgos y evidencias).
- **Foto etiquetada:**
  - El original nunca cambia: su SHA-256 se verifica en QA.
  - La copia documental lleva la foto entera, sin cubrirla.
  - Datos del pie: logo, hacienda, suerte, código completo de suerte, fecha y hora, categoría, comentario completo,
    técnico, y variedad y edad cuando son verificables para esa fecha.
  - Origen de la ubicación: GPS de la cámara, GPS del teléfono, posición aproximada rotulada o «Sin ubicación
    verificable».
  - Una foto de galería nunca recibe la ubicación actual del teléfono.

## 8. Gestión agronómica (etapa H)

El avance del trámite es: Observado → **Diagnosticado** (hipótesis escrita por el técnico) → Recomendado → En
ejecución → Verificado.

Las solicitudes van por un carril propio: una **solicitud atendida no es ejecución ni verificación**, y la ficha de la
solicitud lo aclara. Para cada suerte se muestra su riego o secano. No se generan diagnósticos, severidades,
recomendaciones ni valores automáticos.

## 9. Informes (etapa I)

| Informe | Ruta |
|---|---|
| Visita formal | `#/informe/visita/{id}` |
| **Hallazgo individual**, con o sin visita | `#/informe/hallazgo/{id}` |
| Expediente del productor (visitas y registros independientes) | `#/informe/productor/{código}` |
| **Seguimientos pendientes** | `#/informe/pendientes/todo` |
| **Evidencias fotográficas** por período | `#/informe/evidencias/{desde}_{hasta}` |
| **Gestión del período** | `#/informe/periodo/{desde}_{hasta}` |
| **Gestión por técnico** | `#/informe/tecnico/{desde}_{hasta}` |

Todos los informes distinguen las visitas formales de los hallazgos de campo. Excel y GeoJSON incluyen el origen y el
productor de cada registro. Se mantienen el PDF (impresión del navegador), la ficha PNG y el respaldo ZIP.

## 10. Matriz de funcionalidades

| Funcionalidad | Implementada | Verificada (navegador, QA automatizado) | Pendiente |
|---|---|---|---|
| Inicio y pantallas con datos heredados (VC01 y 1.2) | Sí | Sí: migración 8/8 | — |
| Productores sin visitas previas; Pansaco, AIDOSA y Jesús María | Sí | Sí | — |
| Mapa: polígonos de productores, etiquetas hacienda/suerte, sin GPS | Sí | Sí | Prueba en Android real |
| Hallazgo sin visita formal | Sí | Sí | — |
| Foto, etiqueta, descarga y original intacto | Sí | Sí | Compartir nativo y EXIF en Android real |
| Persistencia tras recargar y sin conexión | Sí | Sí | — |
| Registros antiguos tras migrar | Sí | Sí | — |
| Sincronización sin duplicados, fotos, segundo dispositivo, accesos y errores | Cliente: sí | Sí, contra el servidor de **desarrollo** | **Backend autorizado de CASUR** (`docs/VISITAS_SINCRONIZACION.md`) |
| Informes con hallazgos independientes | Sí | Sí | — |
| Sin regresiones en el Maestro de Suertes ni en el Estimador TCH | — | Sí: regresión y pruebas | — |

La sección 11 detalla la QA de esta entrega.

## 11. QA

Separación de pruebas:

| Tipo | Herramienta | Datos |
|---|---|---|
| QA sintético en navegador real (Chromium) | `qa-visitas`, `qa-visitas-migracion`, `qa-visitas-evidencias` | Maestro y GIS reales del repositorio; visitas y fotos sintéticas |
| Sincronización | `qa-visitas-sync` | Servidor de desarrollo local; **no es un backend real** |
| Regresión | `qa-produccion-publicada`, `qa-maestro-central`, `qa-update-162-170`, `qa-visitas-update`, pruebas y Release Gate local | Datos oficiales sin modificar |
| Validación física en Android | — | **Pendiente.** Requiere un teléfono |

| Prueba | Local | Preview HTTPS (`283335b`) |
|---|---|---|
| `qa-visitas` (flujo completo, móvil y escritorio) | 27/27 | 27/27 |
| `qa-visitas-migracion` (reproduce el error del usuario con bases VC01 y 1.2) | 8/8 | 8/8 |
| `qa-visitas-evidencias` | 6/6 | 6/6 |
| `qa-visitas-sync` (contra el servidor de **desarrollo**) | 10/10 | 10/10 |
| `qa-maestro-central` | 10/10 | 10/10 |
| `qa-visitas-update` | 6/6 | — |
| Regresión `qa-produccion-publicada` | 18/18 | — |
| Actualización 1.6.2 → 1.7.0 | PASS | — |
| Pruebas unitarias | 183/183 | — |
| Release Gate | Local OK | GitHub: success (runs 46188366342 y 46277802457) |

Preview: https://pr-79.casur-maestro-ux-review.pages.dev/Negocios_de_Cana_CASUR_APP/modules/visitas/

Registros y capturas en `docs/evidencias-visitas-v13/` (`qa-*.log` y `qa-preview-*.log`).
