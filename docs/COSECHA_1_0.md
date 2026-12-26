# Cosecha 1.0.0 · Maestro V1.9.0 · App Maestra 1.16.0: plan oficial, diciembre y seguimiento de la zafra

**Estado: publicada el 26-Dic-2026** (PR #101, `main` `d18f04e`). No cambia Supabase, Worker, R2, F4, fotografías ni la dirección de la aplicación.
Los datos de cosecha **no están en este repositorio**: cada archivo se carga en el equipo. Las capturas y pruebas usan fincas, guías y
toneladas inventadas.

## 1. Qué agrega

**Fuentes, siempre separadas:**

| Fuente | Qué manda | Nunca se usa para |
|---|---|---|
| **Plan oficial CASUR** (Excel del plan de cosecha) | TCH y toneladas oficiales, cumplimiento institucional, semana, frente y corte | — |
| **Estimación de diciembre** (Excel operativo, hoja Cronologico) | TCH técnico de los productores | Reemplazar al oficial |
| **Báscula** (SIAGRI, hoja REPORTE) | Toneladas reales. Una sola, con cualquier referencia | — |
| Octubre y aforo publicado | Antecedente | Medir cumplimiento |

**Maestro de Suertes.** Conserva su diseño. Si el equipo tiene los archivos cargados, la ficha del lote y la de la finca muestran Área, TCH
diciembre, TCH oficial y Cosecha prevista. Octubre, frente, tramos y archivos quedan en «Detalle». Un lote sin diciembre dice de qué mes es su TCH.
Los estimados publicados que siguen a la vista llevan la fecha de su aforo, y el aviso «Revisar con Programación» se conserva.
Sin archivos cargados, la ficha es la publicada. La capa no viaja en informes ni en el HTML que exporta el Módulo técnico.

**Módulo Cosecha.** Avance, Lotes y Programa comparten el ámbito elegido: productores (inicial), CASUR general, una zona o una finca.

| Pantalla | Para qué |
|---|---|
| Avance | Recibido, cumplimiento oficial y de diciembre, estados, gráfico por día o semana, desglose por finca, zona, frente, semana, corte o condición |
| Lotes | Buscar, filtrar, confirmar cierres y elegir varios para verlos como bloque |
| Lote y bloque | Oficial, diciembre y real en renglones aparte; ingresos; estado; área cosechada y TCH real |
| Programa | Una semana, por frente y en su orden; o toda la zafra |
| Cargar | Un solo botón para plan, diciembre y báscula. Siempre se revisa antes de guardar |
| Datos | Conciliación de fuentes, códigos de báscula, tema claro u oscuro, respaldo y paso entre equipos |

**Reportes.** «Compartir» genera una imagen del avance y «Excel» un libro con Resumen, Lotes, Boletos y Origen, con números y fechas reales y
filtros. Salen del ámbito, filtro, lote o bloque a la vista, con las mismas cuentas de la pantalla (`modules/cosecha/js/reports.js`).
**No desarrollado:** el PDF del avance y el plan de cosecha para productores con mapa por semana. Es la siguiente entrega.

Capturas: `docs/evidencias-cosecha/`.

## 2. Reglas

**Cumplimiento.** Oficial = recibido ÷ toneladas oficiales. Diciembre = recibido de los lotes con diciembre ÷ sus toneladas de diciembre. En vistas con
otras zonas, el renglón dice «Diciembre, productores». El plan oficial se conserva tal como está en su archivo, incluidos los lotes no aptos y el lote cuyas
toneladas no concuerdan con su área. El TCH de un conjunto es toneladas entre área; el de un lote es el del archivo.
**Pendiente** se cuenta lote por lote: no incluye finalizados ni descuenta lo que otro lote entregó de más. Puede no ser igual a la diferencia.

**Diciembre.** Cero, guion y vacío se distinguen: un cero solo vale como dato si el lote está clasificado como molienda. El aforo publicado de otra
zafra no se usa. Las áreas reducidas en diciembre son decisiones de campo y se usan tal cual.

**Lotes que diciembre dejó sin producción** (no aptos, sin caña, semilla, baja rentabilidad o área cero): se muestran con su área, su TCH y su clasificación
de diciembre, sin toneladas. No recuperan octubre, el aforo ni el oficial; octubre queda solo como antecedente. Siguen en el plan oficial si estaban y
entre los evaluados (Datos → Conciliación de fuentes). Si entregan caña, se conserva entera y se informa aparte del cumplimiento de diciembre. Un no apto
con TCH o toneladas en diciembre se señala y no se cambia.

**Molienda con el TCH de diciembre en blanco** y área mayor que cero: diciembre no trae una actualización. El Maestro muestra el último dato con su mes y la
proyección técnica conserva las toneladas del plan. Ese respaldo es dato oficial: nunca se rotula ni se suma como estimación de diciembre.

**CASUR general** incluye la caña de intercambio, a la vista como zona. Montelimar va aparte y no suma.

**Semana programada.** Si la fecha del plan cae en el punto medio de la semana, se muestra la semana y su período. Otra fecha se muestra como fecha.

**Proyección técnica.** Solo está en Datos → Conciliación de fuentes. No es una meta oficial ni mide cumplimiento. Parte del plan oficial, que nunca cambia, y explica cada diferencia: aptitud pendiente, no aptos confirmados, tramos que el
plan no incluye, ajuste por diciembre y lotes nuevos por división. Los lotes con diciembre usan esas toneladas; los demás, las del plan.

**Aptitud.** «No apta para cosecha» con plan queda como «Planificado, aptitud pendiente de confirmar»: fuera de la proyección, dentro del plan oficial y con su
área y toneladas aparte. Cada lote se confirma por separado y se puede volver atrás.

**Tramos.** Se conservan todos. Un lote con dos tramos es un solo lote. El área se infiere con toneladas ÷ TCH en dos casos: la hoja repite la misma área en
dos tramos, o el área del plan contradice a sus propias toneladas y TCH. Se marca «* Inferida», el lote queda «Área por revisar» y no es un dato oficial.
Entra en la proyección solo si el lote no tiene diciembre, y Conciliación dice cuántas hectáreas son inferidas. Las toneladas nunca cambian.
La persona confirma, corrige con un motivo o vuelve a dejarla por revisar: es una decisión aparte, con historial y equipo, que viaja en el paquete. El
archivo no se toca. Si un archivo nuevo trae otras toneladas para ese tramo, la revisión anterior no se arrastra y se pide de nuevo. Las sumas usan los valores completos: redondear cada tramo antes de sumar puede dar 0.01 ha de más.

**División de un lote.** Se reconoce solo si el lote nuevo no está en el Maestro y las dos áreas de diciembre suman la original (±0.05 ha).
Si el lote original no tiene diciembre válido, la proyección conserva las toneladas del plan y no suma el lote nuevo: el terreno no se cuenta dos veces.
Si el original no es apto, el lote nuevo sí suma con su diciembre. Si el nuevo todavía no tiene TCH, Conciliación lo lista aparte con su área.
El historial queda en el lote original, el mapa avisa que muestra el límite anterior y no se inventa geometría. Si báscula trae solo el código
original, el resultado es **conjunto y pendiente de conciliar**: no se reparten toneladas ni se muestra avance de un solo lote. Indicar que báscula los distingue se puede
deshacer.

**Boleto, carga y jaula.** Boleto es un número de guía. Carga es la misma jaula con la misma hora de entrada, aunque tenga dos boletos. Jaula es un
código JC distinto; los demás equipos se cuentan aparte. Las toneladas por boleto se muestran siempre. **Agrupar por jaula y hora es una inferencia, no un viaje confirmado**: el
reporte no trae número de viaje. Por eso se rotulan «Cargas est.» y «Promedio por carga estimado». Boletos y toneladas salen del reporte y se
pueden verificar guía por guía. Las toneladas por carga, solo si todos los
boletos tienen jaula y hora y ninguna carga se comparte con un lote de fuera de la vista (lote o bloque).

**Estado.** Lo cuenta desde la **fecha de corte confirmada** del reporte, no desde hoy:

| Situación | Estado |
|---|---|
| Sin boletos | Pendiente |
| Hasta 2 días calendario desde el último ingreso | En cosecha |
| Más de 2 días | Cierre sugerido |
| Códigos sin conciliar de esa hacienda, lote dividido sin distinguir o lote que no está en el Maestro ni en el plan | Por revisar; explica por qué |

Si el día de corte está incompleto, ese día no se cuenta. Un reporte parcial solo mueve la fecha de corte de los lotes que trae.

La decisión manual prevalece. Si después entra un boleto, avisa y no la cambia. «Sigue en cosecha» se vuelve a preguntar con un corte posterior.
Las decisiones sobre un lote valen para su zafra. Si un lote conocido solo por su código aparece después en el Maestro o en diciembre, las conserva.

**TCH real.** Toneladas de báscula entre área cosechada. Sin área no se calcula. Es provisional hasta que el lote esté finalizado y el área
confirmada. En un bloque: toneladas totales entre hectáreas totales. Si falta el área de un lote cuya caña está en esas toneladas, no se calcula.
Con cargas mezcladas, toneladas, avance, TCH y sugerencia de cierre son del bloque completo, no de cada lote.

**Avance.** Compara conjuntos iguales. La caña de lotes sin esa referencia, o de un grupo inseparable (cargas mezcladas o división sin distinguir) al que
le falta un lote, se informa aparte y no entra en el porcentaje. Los lotes no aptos o con aptitud pendiente que están en el plan sí cuentan en el oficial.
El avance en hectáreas es otro dato: área cosechada registrada entre el área oficial. En una vista con lotes sin medir o sin cerrar, el TCH real es
provisional y dice de cuántos lotes sale.

**Reportes parciales.** Un reporte de una selección filtrada lo dice en la imagen y en el Excel. Con filtro de fechas, las toneladas y boletos son de esas fechas;
cumplimiento y pendiente son de toda la zafra y se rotulan así. Los lotes que báscula no distingue van juntos, en un renglón.

**Comparación con el plan.** Usa las toneladas oficiales del archivo. Un lote que se dividió no se compara solo: el plan cubre los dos.

**Importar báscula.** Identidad: zafra y número de guía. Repetir un archivo no duplica. Un boleto modificado muestra cada diferencia y conserva la
versión anterior. Manda el corte más reciente, aunque se cargue antes. Un boleto ausente no se anula. Una guía repetida con otra jaula **y** otra
fecha no reemplaza a la cargada sin confirmarlo. Cada reporte recuerda también los boletos que vio repetidos: deshacer otra carga no se los quita.
Para corregir una fecha de corte se elige de nuevo el mismo archivo y se cambia la fecha: la carga nueva ocupa el lugar de la anterior, también si
el mismo archivo se cargó en los dos equipos. Antes de guardar o de unir se avisa qué boletos y qué fecha de corte cambian. Una carga
deshecha se puede volver a usar. La tabla dinámica se contrasta con sus valores; no se ejecutan fórmulas. El nombre del operador no se guarda.

## 3. Dónde quedan los datos

- Base propia del navegador, `casur-cosecha` v1. No toca `casur-visitas` ni ninguna otra. Funciona sin conexión, incluida la lectura de Excel.
- Solo se agregan registros: archivos, cargas y decisiones. Deshacer también es un registro.
- **Entre equipos:** «Enviar al otro equipo» genera un archivo `.txt` con todo. En el otro equipo se elige, se revisa y se une. Unir nunca borra ni
  duplica, y da lo mismo en qué orden se haga. Si los dos equipos decidieron distinto, vale la decisión más reciente y se avisa.
- El paquete verifica su integridad y la forma de cada registro; si algo no calza, se rechaza entero. Antes de entregarlo, la app comprueba que lo puede volver a leer. **No va cifrado**: quien
  tenga el archivo puede leer fincas, lotes, guías, toneladas y decisiones. No lleva contraseñas ni da acceso a la app. Perderlo no borra nada: se genera
  otro. Conviene enviarlo solo a uno mismo y borrarlo después de unir. Opciones para protegerlo: `docs/COSECHA_SINCRONIZACION_PROPUESTA.md` § 6.
- El navegador puede borrar datos si al equipo le falta espacio o si se limpian los datos del sitio. Por eso la app avisa cuántos cambios faltan
  respaldar.

La sincronización automática está solo diseñada: `docs/COSECHA_SINCRONIZACION_PROPUESTA.md`.

## 4. Pruebas

| Grupo | Comprobaciones |
|---|---|
| `tests/cosecha-programa.test.mjs`, `tests/cosecha-bascula.test.mjs` | 88 |
| `tools/qa-cosecha.cjs`: equipos simulados, carga, correcciones, decisiones, bloques, transferencia, relojes desfasados, paquetes alterados, privacidad, revisión de tramos, cargas estimadas, 09A sin geometría, ámbitos, gráfico, tema oscuro, imagen y Excel, reportes parciales, doble envío, volver y lotes no aptos | 60 |
| `tools/qa-cosecha-app.cjs`: dentro de la app, a 390 y 1280 px, sin conexión; informes del Maestro iguales con y sin la capa; mes de la estimación en pantallas y PDF; el no apto no recupera octubre | 17 + 17 |
| `tools/qa-modulos-actualizacion.cjs`: 1.15.0 → 1.16.0 y reversión 1.16.0 → 1.16.1 | 35 y 33 |

Los totales de la batería completa están en la PR.

**Sin verificar automáticamente:** un Android físico, el menú real de compartir de WhatsApp y Microsoft Excel. La versión móvil se probó en
Chromium emulado.

## 5. Riesgos y límites

- Pantallas e informes del Maestro **siguen con la estimación publicada de octubre**: ver § 6.
- El Estimador TCH usa su propia estimación, con fecha efectiva del 17-Jul-2026. Su ficha muestra la fecha; **su imagen y su comparación dicen
  «Estimado oficial zafra 26/27» sin fecha**. No se corrigió: `tools/check-context-hotfix.mjs`, del Release Gate, exige que `modules/tch/js` no cambie.
  Hace falta autorización para actualizar ese control junto con el módulo.
- Un lote nuevo por división no está en el buscador del Maestro: se abre desde la lista de la finca o desde Cosecha.
- Si cambia el formato de los Excel, la app dice qué no reconoce y no guarda nada.

## 6. Qué usa octubre y cómo se dice

| Dónde | Qué estimación usa | Cómo lo indica |
|---|---|---|
| Ficha del lote y de la finca en el Maestro; todo Cosecha | Oficial y diciembre, por separado; sin diciembre, la última con su mes | «TCH oficial», «TCH diciembre» o el mes |
| Maestro: Resumen, Cronológico general, sus tablas y ranking, Zonas, Selección múltiple | Octubre | Franja «Estimación Z26/27: octubre · 12-Oct-2026» |
| PDF y PNG: Cronológico de finca, de suerte y múltiple; Zona cronológico | Octubre | La misma línea en el encabezado de **cada página** |
| Informes y ficha de Visitas | Octubre | Fecha junto al TCH estimado |
| Históricos | No usan estimados | No llevan la línea |

El mes sale de la fecha de los datos cargados, no está escrito a mano. Si este equipo ya tiene diciembre en Cosecha, la app
lo avisa y pregunta antes de generar el informe. Cancelar no genera nada.

**Alcance para llevar diciembre a los informes del Maestro (sin autorizar):**

1. Una sola fuente para todos los informes: área, TCH y toneladas de diciembre del mismo registro, nunca el TCH de un mes con el área de otro.
2. Columna de mes por lote y subtotales por mes, porque una finca puede mezclar diciembre y octubre.
3. Resolver qué se hace con lo que hoy depende de octubre: ranking, plan mensual, zonas, escenario optimista y comparación con el histórico.
4. Tramos, área inferida, aptitud pendiente y lotes divididos, con la misma regla que Conciliación de fuentes.
5. Decidir si el informe con datos privados puede salir de un equipo que no es el del propietario.
6. Pruebas: cada total del informe igual al de Cosecha, y el informe de octubre sin cambios cuando no hay diciembre.

## 7. Reversión

`node tools/preparar-reversion.mjs d170e2d CARPETA 1.16.1 1.22.2`. Se publica con un número mayor. La base `casur-cosecha` queda intacta en el
equipo y vuelve a verse cuando el módulo regrese. Comprobado con datos sintéticos.
