# F3 · Etiquetado, evidencia rápida y comunicación con el productor

**Estado (23-Dic-2026):** diseño acordado con las opciones recomendadas F3-D1 a F3-D4. F3.1 en Visitas 1.16.0
(`docs/VISITAS_UX05_1_16.md`), F3.2 en 1.17.0 (`docs/VISITAS_UX05_1_17.md`) y F3.3 en 1.18.0 (`docs/VISITAS_UX05_1_18.md`). Requisitos: secciones G, H y J de UX05, decisiones
D5, D6 y D7, y `docs/ESTANDAR_EDITORIAL_INFORMES.md`.

## Resumen

- F3 se puede hacer **sin tocar Supabase, el Worker ni R2**, sin cambiar la base local y sin servicios nuevos.
- Son tres entregas independientes: **F3.1** etiqueta y dibujo, **F3.2** evidencia rápida, **F3.3** ficha y compartir.
- El original nunca se modifica. Los dibujos se guardan como datos aparte.
- La aplicación prepara; **vos elegís a quién y tocás enviar**. No redacta, corrige ni resume tus recomendaciones.
- Necesito cuatro decisiones tuyas (sección 8).

**Cambio de numeración:** en el plan original, F3 era la copia optimizada de fotos (≤ 2 MB) y las etiquetas estaban en
F5. Sigo tu orden. La copia optimizada pasa a F4, junto con elegir dónde se guarda cada foto, porque van unidas y esa
parte sí necesita la migración M1. Mientras tanto se siguen subiendo los originales, como hoy.

## 1. Qué hay hoy y qué falta

Revisado en el código de 1.14.0:

| Hoy | Problema | F3 |
|---|---|---|
| Tres variantes: Compacta, Técnica y Sin mapa | Se elige la variante, no el contenido | Se conservan, y se puede elegir cada dato |
| La etiqueta lleva el comentario **o** la observación | No distingue observación, diagnóstico y recomendación | Tres textos separados, con título |
| No incluye la recomendación | Es lo que más le sirve al productor | Se puede incluir, completa |
| La salida se limita a 2048 px de lado mayor | Pierde detalle frente al original | Elegir: liviana o resolución original |
| No se puede dibujar sobre la foto | Hay que explicar por texto dónde está el problema | Flecha, círculo, trazo y texto corto |
| «Ficha de seguimiento técnico», una imagen larga | Lleva referencia interna, historial, «Hallazgo de campo independiente», «GPS de la cámara» y frases de sección vacía | **Ficha de atención** en PDF, limpia |
| «Maduración probable (probable por edad)» | Redundante | Solo el nombre de la etapa (D6) |
| Compartir genera el archivo **después** del toque | Si tarda, el navegador puede negarse a compartir y la app lo descarga sin explicarlo | Preparar primero, compartir con un segundo toque |
| Evidencia rápida guarda y abre la página de la foto, con muchos botones | Compartir exige buscar | Una pantalla con dos acciones principales |

## 2. F3.1 · Etiqueta y dibujo

![Compositor de etiqueta](evidencias-visitas-ux05/p6-etiqueta.jpg)

### Contenido de la etiqueta

| Dato | Plantilla «Productor» | Plantilla «Interna» | De dónde sale |
|---|---|---|---|
| Productor, hacienda y suerte | Sí | Sí | Registro |
| Fecha | Sí | Sí, con hora | Captura de la foto |
| Categoría | Sí | Sí | Hallazgo o foto |
| Observación | Sí | Sí | Hallazgo; si no hay, comentario de la foto |
| Recomendación | Sí | Sí | Recomendación vigente vinculada |
| Dibujos | Sí | Sí | Foto |
| Diagnóstico | No | Sí | Hallazgo |
| Variedad y edad | No | Sí | Maestro, a la fecha de la foto |
| Etapa | No | No | Solo el nombre, sin presentarla como observada |
| Coordenadas | No | Sí, si son verificables | GPS |
| Responsable | No | Sí | Registro |
| Mapa de la finca | No | Sí | Geometría local |

