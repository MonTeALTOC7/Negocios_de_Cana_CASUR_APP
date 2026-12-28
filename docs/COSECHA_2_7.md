# Cosecha 2.7.0 · Informes compactos, ingresos con hora y ficha del lote

**App Maestra 1.25.0 · Cosecha 2.7.0 · Maestro V1.13.1.** Publicada el 27-Dic-2026 (PR #117, `main` `aa8b02e`). Ninguna fórmula, base local, decisión guardada ni dato oficial cambia.

- **Detalle de bloques** (`preview.js`, `comparativeReport`, `executiveBook`): solo decide qué se dibuja. Nace apagado, salvo en el informe de un solo
  bloque. En el Excel, «Detalle» lleva un renglón por lote suelto o por bloque y los lotes de cada bloque van en «Bloques».
- **Bloques mezclados:** `members` devuelve aparte (`ref`) lo registrado en cada lote. `shown` lo muestra con ‡, sin color ni flecha. El modelo sigue sin
  darle un resultado propio.
- **Ingresos:** día y hora de SIAGRI, mínimo y máximo del ámbito y del período elegido. Un reporte sin hora se guarda como 00:00: se muestra solo el día.
  Por eso un ingreso real a las 00:00 en punto también sale sin hora; el importador no los distingue y no se modificó.
- **Columnas de los informes:** cada una mide lo que necesita su contenido. Las fechas pasan a dos renglones cuando no hay lugar.
- **Conteos:** Avance cuenta los lotes del plan oficial. En Lotes, los que existen solo en el reestimado se dicen aparte.
- **Después del cierre:** corrección, guía nueva, guía descubierta tarde y repetida quedaron probadas; el motor ya lo hacía bien y no se tocó.
- **Ficha del Maestro** (`harvest-layer.js` y su CSS): la fecha es la del plan oficial (936 lotes, idéntica al Excel). Con varios tramos se muestran todas
  si una de ellas es la del plan. Con semana y sin fecha se muestra la semana.
  Sin plan dice «Sin programar» y la fecha de Cronológico al lado. La edad se lee de la tarjeta del Maestro, que sigue en la página para los informes.
- **Límite conocido, anterior a esta versión:** si el archivo del plan trae dos renglones del mismo lote con fechas distintas, el motor conserva la
  primera. No hay casos en los datos publicados y el motor no se modificó.

## Pruebas

Unitarias 624, `qa-cosecha` 90 (dos comprobaciones nuevas: detalle de bloques y plegado), `qa-cosecha-generacion` 11 (ficha del lote en 320, 360, 390 y
1280 px), `qa-cosecha-app` 20 y `qa-cosecha-maestro` 30. No se verificó en un teléfono real, en Microsoft Excel ni en la impresión física.

La prueba de actualización (`qa-modulos-actualizacion.cjs`) ya no falla cuando el Maestro vuelve en Cosecha: exige que haya cargado y compara el Resumen.

## Reversión

`node tools/preparar-reversion.mjs 4d9b127 CARPETA 1.26.0 1.22.2`. Los datos se conservan.
