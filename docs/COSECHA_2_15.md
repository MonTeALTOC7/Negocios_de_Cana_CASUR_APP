# Cosecha 2.15.0 · Liquidación Montelimar

**App Maestra 1.34.0 · Cosecha 2.15.0.** Pedido del propietario del 02-Ene-2027. Publicada el 02-Ene-2027 (PR #141, `main` `f20fb1a`). No cambia ningún estimado, ni el Maestro, ni Supabase, ni IndexedDB (sigue en la versión 1).

## Qué resuelve

- Hay lotes propios de la Zona 3 que cosecha y muele Montelimar. Están en el estimado oficial y su caña no pasa por la báscula de CASUR: su resultado llega en un Excel de liquidación.
- La caña de intercambio entrante (la que CASUR recibe) no cambia: sigue aparte y no suma en los ámbitos. Un archivo no puede liquidarla, ni a un lote de Productores.

## Cómo se carga

- **Datos → Liquidación Montelimar**, en la vista Operativa. Se pueden elegir juntos la liquidación y el plan de cosecha con su hoja Montelimar. Si el plan es el mismo que ya publica el Maestro, se guarda solo esa hoja; si ya está en uso, no se vuelve a preguntar. Se leen todas las hojas con formato de liquidación.
- Antes de guardar: lotes reconocidos, nuevos, actualizados, sin cambios, lo que no se incorpora y por qué, y lo que conviene verificar (área o variedad distinta del Maestro, TCH que no concuerda, ingresos en CASUR).
- **Códigos (`settlement.js`):** tres cifras de finca y tres de lote, y la finca tiene que ser la de la columna CF. Las tres equivalencias con letra confirmadas están en `EQUIV`. Un código que no se reconoce no se adivina: se indica el lote y queda guardado como decisión `alias`. Si después se quita, el resultado deja de sumar y se señala en «Por revisar».
- Una carga idéntica no se puede guardar. Una posterior agrega lo nuevo y reemplaza lo corregido; la anterior queda en la ficha y en el historial. «Deshacer esta carga» la devuelve.
- Un lote que el archivo no da por terminado, o sin estado, no se incorpora. Un renglón con datos y un código raro se informa; nunca desaparece sin decirlo. Los que no vienen siguen pendientes.
- Un lote propio sin estimado oficial suma en su zona como caña sin estimado.

## Qué cambia en los resultados

- El lote queda finalizado con el área y las toneladas liquidadas, y se compara con hectáreas liquidadas × TCH estimado. El área oficial del Maestro no cambia.
- Entra en avance, finalizados, finca, Zona Norte, CASUR, Todo CASUR, evolución, proyección, mapa, programación, PDF, imagen y Excel. Productores no cambia.
- **Nombres:** «Toneladas ingresadas» se conserva donde toda la caña pasó por la báscula de CASUR. Donde además hay liquidación dice «Toneladas cosechadas», y las fechas, «ingreso o corte».
- No se crean boletos, jaulas ni ingresos. El informe de un lote liquidado no ofrece detalle de báscula.
- El programa de Montelimar conserva su fecha; la ficha y «Programa» muestran al lado la de corte. Esos lotes ya no figuran como «fuera del plan».
- Si un lote tiene boletos en CASUR y una liquidación, no se suman: cuentan los boletos y queda «Por revisar» hasta que alguien lo cierre habiendo visto las dos cosas.
- Un lote liquidado no se cierra ni se reabre a mano. Si antes se había cerrado a mano, vale la liquidación.

## Datos y compatibilidad

- Cada archivo es un registro de la clase `sources`, con sus renglones en `liquidacion` y `parts` vacío. El servidor ya acepta esa clase: no hubo migración.
- Una versión anterior lo valida, lo guarda, lo reenvía intacto y no lo usa: muestra esos lotes pendientes hasta actualizarse. Comprobado con el código publicado de la 1.33.0.
- Se guarda todo el renglón, también KATM, CORE y las columnas que la app no conoce (`mas`), para la mejora de laboratorio. Hoy no se muestran.
- Como el resto de lo que se publica en Cosecha, estos registros los puede leer cualquiera que conozca el servicio.

## Pruebas

- `tests/cosecha-liquidacion.test.mjs` (22) y `tools/qa-cosecha-liquidacion.cjs` (12), con datos inventados.
- Dos revisiones independientes, con verificación de cada hallazgo. Lo confirmado está corregido y con su prueba. Ninguno cambiaba las cifras del primer archivo.
- Cambiaron las expectativas de seis pruebas: un lote que programa Montelimar se clasificaba como «fuera del plan» y ahora tiene su propia clase. Ninguna se quitó.

- `tools/qa-visitas-ux06.cjs` exigía «2026» en una fecha de hoy: desde el 01-Ene-2027 falla también en `main`. Ahora exige el año en curso. La app de Visitas no cambia.

## Límites

- Sin verificar en un teléfono real, en Compartir ni en papel.
- Con el filtro «Desde el…» de las entregas de báscula, lo liquidado se sigue mostrando entero: no son entregas.
- La evolución ordena por la hora en que se cargó el archivo, y dentro de él por fecha de corte.

## Reversión

`node tools/preparar-reversion.mjs ac074de CARPETA 1.35.0 1.22.2`. Vuelve el código de la 1.33.0 con un número mayor; las liquidaciones guardadas quedan en los equipos y en el servidor, sin usarse.
