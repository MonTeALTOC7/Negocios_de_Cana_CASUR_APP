# Cosecha 2.2.0 · plan oficial, diciembre y real a la vez

**App Maestra 1.19.0 · Maestro V1.12.0 · Cosecha 2.2.0.** Propuesta, **sin publicar**. Visitas, Riego, Inventario y los demás módulos no cambian.
No cambia Supabase, Worker, R2 ni el esquema de ninguna base local. La sincronización sigue apagada.

## 1. La regla

| Referencia | Qué es | De dónde sale |
|---|---|---|
| **Plan oficial** | La meta de la zafra | Plan de cosecha incorporado al Maestro |
| **Diciembre** | Reajuste agronómico | Columnas de diciembre de la hoja Cronologico |
| **Real** | Toneladas recibidas | Báscula SIAGRI |
| Octubre | Antecedente | Se conserva en la ficha y en los informes del Maestro |

- Las dos referencias se miden siempre a la vez. Ninguna sustituye a la otra.
- La caña real es una sola: se compara con cada referencia y no se suma dos veces.
- **El avance usa toda la caña recibida**, también la de lotes que diciembre dejó sin producción. Esas entregas se muestran además por separado, por
  motivo (No apta, Sin caña). Queda afuera solo la parte de un bloque mezclado o de una división cuando falta el otro lote.
- **Octubre nunca se llama plan oficial.** Ese nombre se usa solo si el plan de cosecha está incorporado o cargado; si no, la columna dice «Octubre».
- **Fuera de productores**, la columna Diciembre conserva el plan oficial donde no hubo reajuste. Un productor sin diciembre no lo hereda. Un lote
  que diciembre dejó sin producción (no apta, sin caña) queda en blanco y no recupera el plan.
- Si el Maestro todavía no trae diciembre, esa columna no aparece.
- El TCH real no es definitivo hasta confirmar el área cosechada y finalizar el lote.
- La variación cuenta los lotes que diciembre resolvió. Los planificados que no trae van aparte, como «Sin reajuste».
- Lo que no se puede medir por separado va junto en tablas, mapa e informe: cargas mezcladas, y los dos lotes de una división sin distinguir. Si un
  lote dividido conserva el plan, el lote nuevo no suma aparte: ese renglón ya cubre la tierra de los dos.
- Pendiente se cuenta lote por lote. Lo que uno entregó de más no se descuenta de otro.

## 2. Qué cambia

- **Avance:** anillos de avance, tarjetas de Plan oficial y Diciembre, comparativo (área, TCH, toneladas, avance, pendiente y variación), gráficos
  Acumulado, Por semana y Por día, y desglose por productor, zona, frente, semana, corte, condición o lote.
- **Mapa:** capas nuevas de TCH y Variación. Avance y TCH se ven contra la referencia elegida.
- **Informe:** páginas con indicadores, gráficos, mapa de avance y tabla; vista previa, PDF, imagen y compartir. Reemplaza al PDF anterior.
  Una selección, un resultado conjunto o un día incompleto se dicen arriba.
- **Excel:** Resumen, Productores, Semanas, Zonas, Lotes, Boletos, Conciliación y Origen.
- **Conciliación lote por lote** en Datos, con filtros y Excel: sin cambio, ajustado, área menor, no apta, sin caña, fuera de molienda, dividido, nuevo,
  conserva plan o sin reajuste.
- **La procedencia va detrás del botón ⓘ.** Las pantallas y los informes no llevan nombres de archivo ni explicaciones.
- **Maestro:** el informe de zona suma el renglón de diciembre con el plan oficial donde no hubo reajuste.

Código nuevo: `modules/cosecha/js/compare.js` (cuentas), `charts.js` (gráficos) y `exec-report.js` (informe). La regla está en `reference.ajuste` y
`keepsPlan`, en `core/harvest/program.js`.

## 3. Datos

**Los datos publicados no cambian con esta versión.** La generación vigente del Maestro trae el estimado de octubre y ningún diciembre: hasta
incorporar los dos archivos, Cosecha muestra ese estimado con el nombre «Octubre» y no muestra la columna Diciembre.

La incorporación usa `tools/plan-z2627/incorporar-cosecha.mjs`, con los totales de control del propietario y la salida fuera del repositorio.
Si el archivo de diciembre no trae el día, la fecha es solo «Diciembre 2026». Requiere los dos archivos y autorización expresa, porque publica por lote: código, área, TCH, toneladas, semana, fecha, frente, secuencia, corte,
condición y edad del plan; área, TCH y toneladas de octubre a diciembre; y la clasificación de diciembre. El nombre del productor solo se agrega en
los lotes que el catálogo no tiene.

## 4. Pruebas

Datos inventados y servidores locales. Se comprobó también con una generación inventada del tamaño real.

| Suite | Comprobaciones | Qué se agrega |
|---|---|---|
| `tests/cosecha-comparativo.test.mjs` (en `unit`, 585; eran 566) | 19 | Las reglas del § 1, desgloses que suman el total, división 09 y 09A, curva, conciliación y mapa |
| `qa-cosecha` | 66 (eran 63) | Informe por páginas, conciliación con su Excel y mapa por referencia. La suma de tablas recorre ahora todos los desgloses |
| `qa-cosecha-app`, `qa-cosecha-generacion`, `qa-cosecha-maestro` | 19 y 19, 8, 24 | Sin cambio de total |

Las comprobaciones que leían los rótulos anteriores pasaron a los nuevos con las mismas cifras. La fecha de cada referencia se comprueba en ⓘ.

## 5. Riesgos y reversión

- Un equipo con archivos propios cargados los sigue usando.
- **Reversión:** `node tools/preparar-reversion.mjs a9c8ed4 CARPETA 1.20.0 1.22.2`. No hay datos que migrar.
