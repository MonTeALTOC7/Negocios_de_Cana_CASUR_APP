# Cosecha 1.0.0 · Maestro V1.9.0 · App Maestra 1.16.0: estimación vigente y seguimiento de la zafra

**Estado: PR en borrador, sin publicar.** No cambia Supabase, Worker, R2, F4, fotografías, Visitas ni la dirección de la aplicación.
Los datos de cosecha **no están en este repositorio**: cada archivo se carga en el equipo. Las capturas y pruebas usan fincas, guías y
toneladas inventadas.

## 1. Qué agrega

**Maestro de Suertes (fase 1).** Si el equipo tiene cargada la estimación de diciembre, la ficha muestra primero área, TCH, toneladas y
semana programada vigentes. Octubre y el plan original quedan en «Octubre y plan original». La finca suma todos sus lotes con estimación, estén o no en los archivos, con TCH ponderado.
Los estimados publicados que siguen a la vista se rotulan con la fecha de su aforo, y el aviso «Revisar con Programación» se conserva.
Sin archivos cargados, la ficha es idéntica a la publicada. La capa no viaja en informes ni en el HTML que exporta el Módulo técnico.

**Módulo Cosecha (fase 2).**

| Pantalla | Para qué |
|---|---|
| Hoy | Recibido, meta revisada, avance, estados, y lo que falta decidir |
| Lotes | Buscar y filtrar. Elegir varios para verlos como bloque |
| Lote | Vigente, octubre, plan y báscula; ingresos; estado; área cosechada y TCH real |
| Programa | Del plan original a la meta revisada, renglón por renglón; aptitud lote por lote; semanas |
| Cargar | Un solo botón para plan, diciembre y báscula. Siempre se revisa antes de guardar |
| Equipos | Respaldo y paso de datos entre computadora y teléfono |

Capturas: `docs/evidencias-cosecha/`.

## 2. Reglas

**Estimación vigente.** Diciembre, si es válido. Si no, el último dato disponible con su mes y su fuente. Cero, guion y vacío se distinguen:
un cero solo vale como dato si el lote está clasificado como molienda. El aforo publicado de otra zafra no se usa.

**Semana programada.** Si la fecha del plan cae en el punto medio de la semana, se muestra la semana y su período. Otra fecha se muestra como fecha.

**Meta revisada.** Parte del plan original, que nunca cambia, y explica cada diferencia: aptitud pendiente, no aptos confirmados, tramos que el
plan no incluye, ajuste por diciembre y lotes nuevos por división. Los lotes con diciembre usan esas toneladas; los demás, las del plan.

**Aptitud.** «No apta para cosecha» con plan queda como «Planificado, aptitud pendiente de confirmar»: fuera de la meta, dentro del plan y con su
área y toneladas aparte. Cada lote se confirma por separado y se puede volver atrás.

**Tramos.** Se conservan todos. Cuando la hoja repite la misma área en dos tramos, el área se calcula con toneladas ÷ TCH y se marca con «*».
No se corrige el archivo ni el dato oficial. Las sumas usan los valores completos: redondear cada tramo antes de sumar puede dar 0.01 ha de más.

**División de un lote.** Se reconoce solo si el lote nuevo no está en el Maestro y las dos áreas de diciembre suman la original (±0.05 ha).
Si el lote original no tiene diciembre válido, la meta conserva las toneladas del plan y no suma el lote nuevo: el terreno no se cuenta dos veces.
Si el original no es apto, el lote nuevo sí suma con su diciembre. Si el nuevo todavía no tiene TCH, Programa lo lista aparte con su área.
El historial queda en el lote original, el mapa avisa que muestra el límite anterior y no se inventa geometría. Si báscula trae solo el código
original, el resultado es **conjunto y pendiente de conciliar**: no se reparten toneladas ni se muestra avance de un solo lote. Indicar que báscula los distingue se puede
deshacer.

**Boleto, carga y jaula.** Boleto es un número de guía. Carga es la misma jaula con la misma hora de entrada, aunque tenga dos boletos. Jaula es un
código JC distinto; los demás equipos se cuentan aparte. Las toneladas por boleto se muestran siempre. Las toneladas por carga, solo si todos los
boletos tienen jaula y hora y ninguna carga se comparte con un lote de fuera de la vista (lote o bloque).

