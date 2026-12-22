# Visitas UX05: auditoría y propuesta técnica

Fecha: 22-Dic-2026 · Para revisión conjunta del propietario y ChatGPT · **No se modificó código, datos, Supabase, Worker ni R2.**

## Resumen para decidir

Visitas tiene una base sólida: captura sin conexión, cola persistente, hashes, conflictos y respaldos comprobables. No hace falta rehacerla. UX05 debe completar lo que falta y corregir cuatro problemas que hoy pueden dañar datos o hacer perder trabajo:

1. **Registra en la hacienda equivocada.** La última suerte elegida nunca vence y le gana al GPS. Con el teléfono en otra hacienda y ±6 m de precisión, el hallazgo se creó en la suerte elegida 82 días antes.
2. **Lo ya emitido no se puede corregir.** Recomendaciones, solicitudes, compromisos y atenciones no se editan ni se eliminan desde la app. Tampoco se eliminan visitas ni fotos, y no hay papelera.
3. **Se pierde trabajo y contexto al volver.** Una atención a medio escribir se borra sin aviso. Se pierden la búsqueda, la posición de la lista y la suerte abierta en el mapa.
4. **La foto y su ficha viajan juntas.** Si el archivo no sube, la ficha tampoco. Por eso hoy no puede existir una foto «solo local» sincronizada.

**La compresión tiene una trampa.** Si se implementa de la forma más directa, la app instalada hoy (1.10.0) **borra del teléfono el original** al recibir de vuelta su propio registro. Lo reproduje. Hay otra forma que lo conserva, también comprobada, y es la que propongo (punto 5).

**Costo:** todo cabe en US$0. Se necesita una migración SQL pequeña para las fotos solo locales. Las demás funciones obligatorias no requieren cambios de servidor.

### Decisiones que necesito

| # | Decisión | Mi recomendación |
|---|---|---|
| D1 | ¿Cómo identificar original y copia en la nube? | `sha256` = archivo de la nube; `originalSha256` = original. Única variante probada que conserva el original en la app actual. |
| D2 | ¿Autorizás diseñar y probar la migración M1, que permite fichas sin archivo? | Sí, primero en base aislada. Aplicarla requiere otra autorización. |
| D3 | Destino predeterminado de las fotos nuevas | «Teléfono y nube». Una foto solo local se pierde con el teléfono. |
| D4 | ¿Cuándo vence una suerte elegida a mano? | Al cambiar el día, tras 4 horas sin uso, o cuando el GPS confirma otra suerte y vos lo aceptás. Las 4 horas son un valor inicial ajustable. |
| D5 | Nombre del documento para productores | «Ficha de atención». |
| D6 | Texto de la etapa del cultivo | «Etapa de referencia por edad: Maduración» y, si se corrigió en campo, «Etapa observada: …». Los rangos no cambian. |
| D7 | ¿Los informes de gestión pueden llevar una línea de alcance y actualización? | Sí, como excepción escrita al estándar editorial. La ficha del productor no la lleva. |
| D8 | Fechas de inicio y fin de la zafra para el filtro «Zafra actual» | Las tenés que definir vos. No encontré esas fechas en Visitas y no las voy a suponer. |
| D9 | ¿Quitar copias de R2 entra en UX05? | Dejarlo para el final (F7). Es la única operación que destruye archivos y requiere Worker y SQL. |

### Cómo leer las evidencias

- **Reproducido:** ocurrió al ejecutar la app 1.10.0 en Chromium aislado, con datos sintéticos y servidor simulado.
- **Código:** se ve directamente en el código o en el SQL del repositorio, pero no lo ejecuté.
- **Hipótesis:** probable y sin comprobar. Requiere teléfono real, medición o consulta.

Las rutas sin carpeta son de `modules/visitas/js/`. Los guiones y resultados están en `docs/evidencias-visitas-ux05/reproduccion/`.

---

## 1. Rama, commit, versiones y estado real

