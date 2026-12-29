# Cosecha 2.11.0 · PDF con texto real e informe para el productor

**App Maestra 1.30.0 · Cosecha 2.11.0.** Pedido del propietario del 29-Dic-2026. Publicada ese día (PR #131, `main` `161aa50`). No cambia ningún cálculo, dato, tabla ni paginación.

## Qué cambia

- **Encabezado:** «Est. Oct-26», «Est. optimista Oct-26, no oficial» o «Reest. Dic-26, no oficial» (`refLabel`, en `compare.js`). También en el Excel.
- **Boleto/Jaula:** cada boleto es una entrega. Si una jaula vuelve, cuenta otra vez, y un camión directo cuenta como un boleto. Salen «Jaulas distintas» y «Otros transportes» de los indicadores, los subtotales y el
  resumen del Excel. El detalle conserva la jaula o el transporte y el equipo de cada boleto.
- **Conciliación:** «Conciliado con el informe de báscula» solo si coincide. Siguen los avisos de diferencia, de lotes fuera de los totales y de boletos sin transporte.
- **Informe para el productor:** área cosechada, toneladas ingresadas y TCH con ilustraciones propias (`report-icons.js`) y cifras más grandes, en la misma altura. Los ocho indicadores del comparativo no cambian.
- **PDF nativo** (`pdf.js`): texto que se busca, selecciona y copia; tablas, líneas, contornos e ilustraciones en vectores.

## Cómo funciona el PDF

Cada página se dibuja una sola vez, en su lienzo, y `record` anota esos mismos trazos. De ahí se escribe el PDF, con las tipografías Inter que ya usaban los informes del Maestro. Los informes no se reescribieron y no hay
dependencias nuevas. Vale para comparativo, productor, zafra, detalle de báscula y programación.

- El mapa satelital, con sus lotes, escala y atribución, va como una imagen a 300 puntos por pulgada. El logo también es una imagen.
- La imagen para WhatsApp y Compartir no cambian.
- Sin conexión funciona: las tipografías se guardan con el Maestro.
- Si faltara una tipografía o una letra no estuviera en ella, el PDF sale como antes, con cada página en imagen.

Tamaño de un informe de tres páginas con mapa satelital y 58 boletos: 1.0 MB, contra unos 3.7 MB. Sin mapa satelital, 0.15 MB.

## Límites

- Los números de lote y la atribución escritos sobre el mapa satelital son parte de esa imagen: no se pueden buscar.
- Sin verificar en un teléfono real, en Compartir, en Adobe Acrobat ni en papel. Se leyó con Poppler.

**Reversión:** `node tools/preparar-reversion.mjs 3f8c42a CARPETA 1.31.0 1.22.2`.
