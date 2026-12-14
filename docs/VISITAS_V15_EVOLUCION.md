# Visitas de Campo 1.5.0: evolución funcional, gestión de productores, soportes documentales y rediseño visual

Estado al 09-Dic-2026. Versión candidata App Maestra 1.7.0 · Visitas 1.5.0, rama `claude/maestro-central-visitas`,
PR #79. **Sin merge y sin publicar en producción.** Nada se aplicó en Supabase ni en Cloudflare: los cambios de backend
están desarrollados y probados en aislamiento, con una guía para Work.

Base de partida: `b81ac7e` (Visitas 1.4.1). Commits auditables por etapa:

| Etapa | Commit | Contenido |
|-------|--------|-----------|
| A | `63fb9d7` | Seguimiento opcional, estados independientes, vínculos, edición trazable |
| B | `0398d1c` | Solicitudes con varios conceptos (catálogo SIAGRI), atención al productor, indicadores |
| C | `6887751` | Foto etiquetada compacta, minimapa vectorial, variantes, integridad GPS |
| D | `cefc448` | Motor común de informes (6 tipos), mapa de finca, cronología, color/gris |
| E | `68c9e52` | Reservas y entregas SIAGRI, documentos adjuntos, IndexedDB v4, propuesta de backend |
| F | `aff6ba3` y siguientes | Conciliación en lotes pequeños, guía de CPU, QA, documentación |

Evidencias: `docs/evidencias-visitas-v15/`. Son capturas de la QA automatizada con datos sintéticos sobre el Maestro y
el GIS del repositorio: finca 993 «Pansaco».

---

## 1. Diagnóstico (estado 1.4.1)

**Modelo funcional**
- Emitir una recomendación cambiaba el hallazgo a «En seguimiento» y lo dejaba como pendiente. Así, la agenda se llenaba
  de pendientes que el técnico nunca decidió crear.
- La barra «Observado → Recomendado → En ejecución → Verificado» trataba la verificación como un paso obligatorio.
- Una solicitud tenía un solo producto por registro y su «fecha requerida» vencía como si fuera un compromiso del
  técnico.
- No existía la atención al productor por teléfono, WhatsApp u oficina. Una atención fuera de campo tenía que
  registrarse como visita, lo que inflaba los indicadores.
- Corregir una visita cerrada no dejaba trazas visibles.

**Etiqueta de foto**
- El pie blanco ocupaba mucha altura, con bloques vacíos.
- Mostraba el código concatenado («Código de suerte 99301») en lugar de «Pansaco · Suerte 01 / Cód. finca: 993».
- No tenía mapa de ubicación.

**Informes**
- No había mapa de finca. Los fragmentos GIS (la suerte 99301 tiene 34 partes sin vértices compartidos) mostraban
  líneas internas al dibujarse.
- La cronología era fija y no había opción de impresión en escala de grises.

**Soportes**
- No se podían registrar reservas ni entregas SIAGRI, ni adjuntar documentos.

**Worker**
- La conciliación con `limit=20` midió unos 20 ms de CPU en la prueba real de Work.

## 2. Inventario de reutilización

Se amplió lo existente; no se reconstruyó nada.

| Pieza existente | Uso en 1.5 |
|-----------------|------------|
| `store.js` (IndexedDB, migraciones no destructivas) | v4 solo agrega el almacén `documents` |
| `model.js` (creación y revisión con historial) | `addReservation`, `addDelivery`, `annulReservation`, vínculos y correcciones |
| `geo.js` `featuresFor` (caché GIS offline) | Minimapa de etiqueta, mapa de finca y expediente |
| `labels.js` (generación sobre el original) | Rediseño del pie; el original no se toca y se regenera por variante |
| `reports.js` (informes HTML imprimibles) | Ahora consume `report-engine.js` |
| `backup.js` (ZIP por partes con SHA-256) | Incluye `datos/documentos.json` y `documentos/*`; esquema de respaldo sin cambios (3) |
| `sync.js` y Worker (offline-first) | Reservas y atenciones viajan dentro de los registros existentes: sin cambios de backend |
| Catálogo SIAGRI del repositorio | `catalog-siagri.js` generado en solo lectura con `tools/visitas-catalogo-siagri.mjs` |
| QA Playwright y Release Gate | Nuevos guiones por etapa; suites anteriores adaptadas, no retiradas |

