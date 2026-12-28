# Cosecha 2.8.0 · Informe para el productor y detalle de báscula

**App Maestra 1.26.0 · Cosecha 2.8.0.** Publicada el 27-Dic-2026 (PR #119, `main` `ae068a2`). Ninguna fórmula, base local, decisión guardada ni dato oficial cambia.

- **Indicadores:** en un lote, bloque, selección o finca con resultados finalizados son tres: área, toneladas reales y TCH real. La comparación con el
  estimado va solo en la tabla. Los informes de Zona 5, de CASUR y el de zafra conservan los suyos.
- **Palabras:** «Diferencia» y «Variación TCH (%)» en informes y Excel. El tablero en pantalla conserva Δ, como se pidió en la 2.7.0.
- **Detalle de báscula** (`weighing.js`, motor puro; `scaleSheets` lo dibuja): resumen, subtotales por lote y las entregas en orden de llegada, por día, o por
  finca si hay varias. Empieza siempre en otra hoja, repite los encabezados y termina con el total conciliado contra el informe. Si el
  informe deja un lote fuera de sus totales (sin área confirmada, sin estimación, un bloque a medias), esas toneladas se dicen aparte. No lleva estimados.
  No se ofrece para una zona entera.

## Qué significa cada campo de SIAGRI

Verificado sobre las 1,146 filas de un reporte real:

| Campo | Qué es | Cómo se usa |
|---|---|---|
| `Nro.Guías` | Un boleto; no se repite | Un renglón por guía, con su última versión |
| `Nro.Vag/Can` | La jaula (`JC…`) o el camión (`CB…`) en que llegó | «Jaulas distintas»: la misma jaula vuelve varias veces, así que no equivale a boletos ni a viajes. Los camiones se cuentan aparte |
| `Equipo` | El equipo que la trajo | Se muestra como viene |
| `Ton.Cana` | Toneladas de caña | Es la única cifra de peso: el reporte no trae bruto ni tara |

Si un boleto no dice en qué llegó, no se informa un total de jaulas. Si un peso trae tres decimales se muestran, para que los renglones sumen el total.

## Exportaciones

- **PDF:** informe principal y, si se pide, el detalle. **Imagen y Compartir:** el informe es siempre su propia imagen; el detalle, una por hoja hasta cuatro. Con más, Compartir manda el PDF.
- **Excel:** con el detalle, «Detalle de báscula» reemplaza a «Báscula» y el Resumen dice boletos, toneladas y diferencia con el informe. Sin él, queda como antes.
- **Límite:** con más de 1,000 boletos el PDF trae el resumen y los subtotales, y avisa que la lista completa está en el Excel: dibujar tantas hojas puede agotar la memoria de un teléfono.

## Pruebas

Unitarias 628 (cuatro nuevas) y `qa-cosecha` 91 (una nueva; «páginas extremas» también revisa el detalle con 1, 37, 210 y 1,001 boletos). No se verificó en un
teléfono real, en Microsoft Excel ni en papel.

## Reversión

`node tools/preparar-reversion.mjs 256348a CARPETA 1.27.0 1.22.2`. Los datos se conservan.
