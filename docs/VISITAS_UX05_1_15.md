# Visitas 1.15.0 · Acciones en cada pantalla y visitas sin hallazgos

App Maestra 1.8.0. Parte de Visitas 1.14.1 (`a1e89c8`). No cambia IndexedDB (v5), Supabase, el Worker ni R2.

## El problema de las recomendaciones

Se reprodujo sobre la versión publicada con datos sintéticos: en 18 pantallas revisadas, **ninguna** permitía editar ni
eliminar un registro desde donde se veía. Las funciones existían, pero solo dentro de la ficha de cada registro.

| Causa | Corrección |
|---|---|
| En el formulario del hallazgo la recomendación era texto, sin enlace ni botones | Tarjeta con **Editar** y **Eliminar**; al guardar se vuelve al formulario |
| Las filas de todas las listas solo abrían la ficha | Botón **⋯** en cada fila: editar, abrir, vincular, corregir ubicación, copiar y eliminar |
| En la ficha, los botones estaban debajo de fechas, notas y avisos | Pasan al inicio |
| El visor de fotos no permitía comentar, vincular ni eliminar | Botón **⋯** en el visor |
| Registrar no ofrecía Recomendación ni Compromiso | Se agregan. Inicio suma Recomendación y Solicitud |
| El permiso para eliminar compara nombres: al cambiar el nombre del técnico, lo anterior quedaba «de otra persona» | El teléfono recuerda los nombres anteriores |

Pantallas revisadas: formulario y ficha del hallazgo, visita (recomendaciones, solicitudes y hallazgos), Gestión
(recomendaciones, todos y hallazgos), ficha de la suerte, expediente (seguimiento, solicitudes y cronología), atención,
Visitas formales, Inicio y agenda.

## Visita

- La observación general y su condición están a la vista. Con la visita en curso se guardan solas; en una visita cerrada se
  guardan con el botón, con motivo opcional, y quedan trazadas.
- **Otra observación** agrega una por suerte, con su propia condición. Se edita, se elimina y se puede deshacer.
- **Nueva recomendación** se escribe en la misma pantalla. No pide un hallazgo.
- Al crear la visita con la suerte ya elegida no se repite la lista de suertes. Si ya hay una visita de hoy en curso en esa
  finca, la app ofrece continuarla.
- El informe de visita muestra la condición y las observaciones por suerte.

**Datos nuevos** en el registro de la visita: `condition` y `observationList` (`id`, `text`, `condition`, `lotKey`, `at`,
`by`). Son opcionales. No se modifica ninguna visita existente. Un equipo que siga en 1.14.1 no los muestra, pero los
conserva al editar.

## Navegación

- **Volver** aparece en las pantallas interiores y hace lo mismo que Atrás del teléfono.
- Lo que se registra dentro de una visita, un hallazgo o una atención regresa a esa pantalla.
- Después de guardar, Atrás no abre otra vez el formulario: se evitan duplicados.
- En un teléfono lento, tocar Volver y otra sección enseguida podía devolver a la pantalla anterior (ya pasaba en 1.14.1).
  Ahora manda el último toque.
- Al abrir un formulario se retira el aviso anterior, que podía tapar el botón Guardar.
- En un registro suelto se puede cambiar la finca o la suerte sin perder lo escrito.