Módulos nuevos:
- `rules.js`: reglas puras.
- `label-model.js` y `geo-draw.js`.
- `report-engine.js`.
- `documents.js`, `views-requests.js` y `views-supports.js`.

## 3. Cambios por etapa

### A. Modelo funcional
- **Pendiente real** es solo un compromiso explícito abierto o un seguimiento que el técnico activa (programar,
  reprogramar, realizado, retirar), siempre con historial. Una recomendación emitida no genera pendiente.
- Estados independientes por eje:
  - Hallazgo.
  - Ejecución de la recomendación.
  - Estado operativo de la solicitud: Solicitada, Gestionada, Autorizada, Atendida parcialmente, Atendida,
    No autorizada, Cancelada.
- Los valores de la versión 1.4 o anteriores se leen por equivalencia y no se reescriben.
- Alcance flexible: productor o finca, una suerte, varias suertes, punto GPS o general.
- Fotos, hallazgos y seguimientos se pueden vincular y desvincular de visitas o hallazgos existentes del mismo
  productor. Se conservan los ids y queda un `linkHistory`.
- Una visita cerrada se puede corregir indicando el motivo, y el historial queda visible.
- La cronología real sustituye a la barra de avance.

### B. Solicitudes y atenciones
- Una solicitud admite varios conceptos. Los del catálogo SIAGRI se marcan con `source: 'catalogo'` y los ingresos
  manuales con `source: 'manual'`, marca que se ve en la ficha.
- Asociación de la solicitud: independiente, visita existente, registrar visita, registrar atención o vincular después.
- Atención al productor por medio (Campo, Oficina, Teléfono, WhatsApp, Reunión u Otro), con acuerdos y compromisos
  vinculados.

### C. Etiquetas
- Pie compacto oscuro en `labels.js` y `label-model.js`.
- Identidad «Finca · Suerte NN» más «Cód. finca».
- Minimapa vectorial offline.
- Variantes Compacta, Técnica y Sin mapa.
- Integridad GPS.
- Las variantes se eligen en la evidencia (con vista previa) y en el visor. Las evidencias antiguas se regeneran
  desde el original, que nunca se modifica.

### D. Informes
- `report-engine.js`: seis tipos (visita, hallazgo, expediente del productor, período o técnico, agenda de pendientes
  y evidencias).
- Opciones comunes: color o gris, cronología ascendente o descendente, fotos y mapa activables. Las opciones se
  recuerdan en el dispositivo.
- Mapa de finca SVG.
- Reglas de impresión para saltos de página.

### E. Soportes documentales
- Reservas SIAGRI con varias por solicitud, entregas parciales con tope en lo pendiente y anulación con motivo.
  Se registran a mano, **sin integración automática**.
- Documentos adjuntos:
  - Una copia optimizada de 150–500 KB por página; los PDF de hasta 2,5 MB se guardan tal cual.
  - Modos «app», «carpeta local» (File System Access) e «híbrido».
  - Retiro reversible y SHA-256 del original.
- Propuesta de backend en `infra/visitas/supabase/propuestas/` con su reversión y la guía `infra/visitas/DOCUMENTOS_WORK.md`.

### F. Estabilización
- Conciliación con lote por defecto de 5, ajustable con `RECONCILE_DEFAULT_LIMIT` entre 1 y 20, y campos
  `limit` y `more` en la respuesta.
