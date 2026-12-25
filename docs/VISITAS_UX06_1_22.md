# Visitas 1.22.0 · App Maestra 1.15.0 (UX06): el productor al frente y evidencias claras

**Estado: publicada el 25-Dic-2026 (PR #100).** No cambia IndexedDB (sigue en v5), Supabase, Worker, R2 ni la dirección de la aplicación.
F4 sigue **apagada**: hasta activarla, los originales se siguen subiendo solos, como hoy (§ 6).

Capturas con datos ficticios en `docs/evidencias-visitas-ux06/`: antes y después, tema claro y oscuro. Son de un navegador emulado.

## 1. Causas encontradas en el código

| Problema reportado | Causa |
|---|---|
| Texto casi invisible en «Original / Etiquetada» y en los estilos de etiqueta | `.vc-seg` se declaraba después de `.vc-seg--dark` con la misma especificidad: reponía el fondo claro bajo un texto pensado para fondo oscuro |
| Franja blanca enorme en fotos horizontales | El selector de estilos era hijo de la grilla del visor y se estiraba para llenar la fila |
| «GPS del teléfono undefined s después» en el visor | Se armaba el texto con la demora aunque la foto no la tuviera |
| Mapa ilegible en la etiqueta | Ocupaba entre 15 y 22 % del ancho y encuadraba la finca entera |
| Códigos impresos en la etiqueta Técnica | El pie incluía identificador, SHA-256 y avisos del GPS |
| Los originales suben solos | Es el comportamiento anterior a F4, que está desarrollada y apagada. No es una falla nueva |
| «Plagas» casi no se podía tocar a 412 px de ancho | Una familia con una sola categoría repartía tres columnas: el botón quedaba de 30 px |
| La pantalla volvía sola a otra pestaña o período | El repintado por cambio de datos reponía el estado guardado al empezar, no el que la persona acababa de elegir |

## 2. Qué cambia para quien la usa

**Fotografías en la nube (UX06.1).** Se ve con F4 activa.

- La copia habitual pesa hasta 500 KB. «Más detalle» llega a 2.000.000 bytes y la miniatura a 60 KB.
- Antes de subir se comparan el original y la copia, con peso original, peso real y ahorro. Se suben exactamente los bytes que se vieron.
- Se elige foto por foto o varias a la vez. Ninguna viene marcada. El original va a la nube solo con confirmación expresa.
- Estados: solo local, pendiente, sincronizando, optimizada en la nube, original respaldado y error.

**Visor, etiquetas y mapa (UX06.2).**

- Visor con la foto como protagonista, controles de 44 px y acciones en un menú. Los datos técnicos (GPS, huella, respaldo) quedan en
  «Detalles técnicos de la evidencia». No se borró ninguno.
- Cinco estilos: Productor, Interna, Compacta, Técnica y Sin mapa. En todos se elige qué datos salen y si lleva mapa.
- El mapa muestra el contorno real de la suerte, sus vecinas, el punto donde se tomó la foto, el norte y la escala. Si el punto está
  fuera, se dibuja donde está. Sin GPS válido no se dibuja un punto.
- Una reunión o una atención sin suerte no lleva mapa, variedad ni edad.
- La etiqueta sale del original, a resolución completa. Si en el teléfono solo hay una copia, se dice.
- Tema claro, oscuro o automático, en Datos → Pantalla. Es de cada equipo; los informes y las etiquetas no cambian.

**Expediente del productor (UX06.3).**

- El nombre encabeza, con finca, última actividad, pendientes y acciones: visita, evidencia, recomendación y atención.
- Cada indicador abre sus registros y lleva al historial ya filtrado.
- Historial con filtros por fecha, finca o suerte, tipo y categoría. Galería con filtros propios. Cada suerte tiene su historial agronómico.
- Al volver se conservan pestaña, filtros y posición.
- «Visita formal» se muestra como «Visita de campo». Los identificadores internos y lo ya guardado no cambian.

**Registro y evidencias (UX06.4).**

- Cada foto puede llevar descripción, **asunto**, categoría propia, finca y suerte, y vínculo con una visita, una observación de esa
  visita, un hallazgo o un seguimiento. Todo es opcional y se corrige después.
- El asunto agrupa varias fotos sin crear un hallazgo. Se filtra en Evidencias y en la galería del productor.
- **«Ordenar»** aplica asunto, categoría, lugar o vínculo a varias fotos a la vez.
- Cada observación de una visita muestra sus fotos; se le toman nuevas o se eligen ya tomadas. No se copia ningún archivo.

**Teléfono (UX06.5).** Botones de 44 px, filtros en dos columnas y nada más ancho que la pantalla desde 320 px.

## 3. Datos: qué se agrega

Dos campos opcionales en la fotografía: `subject` (asunto, hasta 80 caracteres) y `observationId` (observación de su visita). El
servidor guarda la ficha completa, así que no requiere migración. Las versiones anteriores no los muestran, pero **los conservan** al
editar la misma foto: hay una prueba que abre la base con 1.21.0, edita y vuelve. Al cambiar una foto de visita se quita su
`observationId`, porque pertenecía a la anterior. `cloudPolicy` sigue con los mismos valores: «Más detalle» se guarda como `copia`.

## 4. Pruebas

Los resultados de la batería completa figuran en la PR. Se agregaron:

- `tools/qa-visitas-ux06.cjs` (24): 29 pantallas en tema claro (360 y 412 px) y oscuro (360 y 320 px), con contraste ≥ 4.5:1, sin desborde y controles de
  40 px o más; expediente, regreso con contexto, asunto, orden y vínculo en lote, observación, etiqueta sin suerte, cambios que llegan de otro teléfono y convivencia con 1.21.0.
- `tools/qa-visitas-f4.cjs` (+2): revisión previa, peso y subida de los mismos bytes; un archivo que ya está en la nube no se vuelve a subir.
- `tests/visitas-ux06.test.mjs` (7) y `tests/visitas-labels.test.mjs` (+2).
- `tools/visitas-demo.cjs` y `tools/capturas-visitas.cjs`: datos ficticios y capturas.

**Corregido en la revisión final, antes de proponer la publicación:**

- Escribir la descripción de una foto reenviaba también su asunto y su observación, y podía pisar los que llegaron de otro teléfono.
- Al corregir la finca o recuperar una foto sin su visita, quedaba la marca de una observación de la visita anterior.
- Con F4 encendida, una foto chica podía ponerse en cola una y otra vez con «Más detalle» aunque el archivo fuera el mismo.
- Defecto anterior a UX06, también en 1.21.0: al cerrar la sesión desde otra ventana, la pantalla de bloqueo se pintaba dos veces y podía
  borrar el usuario recién escrito. Hizo fallar una vez `qa-visitas-166` (5a). Reproducido en las dos versiones y corregido; no afectaba datos.

**Expectativas de pruebas anteriores que cambiaron, porque lo pedido las contradice.** Ninguna se quitó ni bajó su total:

| Antes exigía | Ahora exige | Motivo |
|---|---|---|
| Mapa entre 15 y 22 % del ancho | 36 % (27 % en fotos horizontales), con escala | Se pidió un mapa legible |
| Compacta y Técnica con código, huella y aviso de GPS | Que no aparezcan | Se pidió no imprimirlos |
| Tres estilos idénticos, byte por byte, a los de la versión anterior | Cinco estilos correctos en cuatro tamaños, y respeto a lo elegido antes | Se rediseñaron |
| Compacta siempre con mapa | Con mapa solo si se enciende | Se pidió el mínimo espacio |
| «Visita formal» | «Visita de campo» | Cambio de nombre pedido |
| Datos agronómicos del expediente siempre abiertos | Abiertos en pantallas anchas, plegados en el teléfono | El productor va primero |

## 5. Riesgos y límites

- **No se probó en un Android físico.** El contraste está medido, pero la lectura al sol y el rendimiento en un teléfono modesto no.
- La copia habitual se midió con fotos sintéticas: falta confirmar con fotos reales que se distingan insectos o síntomas finos. Para eso
  están la comparación previa y «Más detalle».
- Generar la etiqueta a resolución completa usa memoria. Si el teléfono no alcanza, sale más liviana y se avisa.
- Dos equipos que cambian a la vez el asunto de la misma foto siguen la regla de conflictos vigente: se avisa y se elige.
- `compat-1.20.0-c` sigue abierto: continuidad § 6.

## 6. Preparación de F4

La aplicación está lista. **Falta que todos los equipos sean compatibles** y no es algo que se resuelva con código:

1. El Equipo 2 usó 1.10.0 o anterior por última vez el 19-Dic-2026. Hay que abrir ahí la versión vigente y guardar un cambio, o declararlo
   retirado.
2. Confirmar cuántos equipos se usan.
3. Autorizar un inventario nuevo, de solo lectura. Vence a los 7 días.
4. Autorizar la activación. Pasos en `docs/VISITAS_UX05_1_19.md` § 6.

**Límite del servidor actual:** no acepta la ficha de una foto sin ningún archivo. Con F4 activa, una foto «solo local» no envía el archivo
ni sus datos: no se ve en otros equipos hasta subir al menos una miniatura. Visitas, hallazgos, observaciones y seguimientos se
sincronizan siempre. Quitar ese límite es F4.3 y necesita la migración M1, no autorizada.

## 7. Reversión

Publicar el código anterior con un número mayor (`tools/preparar-reversion.mjs`). No hay que deshacer datos: 1.21.0 lee y conserva todo lo
que guarda 1.22.0, y deja de mostrar el asunto y la observación de la foto.
