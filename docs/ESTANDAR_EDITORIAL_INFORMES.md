# Estándar editorial de informes PDF/PNG — minimalismo informativo ejecutivo

**Norma permanente del repositorio** (vigente desde el 27-Nov-2026). Se aplica a todo informe que la aplicación
exporte a PDF o PNG: Cronológico y Histórico de Finca y de Suerte (motor de informes,
`modules/produccion/js/report-engine.js` + `report-models.js`) y, desde R3, a los informes múltiples y de Zona.
Todo cambio a un exportador debe cumplirla y mantener verdes sus pruebas editoriales (`tools/qa-informes.cjs` y
`tools/qa-informes-r3.cjs`, con los patrones compartidos de `tools/qa-informes-norma.cjs`).

## 1. Destinatarios

Los informes son para productores, gerencia y administradores de finca. No son auditorías del software. Cada dato
impreso debe tener utilidad para decidir; lo demás se omite.

## 2. Qué se imprime

- **KPI:** solo etiqueta, valor y unidad. Sin texto debajo del valor.
- **Encabezado (uniforme en todos los exportadores):** a la izquierda, logo, título del informe, finca (o finca y
  suerte) y los datos de identificación necesarios: código, zona, tenencia, variedad o tipo de riego cuando
  corresponda, y el período de zafras en los históricos. A la derecha, siempre «Negocios de Caña · CASUR» y debajo
  «Consulta: DD-MMM-AAAA · hora». Todo informe con estimados lleva debajo, y en el
  encabezado de cada página siguiente, una sola línea con la estimación que usa: «Estimación Z26/27: octubre · 12-Oct-2026»
  (pedido del propietario del 25-Dic-2026: que no se comparta octubre creyendo que es diciembre). Los históricos no la llevan.
- **Estimación (decisión del propietario, zafra 26/27):** todo informe del Maestro sale con la estimación oficial, la de octubre
  (12-Oct-2026), rotulada «TCH oficial Z26/27» y «Toneladas oficiales Z26/27».
  - El optimista y el Reestimado Dic. entran solo si se marcan, siempre como «no oficial» y en su propia tabla, columna o ficha. La línea del
    encabezado termina entonces en «· optimista aparte», «· diciembre aparte» o las dos, en ese orden. Nunca reemplazan a la oficial.
  - Diciembre existe solo para productores (zona 5). En un informe con lotes de otras zonas no se ofrece, y nunca se completa con otra fuente.
  - El plan de cosecha pone la programación: fecha, semana, frente, tipo de corte, condición y toneladas programadas. No se rotula «oficial» ni
    aparece como cifra de producción. Un lote que el plan no incluye dice «Sin programar».
  - El TCH de un conjunto es toneladas ÷ área, nunca un promedio de TCH. Un dato que falta se imprime «—», nunca cero.
- **Ámbitos:** «Productores» es la zona 5; «CASUR», las zonas 1, 2 y 3; «Todo CASUR», las cuatro. La caña de intercambio no tiene zona ni
  estimación oficial: va en una nota aparte, con lo programado, y no suma.
- **Pie:** solo «Negocios de Caña · CASUR» y «Página X de Y».
- **Fechas:** DD-MMM-AAAA (p. ej. 12-Oct-2026).
- **Nombres de archivo:** `Cronologico_{Finca}_{DD-MMM-AAAA}`, `Cronologico_{Finca}_Suerte_{NN}_{DD-MMM-AAAA}`,
  `Historico_{Finca}_{DD-MMM-AAAA}` e `Historico_{Finca}_Suerte_{NN}_{DD-MMM-AAAA}`, con la extensión `.pdf` o `.png`.
  Informes múltiples y de Zona: `Cronologico_Multifinca_{DD-MMM-AAAA}`, `Historico_Multifinca_Ejecutivo_{DD-MMM-AAAA}`,
  `Historico_Multifinca_Completo_{DD-MMM-AAAA}`, `Cronologico_Zona_{Zona}_{DD-MMM-AAAA}` e `Historico_Zona_{Zona}_{DD-MMM-AAAA}`
  (p. ej. `Cronologico_Zona_Sur_27-Nov-2026.pdf`). Los ámbitos llevan su nombre: `Cronologico_CASUR_…` y `Cronologico_Todo_CASUR_…`; en el
  Histórico, que incluye zonas que ya no tienen caña, `Historico_CASUR_…` e `Historico_Zona_Todas_…`.
  El nombre no lleva tildes y los espacios se sustituyen por «_».