- Clave HMAC en caché.
- CLI de lotes sucesivos.
- Guía de medición `infra/visitas/CPU_WORKER_WORK.md`.
- Corrección encontrada por la QA final: una acción terminada después de navegar (por ejemplo, «Seguimiento
  realizado» y salida inmediata a Gestión) repintaba la ficha anterior encima de la pantalla nueva. Ahora todos los
  repintados posteriores a una acción pasan por el enrutador (`refresh()` en `views-main.js`), que serializa las
  navegaciones y conserva el scroll.
- QA completa, Release Gate y esta documentación.

## 4. Antes y después

Mismo perfil sintético en ambas versiones: un hallazgo de malezas con una recomendación emitida y una foto.

| Vista | 1.4.1 | 1.5.0 |
|-------|-------|-------|
| Inicio | `01-antes-inicio.jpg` | `01-despues-inicio.jpg` |
| Hallazgo | `02-antes-hallazgo.jpg` | `02-despues-hallazgo.jpg` |
| Foto etiquetada | `03-antes-etiqueta.jpg` | `03-despues-etiqueta.jpg` |

**Hallazgo.** En 1.5.0 el hallazgo sigue en «Registrado» tras emitir la recomendación. El bloque «Seguimiento ·
opcional · no activado» y la cronología reemplazan a la barra de avance.

**Etiqueta.**
- 1.4.1: pie blanco de 2 bloques con «Código de suerte 99301» y sin mapa.
- 1.5.0: pie oscuro de una franja con «Pansaco · Suerte 01 / Cód. finca: 993» y minimapa.

## 5. Ejemplos de etiqueta vertical y horizontal

| Caso | Archivo | Tamaño | Pie / alto | Mapa / ancho |
|------|---------|--------|------------|--------------|
| Vertical compacta | `c01-vertical-compacta.jpg` | 1536×2048 | 17,5 % | 18 % |
| Vertical técnica | `c02-vertical-tecnica.jpg` | 1536×2048 | 21,5 % | 18 % |
| Vertical sin mapa | `c03-vertical-sinmapa.jpg` | 1536×2048 | 17,5 % | — |
| Horizontal compacta | `c04-horizontal-compacta.jpg` | 2048×1536 | 24,5 % | 18 % |
| Horizontal técnica | `c05-horizontal-tecnica.jpg` | 2048×1536 | 27,3 % | 18 % |
| Horizontal sin mapa | `c06-horizontal-sinmapa.jpg` | 2048×1536 | 21,1 % | — |
| GPS fuera de la suerte (ámbar) | `c07-gps-fuera.jpg` | | | |
| GPS aproximada (sin punto) | `c08-gps-aproximada.jpg` | | | |
| Sin ubicación | `c09-sin-ubicacion.jpg` | | | |

La variante Técnica agrega variedad, edad, autor, ID y SHA. La vista previa en la evidencia está en
`c20-evidencia-vista-previa.jpg`. Las medidas completas están en `qa-visitas-etiquetas.json`.

## 6. Posición del minimapa

- A la derecha del texto del pie, alineado arriba. Ancho `mapWidth(W)` = 18 % del ancho de la foto, acotado al 15–22 %:
  276 px en una foto vertical de 1536 px y 369 px en una horizontal de 2048 px.
- Alto entre 0,7 y 1,1 veces el ancho, ajustado al alto del texto (`footerLayout`). El mapa nunca hace crecer el pie
  más allá de lo que exige el texto.
- Contenido:
  - La suerte resaltada y las vecinas en gris.
  - El contorno como unión de fragmentos (`geo-draw.js` `drawUnion`, rasterizado sin líneas internas).
  - La flecha de norte.
  - El punto de toma, solo si es verificable.
- Sin geometrías en caché, o con la variante «Sin mapa», no se reserva espacio: no queda un recuadro vacío.

## 7. Prueba de ausencia de bloques vacíos

`tools/qa-visitas-etiquetas.cjs` divide el pie en celdas de 32 px y exige:
- **0 celdas** con más del 85 % de píxeles blancos;
- ninguna franja vacía mayor de 90 unidades.

Resultado de las 12 etiquetas: `whiteFrac = 0` en todas y franja vacía máxima de 40–68 unidades (ver el JSON).

