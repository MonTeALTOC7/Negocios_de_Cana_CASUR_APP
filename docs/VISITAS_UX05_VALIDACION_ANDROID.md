# Validación en Android · Visitas 1.11.0 (candidata, PR #85)

Prueba en un teléfono real, con datos de prueba, antes de publicar. Tiempo estimado: 35 minutos; los puntos de GPS
necesitan estar en el campo.

## Antes de empezar

- **Dirección:** el enlace «Aplicación (PC y Android)» que queda en la PR #85, terminado en `modules/visitas/`.
- **Tiene que verse** una franja naranja: «VISTA PREVIA · datos de prueba, no es producción». Si no aparece, no es la vista previa: no sigas.
- **No inicies sesión.** Nada de esta guía lo necesita. La vista previa rechaza una sesión de producción, pero es mejor no escribir tu clave.
- **Es independiente de tu app instalada.** Tiene otra dirección, y Android guarda sus datos aparte. Lo que registres queda solo en ese navegador.
- La página es pública para quien tenga el enlace. Los registros que hagas **no** se publican: quedan en tu teléfono. Aun así, usá textos de prueba.
- Abrila con Chrome y dejala con conexión unos 2 minutos antes de probar sin red.

## Lista de comprobación

### GPS

| # | Qué hacer | Debe pasar | ✔ |
|---|---|---|---|
| G1 | En Inicio, «Activar GPS» y aceptar el permiso, a cielo abierto dentro de una suerte | «Estás en» muestra la finca, la suerte y la precisión en metros | |
| G2 | «Elegir finca» → otra finca. Después Registrar → Hallazgo → una categoría | Pregunta: «Elegiste…» / «Estás en…». Nada se guarda hasta que elijas | |
| G3 | Abrir una Atención, escribir algo y caminar a otra suerte | El formulario **no** cambia de finca ni de suerte | |
| G4 | Cerrar la app, moverte a otra suerte y volver a abrirla | No usa la suerte anterior; espera una lectura nueva | |
| G5 | Bajo techo o en un lindero | No asigna una suerte dudosa: ofrece cercanas o pregunta | |

### Cámara

| # | Qué hacer | Debe pasar | ✔ |
|---|---|---|---|
| C1 | Inicio → Evidencia rápida → tomar una foto | Aparece en segundos, con su finca y suerte | |
| C2 | Abrir la foto en «Original» y descargarla. Compararla con la de la cámara | Misma resolución y nitidez | |
| C3 | Desde un hallazgo, abrir la cámara, tardar un minuto y tomar la foto | Al volver, el hallazgo sigue ahí y la foto queda vinculada | |
| C4 | Cancelar la cámara sin tomar foto | No se crea ningún registro | |

### Borradores

| # | Qué hacer | Debe pasar | ✔ |
|---|---|---|---|
| B1 | Atención nueva, escribir dos líneas y **cerrar la app desde recientes**. Volver a abrir | El texto está completo, en el formulario o en «Borradores sin guardar» de Inicio | |
| B2 | Escribir y recibir una llamada, o abrir otras apps 5 minutos | Al volver, el texto sigue ahí | |
| B3 | Escribir y tocar «Cancelar» | Pregunta si conservar o descartar | |
| B4 | Continuar un borrador y guardarlo | Un solo registro, y el borrador desaparece | |

### Navegación

| # | Qué hacer | Debe pasar | ✔ |
|---|---|---|---|
| N1 | Abrir una hoja («Más», elegir finca) y usar el **Atrás del teléfono** (botón y gesto) | Se cierra la hoja; la pantalla no cambia | |
| N2 | Abrir una foto en grande → Atrás | Se cierra el visor | |
| N3 | Productores: buscar, bajar, abrir uno → Atrás | Misma búsqueda y misma posición | |
| N4 | Mapa: elegir una suerte, acercar, abrir la ficha → Atrás | Misma suerte y mismo encuadre | |

### Sin conexión

| # | Qué hacer | Debe pasar | ✔ |
|---|---|---|---|
| S1 | Modo avión, cerrar la app y volver a abrirla | Abre completa, con mapa, productores y registros | |
| S2 | En modo avión: un hallazgo con foto, una atención y una visita | Los tres se guardan | |
| S3 | Quitar el modo avión | Los tres siguen, sin repetirse | |

### Registros duplicados

| # | Qué hacer | Debe pasar | ✔ |
|---|---|---|---|
| D1 | «Crear visita» con varios toques rápidos | Una sola visita | |
| D2 | Guardar una atención con doble toque | Una sola atención | |
| D3 | Guardar y cerrar la app de inmediato. Volver a abrir | Un registro, o el borrador; nunca dos | |

## Qué informar

Por cada punto que falle: el número, qué se vio y una captura. Agregá el modelo del teléfono, la versión de Android y la
de Chrome. **G2, C2, B1, S1, S2 y D1 son imprescindibles:** si uno falla, no se publica.

## Lo que esta prueba no cubre

- **Sincronización** entre teléfono y PC. Está probada con el servidor real ejecutado en local, no desde la vista previa.
- **Actualización de tu app instalada** de 1.10.0 a 1.11.0. Está probada en Chromium. En tu teléfono solo puede comprobarse al publicar.
- **Teléfono sin espacio.** Está probado en Chromium llenando de verdad el almacenamiento. No hace falta que llenes el tuyo.

## Al terminar

Los datos de prueba se quitan en Chrome: abrir la vista previa → icono a la izquierda de la dirección → «Cookies y datos
de sitios» → eliminar. **Comprobá que la dirección termine en `pages.dev`** antes de borrar: hacerlo en la aplicación
real borraría registros que todavía no se hayan sincronizado.