- Son valores iniciales: cada dato se enciende o apaga con vista previa inmediata, y la elección se recuerda en ese teléfono.
- **Compacta, Técnica y Sin mapa siguen disponibles** y dan el mismo resultado que hoy.
- Un dato vacío no aparece, ni deja su título.
- Si hay varias recomendaciones vigentes, se elige cuál. Nunca se unen ni se escoge una en silencio.
- Las eliminadas no se ofrecen.

### Composición

- **La foto va completa y sin texto encima.** Solo la cubren los dibujos que agregues.
- Foto horizontal: texto al pie. Foto vertical: al pie o al costado, a elección.
- Los textos no se cortan. Si el pie supera la mitad del alto de la foto, la app avisa y ofrece quitar datos o usar la ficha.
- **Liviana** (2048 px, para chat) es la opción inicial. **Resolución original** se genera desde el archivo de la cámara.
- Es un JPEG nuevo, de calidad alta. El original no se recomprime ni se reemplaza.
- Si el original no está en ese teléfono, lo dice antes de compartir.
- Si el teléfono no tiene memoria para la resolución original, avisa y ofrece la liviana. No falla en silencio.

### Dibujo

![Dibujar, compartir y comunicar](evidencias-visitas-ux05-f3/f3-pantallas.jpg)

- Herramientas: flecha, círculo, trazo libre y texto de hasta 40 caracteres.
- Un solo estilo: amarillo CASUR con borde oscuro, legible sobre caña, suelo y cielo.
- Mover, cambiar tamaño, quitar, deshacer y rehacer. Zoom con dos dedos.
- Con borrador automático: una llamada no pierde el dibujo.
- «Quitar dibujos» los oculta de la etiqueta o los elimina, a elección, con historial.

**Cómo se guarda:** en la ficha de la foto, como lista de figuras.

```json
"annotations": {"v": 1, "w": 4000, "h": 3000, "items": [
  {"id": "a1", "t": "circulo", "p": [0.41, 0.38, 0.62, 0.55]},
  {"id": "a2", "t": "texto", "p": [0.10, 0.08], "s": "Foco inicial"}]}
```

- Las posiciones son proporciones de la imagen ya orientada: sirven igual en la foto, la miniatura y el PDF.
- Límites: 30 figuras, 200 puntos por trazo (se simplifica al soltar) y 16 KB. El servidor admite 64 KB por registro.
- Viaja con la ficha, sin subir otra vez la foto.
- **Compatibilidad probada:** 1.10.0, 1.11.0, 1.12.0 y 1.13.0 no muestran los dibujos, pero los conservan al editar la foto.
- Si dos equipos dibujan a la vez, se elige una versión con la pantalla de comparar que ya existe. No se mezclan.

## 3. F3.2 · Evidencia rápida

![Evidencia rápida](evidencias-visitas-ux05/p4-evidencia.jpg)

*La maqueta incluye «Destino del archivo», que corresponde a F4. En F3 esa sección no aparece.*

**Para qué sirve:** documentar y compartir algo puntual, sin crear un hallazgo ni una visita.

1. **Foto.** Cámara o galería. **Se guarda al tomarla**, antes de pedir ningún dato: nunca se pierde.
2. **Suerte.** La del GPS si es confiable, con «Cambiar». Con lindero o duda, pregunta. Una foto vieja de la galería no toma la ubicación actual. Son las reglas de F1, sin cambios.
3. **Texto, categoría y dibujo.** Todos opcionales.
4. **«Guardar»** o **«Guardar y compartir».**