## 8. Mapas de finca

`d02-mapa-finca.jpg` muestra:
- el contorno de la finca como unión de sus suertes (capa de trazo grueso detrás y relleno opaco encima, sin líneas
  internas de fragmentos);
- las suertes con registros resaltadas;
- la flecha de norte, la barra de escala (1-2-5) y la leyenda;
- los puntos GPS numerados por hora, con su tabla de coordenadas.

Solo se dibujan ubicaciones verificables: nunca posiciones aproximadas ni centroides.

## 9. Informes

| Archivo | Contenido |
|---------|-----------|
| `d01-informe-visita.jpg` | Informe de visita en color |
| `d03-informe-visita-color.pdf` | PDF del informe de visita impreso desde Chromium |
| `d04-informe-visita-gris.jpg` | Informe de visita en escala de grises |
| `d06-informe-hallazgo.jpg` | Informe de hallazgo |
| `d07-expediente-productor.jpg` | Expediente del productor, con mapa y cronología |
| `d09-agenda.jpg` | Agenda: solo pendientes reales |

Impresión:
- Los títulos no quedan huérfanos y las filas no se parten.
- El encabezado de las tablas se repite en cada página.
- Los colores se imprimen exactos (`print-color-adjust`).

## 10. Flujo de solicitudes

1. Abrir «Registrar», elegir «Solicitud» y el tipo (`b02-solicitud-formulario.jpg`).
2. Agregar conceptos: buscar en el catálogo SIAGRI o, si no está, ingresarlo a mano (queda marcado «manual»).
   Cantidad, unidad y área por concepto.
3. Elegir la asociación: independiente, visita existente, registrar visita, registrar atención o vincular después.
4. En la ficha (`b03-solicitud-ficha.jpg`), registrar el estado operativo.
5. Opcionalmente, registrar reservas SIAGRI y entregas parciales (`e01-reservas-entregas.jpg`):
   - Varias reservas por solicitud. Un número duplicado se rechaza.
   - Una entrega no puede superar lo pendiente ni incluir conceptos fuera de la reserva.
   - La anulación exige un motivo.
6. Solicitado, reservado, entregado y ejecución agronómica se presentan como datos distintos.

## 11. Flujo de atención

1. Abrir «Registrar», elegir «Atención» y el medio: Teléfono, WhatsApp, Oficina, Reunión, Campo u Otro
   (`b04-atencion-telefono.jpg`).
2. Registrar el productor, el motivo, los acuerdos y, opcionalmente, compromisos y solicitudes vinculadas.
3. Una atención fuera de campo **no suma** visita de campo. Tiene un único estado («Registrada»).

## 12. Ejemplo de documento

`e03-soportes.jpg` muestra un documento sintético (imagen generada con PIL) adjunto a una solicitud:
- Tipo «Comprobante de reserva SIAGRI», asociado a una reserva (el segundo caso de la QA es un «Acta o minuta»).
- Copia optimizada dentro del rango de 150–500 KB.
- SHA-256 del original y modo «app».

El documento se abre, se retira y se restaura, y se incluye en el respaldo ZIP. La verificación está en
`tools/qa-visitas-documentos.cjs` (10 comprobaciones).

## 13. Demostración del seguimiento opcional

Ver `02-despues-hallazgo.jpg`:
- La recomendación queda «Emitida».
- El hallazgo sigue «Registrado».
- «Seguimiento · opcional · no activado».
- La agenda no muestra pendientes.

Si el técnico decide activar el seguimiento (fecha, motivo y responsable), aparece como pendiente real. Desde ahí se
puede reprogramar, marcar como realizado o retirar, con historial. Lo prueban `tests/visitas-rules.test.mjs` y
`tools/qa-visitas.cjs`.

## 14. Indicadores

`rules.js` `indicators()` cuenta cada registro una sola vez, en su propia categoría (`b06-inicio-indicadores.jpg`):

