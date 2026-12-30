# Cosecha 2.13.0 · Refinamiento de la vista ejecutiva e informes compactos

**App Maestra 1.32.0 · Cosecha 2.13.0.** Pedido del propietario del 30-Dic-2026. Publicada ese día (PR #137, `main` `ee223bb`). No cambia ningún estimado, cálculo, dato ni la sincronización. La vista Operativa no cambia.

## Vista ejecutiva

- **Aprobado por gerencia, no se rediseña:** los cuatro indicadores de resultados y la tabla comparativa. La primera fila se lee «General»; el ámbito sigue siendo Todo CASUR.
- **Encabezado:** sin el menú Avance, Lotes, Programa, Mapa y Datos, que sigue en Operativa. De lo que se abre desde la ejecutiva se vuelve con la flecha. El estimado es una lista corta: «Oficial Oct-26», «Optimista Oct-26» y
  «Reest. Dic-26». Los no oficiales van en su grupo y, elegidos, muestran el aviso «No oficial».
- **Información a pedido (`tip`):** las aclaraciones se abren con un icono, por clic o toque, y se cierran afuera o con Escape. Lo que condiciona una cifra deja su aviso a la vista: «Cobertura parcial», «Datos insuficientes».
  Este es el criterio para todo lo que se agregue a esta vista.
- **Avance general:** un anillo para toneladas y otro para área, con lo hecho y su meta, y una barra con los lotes por estado.
- **Seguimiento:** en cosecha, pendientes y saldo, cada uno con su color. Lo pendiente es el estimado de los lotes sin empezar; el saldo, la meta menos lo ingresado.
- **Proyección:** la meta se dice una vez. Las tres barras usan la misma escala, centrada en la meta: a la derecha lo que sobra, a la izquierda lo que falta. Verde, sobre la meta; ámbar, hasta 2 % por debajo; rojo, más abajo;
  neutro, igual. El signo, el texto y el lado de la barra dicen lo mismo que el color.

## Reportes

- **«Incluir detalle por lote y bloque»**, sin marcar en los informes de Todo CASUR, CASUR, zonas y Productores. Sin él quedan los indicadores, los consolidados por zona y finca, lo que está en cosecha por finca y los totales.
  «Detalle de bloques» se ofrece solo con el detalle marcado. Vale para vista previa, imagen, PDF y Compartir.
- Los informes de una finca, un lote, un bloque o una selección no cambian. El Excel lleva siempre su detalle por lote y su hoja de bloques.
- La proyección de cierre ya no sale en los reportes ni en el Excel.

## Límites

Sin verificar en un teléfono real, en Compartir ni en papel.

**Reversión:** `node tools/preparar-reversion.mjs 4870116 CARPETA 1.33.0 1.22.2`.
