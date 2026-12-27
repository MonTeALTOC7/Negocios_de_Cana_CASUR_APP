# Cosecha 2.6.0 · Resultados definitivos, bloques y reportes

**App Maestra 1.24.0 · Cosecha 2.6.0.** Publicada el 27-Dic-2026 (PR #115, `main` `7ffadb2`). No cambia ninguna base local, decisión guardada, dato oficial, servicio ni infraestructura.

## Reglas (un solo modelo: `modules/cosecha/js/results.js`)

- **Resultado:** solo con el lote o bloque finalizado y su área confirmada. TCH = toneladas ÷ área. Un total suma toneladas y hectáreas de los mismos
  lotes; nunca promedia TCH. Un finalizado sin área confirmada y la caña sin estimación quedan afuera y se dice cuánto es.
- **En cosecha:** estimado, recibido, % recibido, área trabajada si se registró y primer y último ingreso. Sin TCH, diferencia ni variación.
- **Bloque con cargas mezcladas:** el rendimiento es el del bloque; cada lote conserva las toneladas y boletos que registró SIAGRI. Elegido a medias no
  tiene resultado. **Sin mezclar:** total y resultado de cada lote. El total de la finca no los cuenta dos veces.
- **Zafra:** lo pendiente es lo estimado de los lotes sin empezar, no la meta menos lo recibido.
- **Referencia:** oficial por defecto; Reestimado Dic. por elección. Donde diciembre no trae el dato se usa el oficial y se marca con †.
- Un boleto que SIAGRI corrige después del cierre actualiza las toneladas y no cuenta como entrega nueva.

## Reportes

- La vista previa abre directo con lo que corresponde: resultado, seguimiento, comparativo o programación. Una zona ofrece además finalizados, en cosecha
  y zafra. Imagen, PDF y Excel salen de lo mismo que se ve.
- Mapa: imagen de Esri World Imagery, el proveedor que ya usaba la app, con su atribución. Cada mosaico se pide una vez por sesión. Sin conexión sale el
  contorno y se avisa.
- Con imagen satelital la foto se guarda en JPG; sin ella, en PNG.

## Reversión

`node tools/preparar-reversion.mjs 115e0d7 CARPETA 1.25.0 1.22.2`. Los datos se conservan: el formato de las decisiones no cambió.
