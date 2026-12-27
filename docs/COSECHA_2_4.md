# Cosecha 2.4.0 · Informes comparativos y tablas simplificadas

**App Maestra 1.21.0 · Cosecha 2.4.0 · Maestro V1.13.0.** Publicada el 27-Dic-2026 (PR #111, `main` `48b34bd`). Visitas sigue en 1.22.1 y los datos en `2026.12.26-aforo.1103`. No cambia Supabase,
Worker, R2 ni el esquema de ninguna base local. La sincronización sigue apagada. No se modifican el plan oficial, el reestimado de diciembre, los
registros de báscula, las decisiones de cierre ni las áreas guardadas.

## 1. Una sola tabla comparativa

La pantalla, el PDF, la imagen y el Excel usan el mismo renglón, calculado en `modules/cosecha/js/results.js` (`comparative`):

| Columna | Qué es |
|---|---|
| Área (ha) | Una sola cifra: el área cosechada si está registrada; si no, el área del lote, que es la del plan oficial también cuando se compara contra el reestimado |
| TCH estimado | El del plan oficial. Con el reestimado de diciembre, solo si se elige |
| TCH real | Toneladas ÷ área. En un lote en cosecha se llama **TCH a la fecha** y no es definitivo |
| Diferencia TCH | Real − estimado |
| Toneladas estimadas, reales y diferencia | La diferencia es reales − estimadas |
| Variación % TCH | TCH real ÷ TCH estimado − 1. No es la variación de toneladas: difieren cuando el área cosechada no es la del plan |

- La fila **TOTAL** pondera por área: toneladas ÷ hectáreas de los mismos lotes. Nunca promedia los TCH.
- El área y las toneladas del TOTAL son las de los lotes que tienen estimación. La caña de un lote sin estimación no entra y se dice debajo
  del total: «Sin estimación oficial: X t recibidas, que no entran en este comparativo» (con el reestimado, «Sin estimación del reestimado»).
  Si ningún lote del conjunto tiene estimación, el renglón muestra el área y las toneladas recibidas de todos, sin comparación.
- Si a un lote finalizado le falta el área cosechada, el TOTAL conserva el área y las toneladas de todos, y su TCH es solo el de los lotes
  con área. Ese TCH parcial no se presenta como definitivo: la diferencia y la variación de TCH salen en gris y sin flecha, con el aviso
  «Hay lotes sin área registrada: su TCH no entra en el total». La diferencia de toneladas sigue siendo definitiva.
- Un TOTAL que mezcla lotes finalizados y en cosecha rotula su TCH como **TCH a la fecha**, con asterisco en el informe y, en el Excel, el
  encabezado «Real / a la fecha» y el aviso «Lotes en cosecha: TCH a la fecha, no definitivo».
- Los avisos del total son los mismos en el tablero, el PDF, la imagen y el Excel (`totalNotes` en `compare.js`).
- Un lote **finalizado** da un resultado definitivo: verde si superó el estimado, rojo si quedó debajo, con signo y flecha.
- Un lote **en cosecha** muestra cifras a la fecha, en gris y sin flecha. Sin área cortada registrada, su TCH a la fecha es toneladas ÷ área del
  lote (la del plan oficial; la de la referencia elegida solo si el lote no está en el plan): la cifra real no cambia con el estimado contra
  el que se compara. Con área cortada registrada conserva el cálculo provisional sobre esa área.
- Un lote finalizado sin entregas produjo cero: su área es la cosechada si se registró; si no, la del lote.
- Solo aparecen lotes con entregas o finalizados. No hay renglones vacíos.
- Ya no se muestran en la presentación principal: avance físico, área oficial, superficie sin cosechar, fórmulas ni cumplimientos repetidos. Los
  datos se conservan en el modelo y siguen sirviendo para los cálculos.

## 2. Fechas

- El **período de recepción** de un lote va del primer al último ingreso de báscula. En un lote finalizado, el último ingreso es el término de la
  recepción.
- «Finalizar cosecha» ya no pide fecha. La hora en que se confirmó queda en el historial del lote.
- No se deduce ninguna fecha de corte en campo a partir de la báscula.

## 3. Informes

- **Informe comparativo** (PDF e imagen), con tres selecciones: en cosecha, finalizados y todos los lotes con entregas. Sale de lo que se está
  viendo: una finca, un productor, la Zona 5 o CASUR completo.
  - Encabezado compacto con el logo, el productor o la finca, la zafra y la fecha de corte de báscula.
  - Franja de indicadores consolidados y tabla con las columnas agrupadas en TCH y Toneladas, con fila TOTAL.
  - Con varios productores: una tabla por productor (por zona en CASUR) y el detalle por lote.
- **Ficha de lote**, de una página apaisada: estado, área, período de recepción, tabla de TCH y toneladas, la diferencia en grande y el mapa a la
  derecha, en proporción con los datos.
- **Excel** con la misma estructura: hojas En cosecha, Finalizados, Por productor y Báscula. Encabezados agrupados e inmovilizados, fila TOTAL,
  diferencias con flecha y color, y página apaisada ajustada al ancho para imprimir.
- El estimado es siempre el plan oficial. El Reestimado Dic. se elige al generar y sale rotulado «no oficial».
- Todo texto se mide antes de dibujarse: se achica o pasa a otro renglón. Un nombre largo ya no se encima con la fecha ni se recorta.
- Una página única mide lo que ocupa su contenido, sin media hoja en blanco.
  En el PDF conserva el ancho A4 vertical; solo la ficha de lote es apaisada.
- Cada cifra de las tablas se ajusta al ancho de su columna, con su flecha: una cifra de siete u ocho dígitos se achica y no invade la vecina.
- En un informe de varias páginas, el encabezado de las páginas siguientes trae el título completo; la franja del productor se repite con
  «(continúa)» cuando sus lotes siguen en otra página, no queda sola al pie, y la fila TOTAL pasa de página acompañada del último lote.
- La ficha de lote crece con sus notas: una nota larga no se corta.
- Programación de cosecha no cambia.

## 4. Pantallas

- **Tablero.** «En cosecha» y «Finalizados» usan la tabla comparativa. Cada productor se abre para ver sus lotes, con su período de recepción.
  Frente, boletos, jaulas, procedencia y método de cálculo quedan en la ficha del lote.
- **Ficha de lote.** Una franja con área, TCH estimado, TCH real o a la fecha y las diferencias.
- Finalizar, corregir el área, elegir varios lotes y reabrir funcionan igual. Ninguna decisión guardada cambia.

## 5. Maestro de Lotes

- El Maestro se llama **Maestro de Lotes** y dice «lote» en sus pantallas e informes. Los identificadores internos no cambian.
- Cronológico y Zonas presentan por defecto el plan oficial de zafra. Diciembre y octubre se consultan con un selector.
- Las referencias y aclaraciones quedan detrás del icono de información.