| Elemento | Verificado el 22-Dic-2026 |
|---|---|
| Rama oficial | `main` = `8e0612af1a064e206d236fba99187e541ff0da5d` (PR #84). Coincide con tu referencia. |
| Rama de este trabajo | `claude/affectionate-knuth-0c92m2`, creada desde ese commit. Solo agrega documentación. |
| Versiones | App Maestra 1.7.4 · Visitas 1.10.0 |
| Publicado en GitHub Pages | `releaseId` `1.7.4-9c4f1753fdee5aa6`, igual al del repositorio |
| PR recientes | #83 (UX04, código) y #84 (puesta en producción, sin código) |
| PR abiertas | 19, de octubre, todas de Producción o TCH. **Ninguna toca Visitas ni su backend.** |
| Pruebas de la app | 323: 321 correctas, 0 fallas, 2 omitidas |
| Pruebas del backend | 198 de 198 correctas, con PostgreSQL local |

**Lo que no pude verificar:** no consulté Supabase, Cloudflare ni R2 reales. El estado desplegado sale de la documentación, que tiene dos puntos por aclarar antes de tocar el servidor:

- `VISITAS_CONTINUIDAD.md` dice Worker 1.5.5 desplegado; `VISITAS_V164_CIERRE.md` dice 1.5.6.
- No hallé una confirmación explícita de que la migración `20261215000100` (reserva de tamaño) esté aplicada.

También conviene saber que **el repositorio es público**. Este documento y los prototipos no incluyen datos reales de productores ni de producción.

## 2. Funcionalidades y archivos responsables

| Función | Archivos | Estado |
|---|---|---|
| Rutas, arranque, cabecera | `app.js` | Funciona; no conserva contexto |
| Inicio, Registrar, hallazgo, evidencia | `views-main.js` | Completo; pantalla de evidencia muy cargada |
| Mapa | `views-map.js`, `shared/geo` | Completo; pierde selección y encuadre |
| Productores y expediente | `views-dossier.js`, `dossier-metrics.js` | Completo; pierde búsqueda |
| Visitas, seguimiento, informes, datos | `views-more.js` | Completo; archivo muy grande (776 líneas) |
| Solicitudes y atenciones | `views-requests.js`, `views-supports.js` | Se crean y avanzan; no se editan |
| Modelo y reglas | `model.js`, `rules.js` | Sólido; hay edición preparada sin pantalla |
| Base local y cola | `store.js` | Sólido |
| Sincronización | `sync.js` | Sólido para registros; rígido para fotos |
| Fotos, GPS, etiquetas | `photos.js`, `geo.js`, `labels.js`, `label-model.js` | Completo; sin copia reducida ni dibujo sobre la foto |
| Informes y Excel | `reports.js`, `report-engine.js`, `xlsx.js` | PDF por impresión; Excel limitado |
| Respaldo y protección | `backup.js`, `protection.js`, `documents.js` | Muy completo |
| Etapa del cultivo | `agro.js` | Rangos declarados preliminares |
| Servidor | `infra/visitas/worker/src/index.js`, `infra/visitas/supabase/` | Completo; no tiene borrado de archivos |

**Existe, pero cuesta encontrarlo:** corregir visitas cerradas (dentro de un desplegable), vincular y desvincular, identificar una foto, corregir la etapa del cultivo, resolver conflictos e importar de la galería.

**Preparado y nunca conectado:** `saveFollowup` (`model.js:190`) ya guarda ediciones con historial, pero ninguna pantalla la usa. Es la base para editar recomendaciones.

**Duplicado o fragmentado:** un mismo hallazgo produce dos documentos distintos (ficha en imagen e informe). Hay cuatro armadores de cronología, tres dibujantes de mapa y tres listas de títulos que no coinciden entre sí.

## 3. Diagnóstico de cada problema

### Integridad y pérdida de trabajo

| # | Hallazgo | Evidencia | Consecuencia |
|---|---|---|---|
| 1 | Destino guardado sin vencimiento y con prioridad sobre el GPS (`model.js:19-35`) | **Reproducido** | Registro en la hacienda equivocada, con las coordenadas de la correcta. Solo aparece un aviso pequeño. |
| 2 | Crear una visita, o registrar desde una visita, un expediente, una suerte o el mapa, cambia ese destino en silencio (`views-more.js:80`, `:129`; `views-dossier.js:272`, `:368`; `views-map.js:280`) | Código | Un registro puntual en otra hacienda define dónde se guardará lo próximo |
| 3 | «Atención» sin borrador ni aviso | **Reproducido** | Se pierde todo el texto al tocar Atrás. Solicitud, seguimiento y visita nueva tampoco tienen protección (código). |
| 4 | Doble toque crea dos visitas | **Reproducido** a 80 y 150 ms | Visitas duplicadas |
| 5 | Hallazgo, recomendación, atención y compromiso se duplican solo si los dos toques caen en el mismo instante (0 ms); no a partir de 30 ms | **Reproducido** | Riesgo menor que el de visitas, pero sin protección |
| 6 | La categoría de una foto no se puede quitar (`views-main.js:456`) | **Reproducido** | La pantalla dice «Sin categoría» y el dato sigue igual |
| 7 | «Conservar la versión del servidor» en una visita descarta su instantánea original archivada (`sync.js:543`) | Código | Pérdida de historial local |
| 8 | Vincular no compara suertes (`rules.js:129`) | Código | Foto de una suerte en la visita de otra, sin aviso |

![Estado actual: el GPS indica otra finca y la app sigue en la selección anterior](evidencias-visitas-ux05/hoy-destino-viejo.jpg)

### Edición, eliminación y navegación

| # | Hallazgo | Evidencia |
|---|---|---|
| 9 | Solo los hallazgos se eliminan. Se restauran únicamente desde un aviso que desaparece. No hay papelera ni aviso de relaciones. | Código |
| 10 | Recomendaciones, solicitudes, compromisos y atenciones no se editan. El texto de una recomendación nueva usa una sola línea. | Código |
| 11 | La app 1.10.0 **seguiría mostrando** seguimientos y fotos eliminados por una versión nueva (`model.js:237-242`) | **Reproducido** |
| 12 | Atrás con una hoja abierta navega la página de fondo y **deja la hoja encima** | **Reproducido** |
| 13 | Productores: al volver, se pierden búsqueda y posición (de «san» en 900 px a vacío en 0) | **Reproducido** |
| 14 | Mapa: al volver, reaparece la suerte de la dirección inicial y no la última abierta | **Reproducido** |
| 15 | Desde una visita no se puede agregar un hallazgo, foto o seguimiento ya existente | Código |
| 16 | El selector de vínculos muestra 40 registros, sin búsqueda | Código |

### Fotos, informes y sincronización

| # | Hallazgo | Evidencia |
|---|---|---|
| 17 | Se sube el original completo, hasta 25 MB. No existe copia reducida. | Código |
| 18 | Si el archivo no sube, la ficha queda sin sincronizar | **Reproducido** con cuota agotada |
| 19 | Una foto sin archivo en la nube se vuelve a pedir en cada ciclo, sin límite de intentos | **Reproducido** |
| 20 | La foto etiquetada sale reducida: original 4000 × 3000, resultado 2048 × 1913 con pie | **Reproducido** |
| 21 | Excel omite los conceptos de las solicitudes actuales, reservas, entregas y las suertes adicionales. Las fechas son texto. | Código y salida generada |
| 22 | Filtrar por «Visitas» hace que el informe del período imprima «0 hallazgos» por visita | Código y función ejecutada |
| 23 | El informe de visita omite el diagnóstico | Código |
| 24 | Los informes no dicen si hay datos sin sincronizar, y las fotos sin imagen se omiten sin avisar | Código |
| 25 | «Maduración probable (probable por edad)»: el nombre ya incluye «probable» y se repite en pantalla, ficha e informe | Código y muestras |
| 26 | Aparecen «técnico», referencias internas, SHA-256, «GPS de la cámara», coordenadas repetidas, secciones vacías y notas metodológicas | Código y muestras. Varias incumplen el estándar editorial vigente. |

### Hipótesis por comprobar en teléfono

- Un informe con muchas fotos carga todos los originales a la vez y podría agotar la memoria.
- En iPhone, compartir podría fallar si generar la imagen tarda; la app descargaría el archivo sin explicarlo.
- Las fechas de cámara podrían correrse si el teléfono no usa la hora de Managua.

## 4. Datos, relaciones y sincronización

```mermaid
flowchart LR
  F[Formulario] --> DB[(IndexedDB)]
  DB --> Q[Cola de envío]
  Q -->|1. archivo| W[Worker]
  Q -->|2. ficha| W
  W --> R2[(R2: archivos)]
  W --> S[(Supabase: registros y cuotas)]
  S -->|cambios| DB
  R2 -->|originales faltantes| DB
```

- **Entidades sincronizadas:** visitas, hallazgos, seguimientos y fotos. Los seguimientos agrupan recomendaciones, solicitudes, compromisos y atenciones. Documentos y respaldos son locales.
- **Relaciones:** el registro hijo guarda el identificador del padre. Cada cambio queda en `linkHistory`.
- **Conflictos:** cada envío declara la revisión de la que partió. Si el servidor tiene otra, devuelve conflicto y no pisa nada.
- **Eliminación:** el servidor ya admite eliminación lógica en cualquier registro. Un equipo atrasado recibe conflicto y **no resucita** el registro por su cuenta.
- **Límites:** la auditoría del servidor guarda quién y cuándo, pero no el contenido anterior. Los vínculos no se validan en el servidor, salvo en documentos.
- **Regla que hay que mantener:** nunca borrar físicamente una fila. Si falta, el servidor acepta de nuevo el registro de un equipo atrasado.

## 5. Captura, almacenamiento y exportación de fotos

**Hoy:** el original se guarda intacto en IndexedDB, con SHA-256 y miniatura. Ese hash identifica a la vez el original local, el archivo remoto, su confirmación y el respaldo. Separar original y copia obliga a cambiar esa regla con cuidado.

### La prueba de compatibilidad

Simulé que la app 1.10.0 recibe de vuelta registros en los dos formatos posibles:

| Formato | ¿La 1.10.0 conserva el original? |
|---|---|
| El teléfono guarda `sha256` = original y el servidor devuelve `sha256` = copia | **No. El original se pierde.** |
| Teléfono y servidor guardan lo mismo: `sha256` = copia, `originalSha256` = original | **Sí** |
| Ficha solo local, sin `sha256` | Se recibe, abre sin errores en cinco pantallas y no provoca descargas |

### Diseño propuesto

| Archivo | Dónde vive | Identidad | Regla |
|---|---|---|---|
| **A. Original** | Teléfono que lo capturó | `originalSha256` | Nunca se modifica, recomprime ni reemplaza |
| **B. Copia optimizada** | Teléfono hasta confirmarse; luego R2 | `sha256` | JPEG, **≤ 2.000.000 bytes** |
| **C. Etiquetada** | Se genera al compartir | No se guarda | Desde el original si está; si no, avisa |

Las fotos ya existentes no se tocan. Al no tener `originalSha256`, la app sabe que su archivo en la nube es el original.

**Compresión adaptativa.** Empieza en 2560 px y calidad 85 %. Si supera el límite, baja la calidad hasta 70 %. Si no alcanza, reduce el tamaño y vuelve a probar. Resultados con imágenes sintéticas en una PC:

| Original | Intentos | Copia final |
|---|---|---|
| 4000 × 3000, 6,2 MB | 1 | 2560 × 1920, 1,09 MB |
| 4000 × 3000, ruido extremo, 10,7 MB | 5 | 2176 × 1632, 1,70 MB |
| 8000 × 6000, 30,0 MB | 1 | 2560 × 1920, 1,24 MB |

Demuestra que el método cumple el límite. **No** mide rapidez ni memoria en teléfono; eso va en la fase F3 con equipos reales. Si el original ya pesa 2 MB o menos y es JPEG, se sube tal cual.

**Reglas de honestidad:** la fecha, el GPS y la suerte se guardan en la ficha, no dependen del EXIF. La app dirá «guardada en Visitas, en este teléfono», nunca «en tu galería», salvo que hayas exportado el archivo.

## 6. Propuesta por bloque

Los prototipos citados están en el punto 9.

### A. Edición, eliminación y recuperación (P2, P3)

- Un menú único con las mismas acciones y el mismo orden: Editar, Copiar, Vincular, Compartir, Historial, Eliminar.
- Editor ampliado, con borrador y copiar, para todo texto largo.
- Editar una recomendación ejecutada conserva la versión anterior y lo indica.
- Un solo guardián de guardado evita el doble toque. El identificador se crea al abrir el formulario, así repetir el guardado no crea otro registro.
- Duplicados: aviso sin bloqueo al comparar texto normalizado en la misma suerte o hallazgo.
- Eliminar muestra las relaciones y conserva los registros relacionados.
- **Los hijos no se modifican al eliminar el padre.** La pantalla muestra «visita eliminada», y restaurar devuelve los vínculos sin reescribir nada.
- Papelera central para los cuatro tipos de registro, sin vaciado automático.
- Conflicto con un registro eliminado: pantalla propia con tres salidas.
- Autoría, fechas de creación, identificadores e historial se muestran, pero no se editan.

### B. Vinculación (P5)

- «Agregar existente» en visita, hallazgo y seguimiento, con búsqueda y selección múltiple.
- Productor distinto: no se permite. Suerte distinta: pide elegir cómo resolverlo.
- Cada evidencia puede pertenecer a una visita, un hallazgo y un seguimiento a la vez. No se copia.

### C. Ubicación (P1)

Separa tres datos: **dónde estás** (GPS), **qué elegiste** (con vencimiento) y **la última atendida** (solo referencia).

| Situación | Comportamiento |
|---|---|
| Una suerte clara, precisión ≤ 25 m | La propone al abrir |
| Lindero o precisión insuficiente | Muestra candidatas; el motor ya las calcula |
| Ninguna coincidencia | «Fuera de una suerte identificada» |
| Sin permiso, sin señal o PC | Catálogo y última atendida, rotulada |
| GPS contradice tu selección | Pregunta una vez, antes del primer registro |
| Formulario abierto | Nunca cambia de suerte |

Los umbrales actuales se mantienen. El GPS se apaga al ocultar la app, como hoy, y también al lograr una lectura estable fuera del mapa. Volverá a leer al regresar o al tocar «Actualizar ubicación».

### D. Navegación

- Las hojas, menús y visores agregan un paso al historial: Atrás los cierra primero.
- Cada pantalla recuerda filtros, búsqueda, posición, suerte, zoom y encuadre.
- Atrás en pantalla lleva al lugar de origen; si se entró por enlace directo, al nivel superior.
- Borrador automático en todos los formularios, con aviso para retomarlo.

### E y F. Fotos y sincronización selectiva (P4)

- Diseño del punto 5. La ficha se envía aunque el archivo espere o sea solo local.
- Destino por foto, por selección múltiple y predeterminado, con los seis estados que pediste.
- El teléfono comprueba tu elección justo antes de subir. Si pasó a solo local, no se envía.
- Las fotos solo locales no reservan cuota ni se descargan en otros equipos.
- «Retirar datos» exige un respaldo comprobado de cada original que solo exista en ese teléfono.
- Un archivo inexistente se marca «no disponible» y deja de pedirse; hay reintento manual.

### G. Etiquetado (P6)

- Se conservan las variantes Compacta, Técnica y Sin mapa como plantillas.
- Selección de los doce campos pedidos, con observación, diagnóstico y recomendación separados.
- Texto en pie o costado, nunca sobre la foto. Diseños vertical y horizontal.
- Dibujo nuevo: flecha, círculo, trazo y texto. Se guarda como datos, no dentro del original.
- Salida en resolución original como archivo, o liviana para chat. Nunca se envía sola.

### H. Documentos (P7)

| Documento | Lector | Contiene | No contiene |
|---|---|---|---|
| **Ficha de atención** | Productor | Productor, hacienda, suerte, foto grande, observación, diagnóstico, recomendación, próxima revisión | Referencias internas, historial, coordenadas, secciones vacías, método |
| **Informe de gestión** | Gerencia | Indicadores, tablas, pendientes, alcance | Eventos técnicos, huellas digitales |
| **Expediente interno** | Equipo de caña | Todo: historial, versiones, integridad, vínculos | Nada se oculta |

- Los tres salen de una sola fuente, lo que elimina la fragmentación del punto 2.
- La «Integridad histórica» pasa al expediente interno: contradice el estándar en documentos para productores.
- **Etapa del cultivo:** cambia el texto, no el cálculo ni los registros guardados. Los rangos siguen declarados como preliminares en la documentación hasta que los valides.
- PDF generado en el teléfono. `ACCEPT_DOCUMENTS` sigue en 0.

### I. Centro de informes (P8)

- Una sola consulta alimenta pantalla, PDF y Excel, con todos los filtros pedidos y seis períodos.
- Excel con las diez hojas pedidas, fechas y números reales, filtros y encabezado fijo. Agrego dos hojas, Reservas y Entregas, porque hoy esos datos no se exportan.
- Cada registro se cuenta una vez, por identificador. Una prueba compara pantalla, PDF y Excel.
- Si hay pendientes o el equipo está atrasado, el informe lo dice.

### J. Evidencia rápida (P4)

Una sola pantalla: foto, suerte, texto, categoría, dibujo, destino y guardar. Visita y hallazgo son opcionales. Vincular después no duplica.

### K. Datos y almacenamiento (P9)

- Muestra registros, originales, copias, solo locales, pendientes, errores, papelera, cuota y última sincronización.
- Separa «contabilizado por el servidor» de «medido en Cloudflare». La app solo conoce lo primero.
- Exporta originales con su huella, reutilizando el respaldo ZIP.
- La cifra histórica que citaste no se tomó como vigente. Hay que repetir la consulta al iniciar F3.

### L. Interfaz

- Se conservan las cinco secciones, los colores, la tipografía y las ilustraciones.
- La pantalla de evidencia baja de siete botones apilados a dos acciones principales y un menú.
- Historial en lenguaje natural: «Cambiaste la recomendación el 18-Dic», no nombres de campos.
- Controles de 44 px o más, contraste para sol directo, etiquetas para lector de pantalla y foco visible.

## 7. Alternativas arquitectónicas

| Decisión | Alternativa | Ventaja | Riesgo | Resultado |
|---|---|---|---|---|
| **Identidad de la copia** | `sha256` = copia, `originalSha256` = original | Sin cambios de servidor; la 1.10.0 conserva el original | El nombre del campo cambia de sentido en fotos nuevas | **Recomendada** |
| | Campo nuevo `cloudSha256` | Nombres más claros | Cambia permisos, índices y lecturas en SQL | Descartada |
| | Traducir el hash solo al enviar | Sin cambio local | **Pierde el original en la 1.10.0** | Prohibida |
| **Ficha solo local** | Migración M1: ficha sin archivo | Estado explícito y verificable | Requiere migración | **Recomendada** |
| | No sincronizar la ficha | Sin servidor | Incumple tu requisito | Descartada |
| | Subir la miniatura como si fuera la foto | Sin servidor | Sube algo que pediste no subir | Descartada |
| **Hijos al eliminar un padre** | No tocarlos y resolver al leer | Restaurar es exacto; sin envíos en cadena | Cada pantalla debe tratar al padre eliminado | **Recomendada** |
| | Desvincularlos | Datos simples | Restaurar exige rehacer vínculos; más conflictos | Descartada |
| | Eliminar en cascada | Rápido | Pérdida silenciosa | Prohibida |
| **Límite de 2 MB** | En la app y, para fotos nuevas, en M1 | No bloquea a la 1.10.0 | El Worker todavía recibiría un archivo mayor | **Recomendada** |
| | Bajar el límite global del Worker | Estricto | La 1.10.0 no podría subir sus fotos | Cuando no queden equipos viejos |
| **PDF compartible** | jsPDF, que ya está en Producción | Un archivo real para compartir, sin dependencia nueva | Hay que resolver tipografía y paginación | **Recomendada para la ficha** |
| | Impresión del navegador | Texto y mapas nítidos | No permite compartir en un toque | Se mantiene para informes largos |
| **Etiqueta** | JPEG de alta calidad, resolución original | Archivo razonable | Recomprime la imagen | **Predeterminada** |
| | PNG | Sin pérdida adicional | Archivos mucho mayores y más memoria | Opción manual |

## 8. Propuestas propias

1. **Cliente tolerante primero.** Una versión previa, casi invisible, que entienda los formatos nuevos antes de que alguien los escriba. Es lo que hace seguro todo lo demás.
2. **Aviso de coherencia.** Señalar registros cuya ubicación quedó fuera de su suerte, para revisarlos. Nunca se corrigen solos.
3. **Bandeja «Por ordenar».** Evidencias sin suerte, sin vínculo o sin descripción.
4. **Plantillas de recomendación.** Textos que vos guardás y reutilizás. La app no redacta recomendaciones.
5. **Descarga a pedido.** Hoy cada equipo baja todos los originales, hasta 300 por ciclo. Propongo mostrar la copia al abrirla y ofrecer «descargar todo».
6. **Recordatorio de respaldo** cuando haya fotos solo locales sin respaldo comprobado.

### Propuestas del pedido que conviene ajustar

| Pedido | Riesgo | Ajuste |
|---|---|---|
| Priorizar el GPS al abrir | En un lindero asigna la suerte vecina | Proponer solo con lectura clara; si no, candidatas |
| Foto solo local | Se pierde con el teléfono o al borrar datos del navegador | Aviso, contador y respaldo |
| Eliminar visitas cerradas | Deja recomendaciones sin contexto | Conservar relacionados y mostrar consecuencias |
| Quitar la copia de R2 | Un equipo con el archivo podría subirlo otra vez; otro registro podría usarlo | Operación aparte, última fase |
| Editar una recomendación emitida | El productor puede tener la versión anterior | Conservar versiones y marcar «editada» |
| Composición sin pérdida | En fotos grandes puede agotar la memoria | Alta calidad por defecto, PNG opcional |
| Informe «completo» | Un equipo solo conoce lo que ha recibido | Declarar alcance y última sincronización |

## 9. Prototipos de pantallas críticas

Maquetas estáticas, con datos ficticios. Versión navegable: `docs/evidencias-visitas-ux05/prototipos.html`.

<!--PROTOTIPOS-->
**P1. Contexto de trabajo**
![P1](evidencias-visitas-ux05/p1-contexto.jpg)

**P2. Edición, copia y duplicados**
![P2](evidencias-visitas-ux05/p2-editar.jpg)

**P3. Eliminación y papelera**
![P3](evidencias-visitas-ux05/p3-eliminar.jpg)

**P4. Evidencia rápida y destino del archivo**
![P4](evidencias-visitas-ux05/p4-evidencia.jpg)

**P5. Vinculación**
![P5](evidencias-visitas-ux05/p5-vincular.jpg)

**P6. Foto etiquetada**
![P6](evidencias-visitas-ux05/p6-etiqueta.jpg)

**P7. Ficha de atención**
![P7](evidencias-visitas-ux05/p7-ficha.jpg)

**P8. Centro de informes**
![P8](evidencias-visitas-ux05/p8-informes.jpg)

**P9. Datos y almacenamiento**
![P9](evidencias-visitas-ux05/p9-datos.jpg)
<!--/PROTOTIPOS-->

## 10. Cambios por componente

| Bloque | App | Worker | Supabase |
|---|---|---|---|
| A. Editar, eliminar, restaurar | Sí | No | No. Se agregan pruebas de eliminación. |
| B. Vincular | Sí | No | No |
| C, D. GPS y navegación | Sí | No | No |
| E. Copia optimizada | Sí | No | No es imprescindible; M1 refuerza el límite |
| F. Solo local | Sí | No | **M1** |
| G, H, I, J, L | Sí | No | No |
| K. Datos y cuotas | Sí | No; usa `/v1/quota` | No |
| Quitar copias de R2 | Sí | **Punto de acceso nuevo** | **M2** |

No hay cambios en Riego, Inventario, Producción, Maestro Central ni catálogos. jsPDF se copiaría a una carpeta compartida, sin modificar Producción.

## 11. Migraciones

| Migración | Contenido | Necesaria para |
|---|---|---|
| Base local v6 | Almacén de borradores y copias pendientes. Solo agrega; no convierte registros. | F1 y F3 |
| **M1** en Supabase | Admite fotos sin `sha256` solo si declaran `cloudPolicy: "local"` y un `originalSha256` válido. Para fotos con `originalSha256`, rechaza archivos registrados de más de 2.000.000 bytes. Todo lo demás queda igual. | F4 |
| **M2** en Supabase | Retiro de archivos con conteo de referencias, posesión y cuota | F7, opcional |

Ambas llevarían su reversión y pruebas en PostgreSQL aislado. M1 modifica una función que la propuesta r3 ya modificó en producción, así que **antes hay que comparar la función real con la del repositorio**. Supabase es compartido con Riego e Inventario; M1 solo tocaría el esquema `visitas`.

## 12. Compatibilidad y reversión

**Orden obligatorio:** primero todos los equipos con el cliente tolerante, luego la escritura de formatos nuevos.

| Riesgo con la app 1.10.0 | Medida |
|---|---|
| Muestra seguimientos eliminados | Escribir también `removedFromVisit: true`, que la 1.10.0 ya respeta |
| Muestra fotos eliminadas | No tiene remedio en 1.10.0. Hay que actualizar los equipos antes de habilitar esa acción. |
| Pierde el original al comprimir | Formato recomendado en D1, ya probado |
| Pide archivos inexistentes sin parar | Las fichas solo locales viajan sin `sha256` |
| Llama «original» a la copia de la nube | Limitación de texto, sin pérdida de datos; se corrige al actualizar |

**Reversión de la app:** cada fase se puede desactivar con un interruptor sin quitar datos. La 1.10.0 ya sabe abrir una base local más nueva, sin borrar nada, si conserva los almacenes que usa (`store.js:125-139`). Por eso la v6 solo agrega almacenes. Volver a 1.10.0 después de F3 dejaría con error de envío las fotos nuevas que aún no subieron, sin tocar su original. Esto último lo deduzco del código; se ensayará antes de publicar F3.

**Reversión de M1:** solo es segura si no hay fichas solo locales, o si antes se les sube el archivo. El guion lo comprobará y se detendrá si las encuentra.

## 13. Consumo y sostenibilidad en US$0

Límite preventivo del servidor: 8 GB contabilizados (8.000 millones de bytes), por debajo de los 10 GB gratuitos de R2 citados en el proyecto.

| Peso por foto | Fotos que caben en 8 GB |
|---|---|
| 6,9 MB (promedio histórico que citaste) | 1.159 |
| 2 MB (máximo nuevo) | 4.000 |
| 1 MB | 8.000 |
| 0,75 MB | 10.667 |

- **Solicitudes:** con la app abierta, cada equipo hace al menos dos por minuto. El límite gratuito documentado es 100.000 diarias, unas 830 horas de uso por día entre todos los equipos.
- **Riesgo real:** 100 fotos sin archivo, reintentadas cada minuto durante todo el día, sumarían 144.000 solicitudes. Corregir el hallazgo 19 es requisito.
- **Supabase:** la eliminación lógica conserva las filas. Su peso es pequeño frente a las fotos, pero hay que vigilarlo.
- **CPU del Worker:** el proyecto indica que el cumplimiento del plan gratuito **no está certificado**. Archivos de 2 MB en vez de 7 MB deberían ayudar; falta medirlo.

No se propone ningún servicio nuevo.

## 14. Plan por fases

Cada fase es una PR revisable, con pruebas y sin publicación automática.

| Fase | Contenido | Depende de | Autorización adicional |
|---|---|---|---|
| **F0. Base segura** | Cliente tolerante; fin del reintento sin límite; corrección de los hallazgos 6 y 7; pruebas de lo reproducido | Aprobación de este documento | Publicar |
| **F1. Campo confiable** | Ubicación, doble toque, navegación, borradores | F0 | Publicar |
| **F2. Corregir y recuperar** | Edición, eliminación, papelera, vínculos | F0 en todos los equipos | Publicar |
| **F3. Fotos optimizadas** | Copia ≤ 2 MB, original protegido, estados | F0 en todos los equipos; prueba en teléfonos | Publicar |
| **F4. Sincronización selectiva** | Destino por foto, evidencia rápida, fichas sin archivo | F3 y **M1** | Aplicar M1 y publicar |
| **F5. Etiquetas y documentos** | Compositor, dibujo, tres documentos, etapa del cultivo | F3; D5 a D7 | Publicar |
| **F6. Informes y datos** | Centro de informes, Excel, almacenamiento, pulido visual | F2, F4 y D8 | Publicar |
| **F7. Retiro de copias** (opcional) | Quitar de R2 con verificación | F4 y **M2** | Worker, M2 y publicar |

**Recomiendo autorizar primero F0 y F1.** Corrigen el registro en la hacienda equivocada y la pérdida de textos, no necesitan servidor y preparan las demás fases.

## 15. Pruebas y criterios de aceptación

### Lista obligatoria del pedido

| # | Prueba | Se acepta si |
|---|---|---|
| 1 | Editar una recomendación existente | Mismo identificador, revisión +1, versión anterior en el historial, un solo registro |
| 2 | Eliminar y recuperar visitas y hallazgos | Los relacionados no cambian de revisión; al restaurar, los vínculos son idénticos |
| 3 | Vincular y desvincular | Cantidad de registros y fotos sin cambios; `linkHistory` con cada paso |
| 4 | Cambio de hacienda por GPS | Con selección vieja y GPS confiable en otra, ningún registro va a la vieja sin confirmación |
| 5 | Volver conservando contexto | Búsqueda, filtros, posición, suerte y encuadre iguales en Productores, Visitas, Gestión y Mapa |
| 6 | Doble toque | Un registro por formulario con toques a 0, 30, 80, 150 y 300 ms, también con procesador lento |
| 7 | Sincronizar sin subir fotos no autorizadas | Cero subidas del archivo; la ficha aparece en el segundo equipo |
| 8 | Máximo 2 MB | Toda copia nueva ≤ 2.000.000 bytes, con imágenes normales, ruidosas y de 48 MP |
| 9 | Hash del original | Igual al calculado en la captura tras comprimir, sincronizar, recibir y etiquetar |
| 10 | Etiqueta desde el original | Ancho de foto igual al original; si falta, aviso y nombre «copia-optimizada» |
| 11 | PDF y Excel coherentes | Los mismos totales e identificadores en pantalla, PDF y Excel |
| 12 | Funciones existentes | Las 323 pruebas de la app, las 198 del backend y los recorridos UX02 a UX04 siguen pasando |
| 13 | Otros módulos | Ningún archivo de Riego, Inventario, Producción, Maestro o catálogos modificado, salvo la versión publicada |

### Escenarios adicionales

| Escenario | Se acepta si |
|---|---|
| Un equipo sin conexión edita lo que otro eliminó | Aparece el conflicto y nada resucita solo |
| Equipo 1.10.0 y equipo nuevo a la vez | Ningún original se pierde y no hay descargas repetidas |
| Atrás de Android | Cierra hoja, menú y visor antes de navegar |
| Interrupción con formulario abierto | El borrador vuelve completo |
| Cuota agotada | La ficha se sincroniza y el archivo queda en error, sin bloquear el resto |
| «Retirar datos» con fotos solo locales | Se bloquea hasta tener respaldo comprobado |
| Permiso denegado, GPS impreciso, PC | Se puede registrar sin asignación silenciosa |
| Ficha para productor | No contiene SHA, referencias internas, «técnico», «GPS de la cámara» ni secciones vacías |
| M1 y su reversión | Pasan en base aislada, incluida la detención cuando hay fichas solo locales |

**Prueba en equipos reales:** un Android de gama media y la PC, con datos sintéticos, antes de publicar F1, F3 y F5. Medir tiempo y memoria al comprimir, etiquetar y generar PDF. Si hay iPhone en uso, incluir la prueba de compartir.

## Límites de esta auditoría

- No se usaron datos ni servicios de producción.
- No se probó en teléfonos físicos.
- Los hallazgos marcados «Código» no se ejecutaron.
- Los prototipos muestran contenido y flujo; los textos finales y el acabado se ajustan en cada fase.

**Siguiente paso:** revisión de Carlos y ChatGPT, respuesta a D1–D9 y autorización expresa de la primera fase. Hasta entonces no se implementa nada.
