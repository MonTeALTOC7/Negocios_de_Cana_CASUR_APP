# Cosecha 2.4.0 · Informes comparativos y tablas simplificadas

**App Maestra 1.21.0 · Cosecha 2.4.0 · Maestro V1.13.0.** Visitas sigue en 1.22.1 y los datos en `2026.12.26-aforo.1103`. No cambia Supabase,
Worker, R2 ni el esquema de ninguna base local. La sincronización sigue apagada. No se modifican el plan oficial, el reestimado de diciembre, los
registros de báscula, las decisiones de cierre ni las áreas guardadas.

## 1. Una sola tabla comparativa

La pantalla, el PDF, la imagen y el Excel usan el mismo renglón, calculado en `modules/cosecha/js/results.js` (`comparative`):

| Columna | Qué es |
|---|---|
| Área (ha) | Una sola cifra: el área cosechada si está registrada; si no, el área del lote |
| TCH estimado | El del plan oficial. Con el reestimado de diciembre, solo si se elige |
| TCH real | Toneladas ÷ área. En un lote en cosecha se llama **TCH a la fecha** y no es definitivo |
| Diferencia TCH | Real − estimado |
| Toneladas estimadas, reales y diferencia | La diferencia es reales − estimadas |
| Variación % TCH | TCH real ÷ TCH estimado − 1. No es la variación de toneladas: difieren cuando el área cosechada no es la del plan |

- La fila **TOTAL** pondera por área: toneladas ÷ hectáreas de los mismos lotes. Nunca promedia los TCH.
- Un lote **finalizado** da un resultado definitivo: verde si superó el estimado, rojo si quedó debajo, con signo y flecha.
- Un lote **en cosecha** muestra cifras a la fecha, en gris y sin flecha. Sin área cortada registrada, su TCH a la fecha es toneladas ÷ área del
  lote. Con área cortada registrada conserva el cálculo provisional sobre esa área.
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