- **Actividad**
  - Visitas de campo.
  - Atenciones fuera de campo y atenciones en campo.
  - Hallazgos y evidencias.
  - Recomendaciones.
- **Solicitudes**
  - Solicitudes recibidas y gestionadas.
  - Reservas no anuladas.
- **Alcance:** productores, fincas y suertes, como conjuntos únicos.
- **Seguimiento**
  - Seguimientos programados y realizados.
  - Pendientes reales.
  - Vencidos.

Una solicitud asociada a una atención sigue siendo una solicitud, y un hallazgo de una visita no suma otra visita.

## 15. QA, riesgos, SHA, PR, Release Gate y preview

**Verificado en este entorno**, con Chromium headless y datos sintéticos:

| Suite | Resultado |
|-------|-----------|
| Pruebas unitarias (`node --test tests/*.test.mjs`) | 211/211 |
| `qa-visitas.cjs` | 28/28 |
| `qa-visitas-evidencias.cjs` | 6/6 |
| `qa-visitas-solicitudes.cjs` | 10/10 |
| `qa-visitas-etiquetas.cjs` | 8/8 |
| `qa-visitas-informes.cjs` | 7/7 |
| `qa-visitas-documentos.cjs` | 10/10 |
| `qa-visitas-migracion.cjs` | 8/8 (v1, v2 y v3 → v4 sin pérdida) |
| `qa-visitas-remoto.cjs` | 17/17 |
| `qa-visitas-sync.cjs` | 10/10 |
| `qa-visitas-update.cjs` | 6/6 |
| Infra (`infra/visitas`, PostgreSQL 16 real y Worker) | 81/81 |
| `tools/check-release-policy.mjs` y Release Gate local | OK |

**No verificado aquí.** Requiere infraestructura real o dispositivos, así que no se declara aprobado:
- CPU real del Worker en Cloudflare. Procedimiento en `infra/visitas/CPU_WORKER_WORK.md`. **No se afirma cumplimiento
  del plan Free.**
- Aplicación de la propuesta de documentos en Supabase QA y `ACCEPT_DOCUMENTS=1`, según `infra/visitas/DOCUMENTOS_WORK.md`.
- Escritura en una carpeta local mediante File System Access: exige un gesto del usuario y un navegador compatible.
  En QA solo se verificaron la detección y el modo de reserva.
- Teléfonos reales (Android e iOS): cámara, GPS, impresión y comportamiento offline prolongado.

**Riesgos**

| Riesgo | Mitigación |
|--------|------------|
| Documentos solo locales hasta que se apruebe el backend | Incluidos en el respaldo ZIP; el modo híbrido permite guardar también en carpeta |
| Rasterizado del contorno en teléfonos de gama baja | Tamaño acotado; la etiqueta se genera sin mapa si las geometrías tardan más de 2,5 s |
| Catálogo SIAGRI desactualizado | Ingreso manual marcado; regenerable con `tools/visitas-catalogo-siagri.mjs` |
| Lotes de 5 pueden requerir más llamadas | CLI con pausas; `RECONCILE_DEFAULT_LIMIT` reversible sin desplegar |

**Referencias**
- PR: https://github.com/montealtoc7/negocios_de_cana_casur_app/pull/79
- Preview: https://pr-79.casur-maestro-ux-review.pages.dev/Negocios_de_Cana_CASUR_APP/modules/visitas/. Se actualiza solo
  con autorización explícita para la rama `preview-deploy/**`.

## 16. Documentación

| Archivo | Contenido |
|---------|-----------|
| Este documento | Entregables 1–15 |
| `docs/VISITAS_CONTINUIDAD.md` | Documento maestro de continuidad (sin secretos) |
| `docs/CHANGELOG.md` | Entrada 1.5.0 |
| `infra/visitas/DOCUMENTOS_WORK.md` | Aplicar o revertir la propuesta de documentos en QA |
| `infra/visitas/CPU_WORKER_WORK.md` | Medición de CPU del Worker |