- **Mapas:** vectoriales, sobre fondo blanco o gris muy claro, sin imágenes satelitales. Se dibuja el ámbito del
  informe completo, sin recortes ni deformación. Lo incluido en el informe va resaltado con el color de su finca y el
  resto queda en gris tenue. Los rótulos llevan solo el número de suerte (`01`, `29A`), sin caja; si dos chocan, se
  omite uno. Las fincas alejadas van en mapas separados.
- **Fincas seleccionadas:** tarjetas con el nombre, el código, el color de la finca en el mapa y el alcance (finca
  completa o número de suertes seleccionadas).
- **Zafras seleccionadas:**
  - Con una zafra se presenta esa zafra.
  - Con dos, el período en el encabezado.
  - Con más de dos, dos bloques diferenciados: «Histórico completo», con todas las zafras, y «Zafras seleccionadas»,
    con su cantidad y listado. Cada bloque lleva sus propios KPI y los gráficos marcan las zafras seleccionadas.
- **Líneas de referencia:** «TCH histórico» y «KATM histórico», con los valores del motor oficial, rotuladas al
  final de la línea.

## 3. Qué no se imprime

- Textos explicativos bajo los KPI, fórmulas o explicaciones de cálculo, párrafos de relleno y advertencias
  metodológicas innecesarias.
- Referencias a columnas de Excel (AD, AE, AF, AG, BE, BF, P…), nombres de archivos fuente, versiones,
  generaciones, fechas de consolidación y cualquier otro metadato interno.
- Expresiones técnicas internas: «estimado utilizable», «motor oficial», «universo de molienda», «columna del aforo»,
  «plan de cosecha; no es aforo», «ponderado por…», «fuente…» y similares.
- Información duplicada: un mismo dato no se repite en el KPI, el encabezado, la ficha y la tabla.
- Indicadores sin utilidad ejecutiva y clasificaciones artificiales. Se muestran las categorías originales de la
  fuente (por ejemplo, el tipo de riego original).
- Características vigentes presentadas como registros históricos por zafra.

Los textos eliminados **no se sustituyen** por otras explicaciones.

**Excepción de Visitas:** los informes de gestión llevan en el encabezado una sola línea de alcance («Registros de este equipo ·
sincronizado el … · N sin enviar»). Es un dato que cambia la lectura de los totales. La ficha para el productor no la lleva.

## 4. Dónde vive la trazabilidad

La procedencia de cada cifra (columna, archivo, motor o regla de cálculo) se documenta en el código, en las pruebas y
en la documentación técnica, nunca en el informe:

- Comentarios de cabecera de `modules/produccion/js/report-models.js`: fuente de cada indicador.
- `tools/qa-informes.cjs`: paridad de cada indicador visible con el panel oficial y con los motores; prueba editorial
  que rechaza los patrones prohibidos de la sección 3.
- `docs/EXPORTADORES_R1_R2.md`: decisiones del motor y de las plantillas.

## 5. Integridad de datos (sin cambios)

- No se modifican los datos oficiales, SIAGRI ni los motores agronómicos.
- No se inventan valores. Un dato ausente se muestra como «—»; no se sustituye por otra fuente.
- El TCH anterior Z25/26 es el ejecutado del Histórico. No se confunde con la columna TCH del aforo.
- Las suertes inactivas se listan aparte y no suman a las cifras productivas.

## 6. Presentación

Paleta Petróleo y tipografía Inter. Diseño ejecutivo compacto, con encabezados proporcionados, pocos bordes y cajas,
jerarquía clara y cifras alineadas. Los gráficos son coherentes entre informes, las tablas legibles y la paginación
equilibrada, sin páginas casi vacías ni iconos decorativos.
