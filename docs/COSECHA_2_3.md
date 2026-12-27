# Cosecha 2.3.0 · Seguimiento operativo, resultado productivo y reportes ejecutivos

**App Maestra 1.20.0 · Cosecha 2.3.0.** Publicada el 27-Dic-2026 (PR #109, `main` `e66a903`). El Maestro sigue en V1.12.0, Visitas en 1.22.1 y los datos en
`2026.12.26-aforo.1103`. No cambia Supabase, Worker, R2 ni el esquema de ninguna base local. La sincronización sigue apagada.

## 1. Cuatro cosas que ya no se mezclan

| Indicador | Qué dice | Cómo se calcula |
|---|---|---|
| **Estado** | Pendiente, en cosecha, cierre sugerido o finalizado | Lo decide una persona. La báscula solo sugiere el cierre: más de dos días completos sin entregas, contados hasta la fecha de corte del reporte |
| **Avance físico** | Cuánta área se cosechó | Hectáreas cosechadas ÷ hectáreas del plan. Nunca se deduce de las toneladas |
| **Cumplimiento** | Cuánta caña entró contra la estimada | Toneladas reales ÷ toneladas oficiales |
| **Resultado productivo** | Cómo rindió | TCH real = toneladas ÷ área cosechada. Variación de TCH = real − oficial. Variación t = reales − oficiales. Variación % = cumplimiento − 100 |

- Un lote finalizado con toda su área tiene avance físico de 100 %, aunque haya rendido la mitad. Su diferencia es **excedente o déficit**, no
  toneladas por cosechar.
- Un lote en cosecha puede superar su estimación y seguir en cosecha. «Por cosechar» es una estimación y existe solo mientras el lote no está finalizado.
- El TCH real exige el área cosechada. Sin ella dice «falta área». Es **provisional** hasta que el lote se finaliza con el área confirmada.
- Un TCH consolidado es toneladas ÷ hectáreas del mismo conjunto. La variación de TCH de un grupo compara la misma tierra: el TCH del plan de los
  lotes medidos.
- Los finalizados se comparan solo contra su propia estimación oficial. El tablero y los reportes dan por separado finalizados, en cosecha y plan completo.
- Lo que la báscula no distingue va junto y no se reparte: cargas mezcladas y los dos lotes de una división. Si falta uno, queda «por conciliar».
- Un lote cerrado sin entregas produjo cero: toda su estimación es déficit.
- La caña de un lote sin estimación oficial se cuenta en lo recibido y se informa aparte: no entra en las variaciones de los demás.
- Todo lo anterior también se calcula contra el Reestimado Dic., que sigue marcado «No oficial» y entra a un reporte solo si se elige.

Todas las cifras salen de `modules/cosecha/js/results.js`. Lo usan el tablero, las fichas, el Excel, el PDF y la imagen.

## 2. Qué cambia en la pantalla

- **Tablero.** Arriba, el consolidado: real, cumplimiento, oficial, por cosechar, área programada y cosechada, lotes por estado y la hora del último
  ingreso de báscula. Ya no hay anillos de avance. Debajo, **En cosecha** y **Cosechas finalizadas**: cada productor se abre para ver sus lotes, y
  cada grupo tiene su total. Verde si superó el oficial, rojo si quedó debajo. En el teléfono cada renglón se vuelve una tarjeta.
- **Finalizar cosecha.** Una sola ventana para un lote, un bloque o varios lotes elegidos. Propone «Cosecha completa» con el área del plan, o «Área
  diferente». Propone la fecha del último ingreso. Antes de guardar muestra el TCH que resulta, su variación y las toneladas de más o de menos.
  - Con menos área queda finalizado, con su avance físico y su superficie sin cosechar. El plan oficial no cambia.
  - Un lote con entregas no se cierra sin área, tampoco el que comparte la caña de su bloque. Uno sin entregas se cierra sin inventarle área.
  - «Cosecha completa» es siempre el área del plan oficial. Un lote sin renglón propio en el plan escribe la suya.
  - En una selección o un bloque, los lotes ya finalizados conservan su cierre y su fecha. La fecha no puede ser anterior al primer ingreso.
  - Con el filtro de entregas activo no se finaliza, y un finalizado no muestra excedente ni déficit: el resultado no está completo.
  - «Corregir cierre» y «Mantener finalizado» conservan la fecha de finalización guardada.
  - «Corregir cierre» y «Reabrir» conservan el área y dejan cada decisión en el historial.
  - Si entra caña después del cierre, el resultado se actualiza y el lote avisa, con «Mantener finalizado» o «Reabrir».
- **Ficha del lote y del bloque.** Franja con avance físico, TCH real y su variación; en un finalizado, excedente o déficit; en uno en cosecha,
  cumplimiento y por cosechar.
- **Mapa.** Los polígonos dejan ver la imagen satelital, con contorno marcado y escala gráfica. La capa «Avance» pasa a llamarse «Cumplimiento».
- Las decisiones y áreas guardadas en cada equipo se conservan y se leen igual. El cierre nuevo agrega la fecha a la decisión; una decisión anterior,
  sin fecha, usa el día en que se tomó.

## 3. Reportes

El botón **Reportes** está en el tablero, en la lista de lotes, en la selección y en cada ficha. Todos salen con el Oficial. Cada uno se ve antes de
exportarlo, en PDF o imagen. La imagen lleva la página de resumen; el detalle se agrega con una casilla.

| Reporte | Contenido |
|---|---|
| **Estatus ejecutivo** | Resumen, productores en cosecha y productores con cosechas finalizadas, con subtotales. En CASUR general, por zona o por hacienda, con el plan completo por zona |
| **Cosechas finalizadas** | Totales, TCH ponderados, excedente o déficit, cuántos superaron su estimación, por productor y por lote. Ordenado por toneladas o por TCH |
| **Por productor o finca** | Consolidado y detalle por lote de lo que se está viendo: todos, solo finalizados o solo en cosecha. Sirve para un filtro, una selección o un bloque |
| **Resultado del lote** | Una página: estado, avance físico, cumplimiento, TCH, fechas y mapa |
| **Programación** | Sin cambios |
| **Excel ejecutivo** | Hojas Resumen, En cosecha, Finalizadas, Lotes y Báscula; Reestimado Dic. solo si se elige. Encabezados inmovilizados, filtros, totales y variaciones en verde o rojo |

- El mapa del lote usa los mosaicos satelitales que ya usa el mapa de la app, con el polígono del Maestro, escala y atribución. Sin conexión o sin
  mosaicos sale el contorno con el aviso «Sin imagen satelital». No se inventan límites ni imágenes.
- Con un filtro de fechas el reporte dice que es una selección, separa lo recibido en esas fechas y conserva el resultado acumulado.
- Reemplazan a la imagen de avance y al informe comparativo por páginas de la 2.2.0. La conciliación lote por lote sigue en «Datos».

## 4. Pruebas

Datos sintéticos y servidores locales. Detalle de la batería completa en la PR.

| Suite | Resultado |
|---|---|
| Unitarias | 607 aprobadas. Nuevas: `tests/cosecha-resultados.test.mjs` (18) |
| `qa-cosecha` | 74 aprobadas. Cinco nuevas (tablero y cierre) y seis reescritas para los reportes nuevos |
| `qa-cosecha-app` 390 y 1280, `qa-cosecha-generacion` | 20, 20 y 10 aprobadas |
| `qa-cosecha-maestro` | 24 aprobadas. Incluye el mapa satelital con mosaicos simulados y sin ellos |

Con la báscula real al 26-Dic-2026, fuera del repositorio, los casos pedidos dan las cifras esperadas: un lote finalizado con 48.56 % de cumplimiento
y 100 % de avance físico (TCH 23.31 contra 48.00, −159.76 t); otro con TCH 16.71 contra 37.00 (−92.73 t); un productor de tres lotes con 55.30
contra 51.24 (+130.82 t, +7.92 %); y lotes en cosecha con más caña que su estimación.

Evidencias en `docs/evidencias-cosecha-2-3/`, con datos de prueba. En el reporte de lote de esa carpeta el fondo verde es el mosaico simulado de la prueba.

## 5. No verificado automáticamente

- La imagen satelital real: el entorno de pruebas no llega al proveedor de mosaicos. Se probó el dibujo con mosaicos simulados y la alternativa sin ellos.
- La apertura del Excel en Microsoft Excel. Se leyó con dos lectores: hojas, encabezados inmovilizados, filtros y totales.
- El menú «Compartir» del teléfono.

Dos revisiones independientes del código señalaron 33 defectos en casos borde: lotes sin estimación oficial, bloques mezclados, divisiones,
filtro de entregas, corrección de cierres y notas de los reportes. Están corregidos, con seis pruebas unitarias y una de navegador nuevas.
Queda uno sin bloqueo automático: en una división que la báscula no distingue, la suma de las dos áreas escritas puede superar el área oficial; el
avance físico lo muestra por encima de 100 %.

## 6. Riesgos y reversión

- Solo cambia código de Cosecha y sus pruebas. No cambian los datos del Maestro, ni las decisiones, áreas y cargas guardadas en cada equipo.
- El cierre nuevo guarda el área como confirmada. Quien cerraba sin área ahora debe escribirla si el lote tiene entregas.
- Reversión: `node tools/preparar-reversion.mjs` publica el código anterior con un número mayor. Las decisiones tomadas con la 2.3.0 se leen con la
  2.2.0: la fecha del cierre es un dato adicional que la versión anterior ignora.