- Varias fotos en una captura comparten suerte y categoría; el texto y el dibujo son de cada una.
- Lo demás (vincular, crear hallazgo, corregir ubicación, descargar, historial, eliminar) pasa a un menú «Más». No se quita ninguna función.
- **Vincular después** usa «Agregar existente», de F2.2: no copia la foto.
- **No se convierte sola en hallazgo.** «Crear hallazgo con esta foto» sigue siendo una decisión.
- **Bandeja «Por ordenar»** en Evidencias: fotos sin suerte, sin vínculo o sin descripción. Solo las muestra.

## 4. F3.3 · Comunicación con el productor

### Ficha de atención

![Ficha de atención](evidencias-visitas-ux05/p7-ficha.jpg)

*La maqueta muestra «Etapa de referencia por edad». Con D6, en la ficha irá solo el nombre de la etapa.*

| Parte | Regla |
|---|---|
| Encabezado | Logo, «Ficha de atención», productor destacado, hacienda, suerte y fecha. A la derecha, «Negocios de Caña · CASUR» y «Consulta: fecha · hora», según el estándar |
| Fotos | Una grande, o hasta cuatro. Completas, sin recortar, con dibujos si los tienen |
| Observación, diagnóstico y recomendación | Bloques distintos. La recomendación es el más visible |
| Datos del cultivo y mapa | Opcionales, apagados al inicio |
| Próxima revisión | Solo si hay fecha |
| Pie | «Negocios de Caña · CASUR» y «Página X de Y» |

**Nunca aparecen:** referencias internas, huellas, «técnico» en el título, historial, «Hallazgo de campo independiente»,
«GPS de la cámara», secciones vacías ni explicaciones de método.

- Sirve para un hallazgo, una atención, una recomendación suelta o una visita con varias suertes.
- PDF carta, con texto que se puede seleccionar. Lo genera el teléfono, también sin conexión.
- Usa jsPDF, que ya está en Producción. Se carga solo al pedir un PDF. Suma unos 420 KB a la instalación y **no modifica el módulo Producción**.
- **No se guarda en la nube.** `ACCEPT_DOCUMENTS` sigue apagado.
- Nombre del archivo: `Ficha_Atencion_{Finca}_Suerte_{NN}_{DD-MMM-AAAA}.pdf`.
- **«Ficha de seguimiento» se conserva** como documento interno, con ese nombre y sin la palabra «técnico».

### Mensaje de texto

Se arma con una plantilla fija: finca y suerte, fecha, observación, recomendación y próxima revisión.

- **Copia tus palabras exactas.** Podés editar el mensaje antes de compartir; eso no cambia lo registrado.
- «Copiar» funciona siempre, incluso en equipos que no permiten compartir archivos.

### Compartir

1. La app prepara la foto, la ficha y el texto, y muestra cuánto pesa cada uno.
2. Tocás «Abrir compartir del teléfono» y elegís la aplicación y la persona.
3. Si el teléfono no admite el archivo, la app lo **dice** y ofrece descargar y copiar el texto.

Algunas aplicaciones ignoran el texto cuando reciben un archivo. Por eso «Copiar» queda siempre a mano. Hay que
comprobarlo en tu teléfono con WhatsApp.

### Constancia

El navegador no informa si el mensaje se envió. Por eso la app **no afirma** «enviado»: pregunta «¿Se lo comunicaste al
productor?». Si respondés que sí, guarda fecha, medio, quién y **qué versión** de la recomendación.

Si después se edita la recomendación, aparece «Cambió después de comunicarla». Así se sabe que el productor tiene la
versión anterior.

## 5. Cambios técnicos

| Parte | Cambio |
|---|---|
| `label-model.js` | Lista de datos, plantillas y reglas de vacío (sin pantalla, con pruebas unitarias) |
| `labels.js` | Textos separados, pie o costado, resolución original y dibujos. Las tres variantes actuales no cambian |
| **Nuevo** `annotations.js` | Figuras, límites, simplificación y trazado. Lo usan pantalla, etiqueta y PDF |
| **Nuevo** `views-draw.js` | Editor táctil |
| **Nuevo** `views-share.js` | Preparar, revisar y compartir |
| **Nuevo** `ficha.js` | Contenido de la ficha y PDF, con las mismas fuentes que los informes |
| `views-main.js` | Evidencia rápida y menú «Más» |
| `model.js` | `annotations` entra en edición, historial y comparación de versiones |
| Copia de jsPDF en carpeta compartida | Con su licencia |

