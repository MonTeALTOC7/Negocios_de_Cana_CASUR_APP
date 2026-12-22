# Visitas UX05 · F2: corregir, eliminar, recuperar y vincular

**Estado:** plan definitivo para aprobación. **Nada de F2 está programado.** Parte de Visitas 1.11.0 (PR #85).
Se revisó el código de 1.11.0, el de 1.10.0 y el esquema publicado en el repositorio. No se consultó producción.

## 1. Resumen

F2 se divide en cuatro entregas. Cada una es una PR que se puede probar y publicar sola.

| Entrega | Resuelve | Versión propuesta | ¿Depende de que todos los equipos tengan 1.11.0? |
|---|---|---|---|
| **F2.1 Editar y corregir** | Registros en la suerte equivocada; textos que no se pueden corregir | 1.12.0 | No |
| **F2.2 Vincular** | Relaciones que solo se ven desde un lado | 1.13.0 | No |
| **F2.3 Eliminar y recuperar** visitas, hallazgos y seguimientos | Eliminar solo existe para hallazgos; no hay papelera | 1.14.0 | No |
| **F2.4 Eliminar y recuperar fotos** | Fotos equivocadas o repetidas | 1.15.0 | **Sí** |

**Por qué este orden.** Corregir la suerte es la primera prioridad que fijaste y hoy obliga a rehacer el registro. Los
vínculos van antes que la eliminación porque la pantalla de eliminar debe mostrar qué está relacionado.

**Sin costo adicional.** No hace falta migrar la base local (sigue en v5) ni Supabase, y no cambian el Worker ni R2.
La excepción posible son los permisos por usuario (decisión F2-D3).

## 2. Qué existe hoy

| Registro | Editar | Cambiar de suerte o finca | Eliminar | Recuperar | Vincular |
|---|---|---|---|---|---|
| Visita | Observación, fecha y técnico | Solo agregar suertes; no quitar ni cambiar de finca | **No** | **No** | Sus elementos, uno por uno y desde cada elemento |
| Hallazgo | Sí, con historial | Solo los que no pertenecen a una visita | Sí | Solo «Deshacer», unos segundos | A una visita |
| Recomendación, solicitud, compromiso, atención | **Solo el estado y una nota** | **No** | **No** | **No** | A visita, hallazgo o atención |
| Reserva | No; se anula con motivo | — | Anular | No | — |
| Entrega | **No** | — | **No** | — | — |
| Foto | Descripción y categoría | Solo las que no están vinculadas | **No** | **No** | A visita, hallazgo o seguimiento |

`model.js` ya sabe guardar la corrección de un seguimiento con su historial (`saveFollowup`), pero ninguna pantalla lo usa.

## 3. Reglas comunes

1. **El identificador nunca cambia.** Corregir no crea un registro nuevo ni copia la foto.
2. **Todo cambio deja rastro:** quién, cuándo, qué, valor anterior y motivo. No se editan la autoría, la fecha de creación ni el historial.
3. **Eliminar es ocultar.** El registro y su archivo se conservan. No hay vaciado automático ni borrado en R2.
4. **Al eliminar un registro no se tocan los relacionados.** Recuperarlo devuelve los vínculos tal como estaban.
5. **Un formulario, un registro**, con borrador y con las garantías de identidad de 1.11.0.
6. **Nada se corrige solo.** Los registros históricos no se modifican: la app ofrece la corrección y vos decidís.

## 4. F2.1 · Editar y corregir

### Alcance

- **Editor para los cuatro seguimientos:** texto, conceptos y cantidades, responsable, prioridad, fechas, medio, acuerdos y notas.
- **Editor de visita:** agregar y **quitar** suertes, además de lo que ya permite.
- **Corregir ubicación** en hallazgos, seguimientos y fotos, con vista previa del cambio.
- **Entregas:** corregir o anular con motivo, sin que lo entregado supere lo reservado.
- **Textos largos:** «Ver completo» y «Copiar» en todas las tarjetas y fichas.
- **Historial** en lenguaje claro: antes, después, quién y por qué.
- **Edición simultánea** (defecto existente, § 8): si otro equipo cambió el registro mientras escribías, se muestran las dos versiones. Hoy se recarga la del servidor y lo que escribías desaparece.

### Corregir la ubicación, caso por caso

| Caso | Qué hace la app |
|---|---|
| Otra suerte de la misma finca | Cambia la suerte y toma la instantánea del Maestro correspondiente. Ofrece aplicar lo mismo a sus fotos y seguimientos, marcados uno por uno |
| Otra finca, registro sin vínculos | Lo mismo, con confirmación |
| Otra finca, registro vinculado | No se puede dejar vinculado a registros de otro productor. Muestra los vínculos y permite moverlos juntos o desvincular |
| La visita completa está en la finca equivocada | Mueve la visita y lo que marques, en **una sola operación local**: todo o nada |
| Quitar de una visita una suerte que tiene hallazgos | No la quita sin preguntar qué hacer con ellos |

**La lectura del GPS original no se modifica nunca.** Es la evidencia de dónde estaba el teléfono y queda junto a la corrección.

### Se acepta si

- El registro conserva su identificador y aumenta una revisión. No cambia la cantidad de registros ni de fotos.
- La huella (SHA-256) de cada foto es idéntica antes y después.
- Interrumpir la app a mitad de un cambio de finca deja todo como estaba.
- 1.10.0 muestra el registro corregido en su nueva suerte.
- Con dos equipos editando a la vez, ningún texto se pierde.

## 5. F2.2 · Vincular desde los dos extremos

### Alcance

- **«Agregar existente»** en visita, hallazgo, atención y solicitud: buscar y marcar varios a la vez. Hoy solo se puede desde el elemento hacia arriba.
- **Bloque «Relacionados»** igual en todas las fichas, con ver, agregar, cambiar y quitar.
- **Buscador completo.** Hoy la lista se corta en 40 sin avisar: un registro antiguo no aparece y no hay forma de encontrarlo.
- **Suertes distintas:** hoy se vincula sin aviso. Se preguntará si se vincula igual o se corrige la suerte.
- **Productores distintos:** sigue sin permitirse.
- **Una foto puede estar en una visita, un hallazgo y un seguimiento a la vez** sin copiarse. Se mostrará en qué lugares está.

### Se acepta si

- Vincular y desvincular 20 registros no cambia la cantidad de registros ni de fotos.
- Cada paso queda en `linkHistory`.
- La relación se ve igual desde los dos extremos y en el otro equipo tras sincronizar.
- Vincular dos veces lo mismo no hace nada la segunda vez.

## 6. F2.3 y F2.4 · Eliminar y recuperar

### Alcance

- **Eliminar** con motivo opcional. Antes de confirmar muestra las relaciones: «Esta visita tiene 3 hallazgos y 8 fotos. Se conservan».
- **Papelera** en Datos y respaldos: por tipo, finca y fecha, con quién lo eliminó y cuándo. «Recuperar» desde ahí o con «Deshacer».
- **Los relacionados** muestran «visita eliminada» y ofrecen recuperarla.
- **Solicitudes con reservas vigentes:** exigen anular la reserva primero, para que los saldos no cambien sin explicación.
- **Conflicto:** si un equipo sin conexión edita lo que otro eliminó, se pregunta: recuperar con los cambios, mantener eliminado o ver ambos. Nada reaparece solo.

### Compatibilidad con equipos en 1.10.0

| Registro eliminado por la versión nueva | Qué ve 1.10.0 | Consecuencia |
|---|---|---|
| Hallazgo | Respeta `deletedAt` (probado) | Se puede entregar |
| Visita | Respeta `deletedAt` en sus consultas (leído en el código) | Se puede entregar, con prueba propia en F2.3 |
| Recomendación, solicitud, compromiso, atención | Ignora `deletedAt` en listas; respeta `removedFromVisit` | Se escriben **los dos campos** (probado) |
| Foto | **La sigue mostrando** en Evidencias y fichas | F2.4 espera a que todos los equipos tengan 1.11.0 o superior |

**Control para F2.4:** la consulta de solo lectura `08_clientes.sql` más la confirmación visual en cada equipo. Un equipo
que solo consulta no aparece en esa lista.

### Se acepta si

- Eliminar y recuperar una visita con hallazgos y fotos deja idénticos los relacionados, revisión incluida.
- Lo eliminado sale de listas, indicadores, PDF, Excel y GeoJSON, y vuelve al recuperarlo.
- El ZIP de respaldo incluye lo eliminado, y restaurarlo no lo revive.
- Los archivos de fotos siguen en el teléfono y en R2 con la misma huella.

## 7. Permisos

Hoy la base permite modificar un registro al administrador, a su autor y a quien tenga asignada la finca. Eliminar es una
modificación, así que hereda la misma regla. **La base no distingue «editar» de «eliminar».**

Con un único usuario operativo alcanza. F2 aplicará en la app la regla de la decisión F2-D3. Si entran más técnicos y se
necesita que el servidor también la imponga, hace falta una migración, con autorización propia.

## 8. Defectos existentes que F2 corrige

Aparecieron al preparar este plan. También están en 1.10.0. El primero se reprodujo en Chromium; los demás se
confirmaron leyendo el código.

| Defecto | Efecto | Entrega |
|---|---|---|
| Conflicto mientras se escribe un hallazgo | Se recarga la otra versión y se pierde lo que se estaba escribiendo | F2.1 |
| Cambiar la finca de un hallazgo no guarda la anterior en `revisions` | El historial dice a dónde fue, no de dónde vino | F2.1 |
| La lista para vincular se corta en 40 | Los registros antiguos no se pueden vincular | F2.2 |
| Vincular suertes distintas no avisa | Relaciones incorrectas sin que se note | F2.2 |

## 9. Pruebas

- **Unitarias:** cada regla de edición, traslado, vínculo y eliminación, con sus casos rechazados.
- **Recorrido nuevo `qa-visitas-ux05-f2`:** los criterios de cada entrega, con doble toque, interrupción y teléfono sin espacio.
- **Convivencia:** `qa-visitas-compat` ampliada, con 1.10.0, 1.11.0 y la nueva sincronizando a la vez contra el servidor real en local.
- **Regresión completa** y Release Gate en cada entrega.
- **Android:** guía corta por entrega, con datos de prueba.

## 10. Riesgos

| Riesgo | Cómo se controla |
|---|---|
| Mover una visita con muchos elementos se sincroniza por partes | Localmente es una sola operación. En el otro equipo puede verse incompleta unos segundos; la prueba lo mide |
| Un registro crece con su historial y supera el límite del servidor (64 KB) | Se avisa antes de guardar; el historial de textos largos guarda solo lo que cambió |
| Corregir la finca cambia informes ya entregados | El informe nuevo indica que el registro fue corregido; el anterior no se modifica |
| Durante un tiempo las fotos no se pueden eliminar y lo demás sí | La pantalla lo dice y ofrece desvincular |

## 11. Reversión

Igual que en 1.11.0: publicar hacia adelante el código anterior con un número de App mayor. Una versión anterior muestra
los registros corregidos y respeta las eliminaciones según la tabla de § 6. No hay datos que deshacer.

## 12. Decisiones que necesito

| | Pregunta | Recomendación |
|---|---|---|
| **F2-D1** | ¿El motivo es obligatorio al corregir finca o suerte? | **Obligatorio al cambiar de finca, opcional al cambiar de suerte.** El cambio de finca altera informes de dos productores; pedirlo siempre haría más lento el uso en campo |
| **F2-D2** | Al corregir la suerte de un hallazgo, ¿sus fotos y seguimientos vienen marcados? | **Marcados, con la lista a la vista.** Casi siempre van juntos. El riesgo es confirmar sin leer; por eso se muestra cuántos y cuáles |
| **F2-D3** | ¿Quién puede eliminar? | **El autor y el administrador**, controlado en la app. Es suficiente con un usuario; con más técnicos habría que llevarlo al servidor |