**Estado.** Lo cuenta desde la **fecha de corte confirmada** del reporte, no desde hoy:

| Situación | Estado |
|---|---|
| Sin boletos | Sin ingresos registrados |
| Hasta 2 días calendario desde el último ingreso | En cosecha |
| Más de 2 días | Probablemente finalizado |
| Códigos sin conciliar de esa hacienda, lote dividido sin distinguir o lote que no está en el Maestro ni en el plan | No sugiere cierre; explica por qué |

Si el día de corte está incompleto, ese día no se cuenta. Un reporte parcial solo mueve la fecha de corte de los lotes que trae.

La decisión manual prevalece. Si después entra un boleto, avisa y no la cambia. «Sigue en cosecha» se vuelve a preguntar con un corte posterior.
Las decisiones sobre un lote valen para su zafra. Si un lote conocido solo por su código aparece después en el Maestro o en diciembre, las conserva.

**TCH real.** Toneladas de báscula entre área cosechada. Sin área no se calcula. Es provisional hasta que el lote esté finalizado y el área
confirmada. En un bloque: toneladas totales entre hectáreas totales. Si falta el área de un lote cuya caña está en esas toneladas, no se calcula.
Con cargas mezcladas, toneladas, avance, TCH y sugerencia de cierre son del bloque completo, no de cada lote.

**Avance.** Compara conjuntos iguales. Se informan aparte y no entran en el porcentaje: la caña de lotes sin estimación, la de un grupo inseparable
(cargas mezcladas o división sin distinguir) al que le falta la estimación de un lote, y lo estimado en lotes de Montelimar, no aptos (con o sin plan) o con aptitud
pendiente que no trajeron caña.

**Comparación con el plan.** Usa todos los tramos programados. Un lote que se dividió no se compara solo: el plan cubre los dos.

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
- El paquete verifica su integridad y la forma de cada registro; si algo no calza, se rechaza entero. Antes de entregarlo, la app comprueba que lo puede volver a leer. **No va cifrado**.
- El navegador puede borrar datos si al equipo le falta espacio o si se limpian los datos del sitio. Por eso la app avisa cuántos cambios faltan
  respaldar.

La sincronización automática está solo diseñada: `docs/COSECHA_SINCRONIZACION_PROPUESTA.md`.

## 4. Pruebas

| Grupo | Comprobaciones |
|---|---|
| `tests/cosecha-programa.test.mjs`, `tests/cosecha-bascula.test.mjs` | 64 |
| `tools/qa-cosecha.cjs`: equipos simulados, carga, correcciones, decisiones, bloques, transferencia, relojes desfasados, paquetes alterados, privacidad | 47 |
| `tools/qa-cosecha-app.cjs`: dentro de la app, a 390 y 1280 px, sin conexión; informes del Maestro iguales con y sin la capa | 14 + 14 |
| `tools/qa-modulos-actualizacion.cjs`: 1.15.0 → 1.16.0 y reversión 1.16.0 → 1.16.1 | 35 y 33 |

Los totales de la batería completa están en la PR.

**Sin verificar automáticamente:** un Android físico, el menú real de compartir de WhatsApp y Microsoft Excel. La versión móvil se probó en
Chromium emulado.

## 5. Riesgos y límites

- Los PDF e imágenes del Maestro **siguen usando el dato publicado de octubre**. La ficha lo dice. Los informes son la fase 3, sin autorizar.
- Las tablas internas del Maestro (detalle por suerte, zonas, análisis) también siguen con el dato publicado.
- Un lote nuevo por división no está en el buscador del Maestro: se abre desde la lista de la finca o desde Cosecha.
- Si cambia el formato de los Excel, la app dice qué no reconoce y no guarda nada.

## 6. Reversión

`node tools/preparar-reversion.mjs d170e2d CARPETA 1.16.1 1.22.1`. Se publica con un número mayor. La base `casur-cosecha` queda intacta en el
equipo y vuelve a verse cuando el módulo regrese. Comprobado con datos sintéticos.
