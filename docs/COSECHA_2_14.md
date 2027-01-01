# Cosecha 2.14.0 · Tramos de cosecha, estimado comparable, evolución y reportes compactos

**App Maestra 1.33.0 · Cosecha 2.14.0.** Pedido del propietario del 31-Dic-2026. Publicada el 01-Ene-2027 (PR #139, `main` `801250d`). No cambia ningún estimado (octubre, optimista ni diciembre), ni Supabase, ni IndexedDB (sigue en la versión 1), ni otro módulo.

## Estimado comparable

- **El error:** al cerrar un lote con menos superficie que la suya, las toneladas de esa parte se comparaban con el estimado del lote entero. El TCH estimado salía de una superficie y el real de otra.
- **La regla:** toneladas estimadas comparables = hectáreas cosechadas × TCH estimado. TCH real = toneladas ÷ hectáreas. En un conjunto, toneladas comparables ÷ esas mismas hectáreas. La variación del TCH y la de toneladas dicen siempre lo mismo.
- **La meta no cambia:** avance, saldo y proyección siguen contra el estimado completo. Lo que un cierre no cosechó falta en la meta, y no baja el cumplimiento de lo cosechado.
- Vale en pantallas, totales, informes, imagen, Excel y proyección: todo sale de `results.js` (`comparable`).
- Un conjunto con algún lote abierto es un seguimiento: se lee contra todo su estimado, como antes.

## Tramos (`cuts.js`)

- Un tramo es una parte del lote con su área, sus boletos, motivo, condición, corte, fechas, observación y, si se dibuja, su sector. El número de tramos no tiene límite.
- **Estados:** Pendiente, En cosecha, Cosecha parcial (un tramo cerrado y nada nuevo) y Finalizado. El tramo cerrado entra en lo finalizado; el resto sigue pendiente o en cosecha con su parte del estimado. El lote se cuenta una vez.
- Los boletos del tramo se guardan por guía: una carga posterior no cambia un tramo cerrado. Un boleto es de un solo tramo.
- Superficie excluida: se registra aparte, deja de estar por cosechar y no toca la meta.
- **Se guarda como decisión `tramo`, destino `lote#c-…`.** Es un tipo que las versiones anteriores ya aceptan: siguen sincronizando, ignoran el tramo y muestran el lote en cosecha. No hubo migración.
- **Dos equipos:** la clave de un tramo sale de su primer boleto. Si dos equipos cierran la misma parte sin verse, es el mismo registro o un conflicto para elegir. Un tramo con los boletos de otro, o junto a un cierre
  entero, no suma dos veces: sale en «Tramos por revisar».
- Si entra caña después de terminar por tramos, el lote sigue finalizado y avisa. «Mantener finalizado» la suma al último tramo.
- Con cargas mezcladas, o una división que la báscula no distingue, no hay tramos: el resultado sigue siendo del conjunto.

## Cierre y revisión (`views-cierre.js`)

- El cierre muestra antes de guardar: área del lote, ya cosechada, la que se cierra, el resto, toneladas, boletos e ingresos, estimado de esa área, TCH y diferencia.
- Si queda más del 2 % sin cerrar, pregunta qué pasa: se cosechó una parte, el lote terminó con esa superficie, o el resto no se cosecha. Un cierre normal no pregunta nada.
- **Cierres ya registrados:** «Cierres con menos superficie que el lote», en «Por revisar», los lista. «Revisar cierre» pasa uno a tramo o deja dicho que está bien. Nunca es automático, no se recarga la báscula y el cierre original queda en el historial.
- «Corregir» cambia área, fecha, motivo o boletos de un tramo; «Reabrir» lo anula. Cada cambio agrega un registro.

## Ficha y «En cosecha»

- La ficha abre con una barra de superficie (cosechada, en proceso, por cosechar) y cuatro cifras. Con el área trabajada escrita se ve el rendimiento provisional, sin color ni flecha, y no entra en ningún total definitivo.
- El gráfico por día aparece solo con más de un día de ingresos.

## Ingresos de báscula

- SIAGRI no trae número de viaje. Un ingreso es el mismo transporte con la misma hora de entrada; una jaula que vuelve cuenta otra vez. «JC…» es jaula y «CB…», carreta de bueyes.
- **Ton/jaula** = toneladas que llegaron en jaulas ÷ ingresos de jaula. Una carga con caña de un lote que el informe no incluye no entra en el promedio.
- El detalle del informe lleva una fila por ingreso, con sus boletos. El Excel conserva una fila por boleto y agrega su número de ingreso.

## Evolución y simulador (`evolution.js`, `views-evolucion.js`)

- «Evolución», desde Avance en las dos vistas: cada cierre, tramo, reapertura, corrección o ingreso posterior con el resultado de antes y de después. Por movimiento, día, semana o mes; por fecha y hora; con filtros, orden por impacto y Excel.
- **No se guarda nada nuevo.** Se reconstruye de las decisiones y cargas que ya están en el registro, con las cuentas de la pantalla: por eso lo anterior a esta versión también se ve y llega a los demás equipos por la sincronización de siempre. Los estimados son los vigentes.
- Con muchos cierres la pantalla abre enseguida, dice cuánto lleva y se completa sola. Un dato nuevo no la rehace: sigue desde donde estaba.
- «Simular resultado» quita cierres y muestra real, simulado y diferencia. Es una resta: no dice por qué rindieron así ni cambia datos.

## Reportes y mapa

- Mapa después de la tabla, al final o sin mapa; ilustraciones sin marcar; detalle de báscula. Se recuerdan en cada equipo.
- Todo sigue en la misma hoja mientras quepa. La imagen es esa hoja; si son varias, el informe con su mapa y aparte el detalle.
- Informe de un tramo: solo su tierra y sus boletos. El de un lote parcial separa lo cerrado de lo que falta.
- **Sector:** se dibuja o se importa (GeoJSON, KML) sobre el lote, es opcional y avisa si se sale, se superpone o se cruza. Es una referencia: las hectáreas del tramo no cambian. Incendio en naranja.

## Pruebas

- `tests/cosecha-tramos.test.mjs`: los casos del pedido, 200 combinaciones al azar (cada lote una vez, meta fija, ninguna tonelada perdida ni repetida) y 60 historias al azar con los tres estimados, iguales a recalcular todo
  en cada momento.
- `tools/qa-cosecha-tramos.cjs`: cierre, conversión, corrección, informes, evolución, simulador, sector, segundo equipo y teléfono. Entra en la batería.
- Las expectativas de `qa-cosecha`, `qa-cosecha-ejecutiva` y `cosecha-resultados` que comparaban un área parcial con el estimado completo pasaron al comparable. Ninguna se quitó.
- `qa-cosecha-ejecutiva`, comprobación del marco: medía el ancho mientras el marco se animaba y fallaba con la máquina cargada (1097 y 1269 en vez de 1280). Ahora espera a que termine; el valor exigido es el mismo.

## Límites

- Una carga con más de un transporte a la misma hora se separa por su código; SIAGRI no da otro dato. Un cierre anterior con menos superficie no se puede clasificar solo: lo decide una persona.
- La primera vez, con 800 cierres y 300 cargas, armar la evolución lleva unos 15 s en computadora y cerca de 50 s en un teléfono modesto (medido con datos sintéticos). Hoy son segundos.
- Un equipo que siga en 1.32.0 o anterior no muestra los tramos: ve el lote en cosecha. Cuando se actualiza, los ve.
- Sin conexión, el mapa para dibujar un sector no trae la imagen satelital.
- Sin verificar en un teléfono real, en Compartir ni en papel.

**Reversión:** `node tools/preparar-reversion.mjs 4a0ea85 CARPETA 1.34.0 1.22.2`. Los tramos quedan guardados y la versión anterior los ignora.