Datos nuevos: `annotations` en fotos y `communications` en recomendaciones. Son campos agregados; **ningún registro
existente se modifica**. Las plantillas elegidas son preferencias de cada teléfono y no se sincronizan.

## 6. Pruebas y aceptación

| # | Se acepta si |
|---|---|
| 1 | El original tiene la misma huella antes y después de dibujar, etiquetar, compartir y sincronizar |
| 2 | Los doce datos se pueden encender y apagar; un dato vacío no deja rastro |
| 3 | Compacta, Técnica y Sin mapa dan el mismo resultado que en 1.14.0 |
| 4 | Con textos de 2.000 caracteres nada se corta, en foto vertical y horizontal |
| 5 | La salida en resolución original tiene el mismo ancho de foto que la cámara (con el texto al pie) |
| 6 | El dibujo cae en el mismo punto en pantalla, etiqueta y PDF, también en fotos giradas |
| 7 | La recomendación compartida es idéntica, carácter por carácter, a la guardada |
| 8 | La ficha no contiene ninguna de las expresiones prohibidas ni secciones vacías |
| 9 | Cancelar en cualquier paso no pierde la foto ni crea otro registro |
| 10 | Nada sale del teléfono sin tu toque: cero solicitudes de red al preparar |
| 11 | 1.10.0 a 1.14.0 conservan dibujos y constancias al editar |
| 12 | Todas las pruebas actuales siguen pasando |

**En tu Android, antes de publicar:** tiempo y memoria al etiquetar en resolución original, dibujar con el dedo y con sol,
y compartir foto, PDF y texto por WhatsApp. En una computadora no se puede confirmar.

## 7. Riesgos

| Riesgo | Medida |
|---|---|
| Un teléfono modesto sin memoria para resolución original | Liviana como opción inicial, y aviso |
| Compartir datos internos por error | Plantilla «Productor» como inicial y vista previa obligatoria |
| Enviar la recomendación equivocada | Se muestra cuál es y se elige si hay varias |
| La pantalla de evidencia cambia respecto de la que ya usás | Mismas funciones; las menos usadas, en «Más» |
| Costo | Sin servicios nuevos. Los dibujos y constancias son texto pequeño. Las fotos siguen pesando lo mismo hasta F4 |

## 8. Decisiones que necesito

| # | Pregunta | Mi recomendación |
|---|---|---|
| **F3-D1** | ¿La copia optimizada (≤ 2 MB) pasa a F4? | **Sí.** Va con la elección de destino y con M1. Si el espacio en la nube apura, se puede adelantar |
| **F3-D2** | ¿Qué lleva la etiqueta «Productor» al inicio? | La tabla de la sección 2: **con** recomendación, **sin** diagnóstico, coordenadas ni responsable |
| **F3-D3** | ¿Registrar la constancia de comunicación? | **Sí**, siempre preguntando y nunca automática |
| **F3-D4** | ¿La ficha lleva tu nombre y cargo como firma? | **Sí, opcional**, tomado de Configuración. Sin teléfono, salvo que lo agregues |

## 9. Orden de trabajo

| Entrega | Contenido | Depende de |
|---|---|---|
| **F3.1** | Etiqueta por datos, dibujo, resolución original | F3-D2 |
| **F3.2** | Evidencia rápida en una pantalla, «Por ordenar» | F3.1 |
| **F3.3** | Ficha de atención, mensaje, compartir y constancia | F3.1, F3-D3 y F3-D4 |

Cada una en su PR, con pruebas, vista previa aislada y sin publicación automática. **Conviene empezar cuando termines la
prueba de la 1.14.0**, para corregir primero lo que aparezca.
