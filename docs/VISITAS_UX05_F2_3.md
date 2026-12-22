# Visitas UX05 · F2.3: eliminar y recuperar

**Candidata:** Visitas 1.13.0 · App Maestra 1.7.7. **Sin merge y sin publicar.**
**Base:** `3a36ec9` (PR #86, Visitas 1.12.0). Rama: `claude/visitas-ux05-f2-3-eliminar`.

## 1. Qué podés hacer ahora

| Necesidad | Cómo se hace |
|---|---|
| Eliminar una visita, hallazgo, recomendación, solicitud, compromiso, atención o foto | «Eliminar» en su ficha |
| Eliminar varios de una vez, por ejemplo duplicados | «Seleccionar» en Gestión, Evidencias o Visitas |
| Encontrar repetidos | «Ver parecidos», con la selección activa |
| Recuperar | «Deshacer» en el aviso, la papelera o la ficha del registro eliminado |
| Volver atrás la anulación de una reserva o entrega | «Deshacer la anulación», en la solicitud |

La papelera está en «Datos y respaldos» y en el menú «Más».

## 2. Cómo funciona

1. Antes de confirmar se ve qué se elimina, quién lo registró, la hora, el comienzo del texto y qué tiene asociado.
2. **Lo asociado se conserva.** Aparece sin marcar; se elimina solo lo que marques.
3. El motivo es opcional. Quedan guardados quién, cuándo y por qué.
4. Todo se guarda en una sola operación. Si algo falla o un registro cambió mientras revisabas, no se elimina nada.
5. Al recuperar, el registro vuelve como estaba. Si también eliminaste su visita u otros en la misma operación, la app los ofrece.

| Caso | Qué hace |
|---|---|
| Hallazgo cuya visita está en la papelera | Sigue en Gestión, informes y Excel, como hallazgo de campo. Su ficha avisa y lleva a la visita |
| Solicitud con una reserva vigente | Pide anular la reserva primero |
| Se elimina en otra ventana mientras lo editás | Pregunta: recuperarlo con tus cambios o dejarlo en la papelera. Lo escrito no se pierde |
| Un equipo lo elimina y otro lo edita sin conexión | Pregunta: recuperar con los cambios, mantener eliminado o ver las dos versiones |
| Mientras estaba en la papelera, su hallazgo pasó a otro productor | Se recupera sin ese vínculo, y queda en el historial |

**«Ver parecidos» solo señala.** Compara tipo, finca, suerte y texto con hasta 15 minutos entre uno y otro, o la misma imagen
exacta. No elige, no une y no elimina.

## 3. La papelera no libera espacio

Eliminar solo oculta la ficha. La fotografía original sigue en el teléfono y su copia sigue en la nube, con la misma
huella. Nada vence ni se borra solo. Liberar espacio en la nube sería otra función (F7), que requiere tu autorización.

Una foto eliminada **antes** de subirse igual termina de subir su archivo: así se puede recuperar desde otro equipo.

## 4. Quién puede eliminar (F2-D3)

- El autor y el administrador. Para recuperar, también quien lo eliminó.
- La app compara el **nombre** con el que se registró. Si usás un nombre distinto en otro teléfono, ahí no te reconocerá como autor.
- Las fotos anteriores a esta versión no guardaban autor: se usa el de su hallazgo, seguimiento o visita. Si tampoco
  consta, se permite y se avisa. Las nuevas sí lo guardan.
- **El control está en la app, no en el servidor.** El servidor no distingue eliminar de editar. Con más técnicos convendría
  una migración, con autorización aparte.

## 5. Cambio respecto del plan

El plan dejaba las fotos para una entrega posterior (F2.4), porque **un equipo en 1.10.0 sigue mostrando las fotos
eliminadas**. Como pediste priorizar todos los registros, se incluyeron aquí. El efecto en 1.10.0 es solo visual: no las
revive ni las pierde, aunque las edite. Se resuelve al actualizar ese equipo.

## 6. Verificación

| Prueba | Resultado |
|---|---|
| Release Gate local (mismos pasos que GitHub), contra `main` | Aprobado |
| Pruebas unitarias y de la App Maestra | 361 de 361, ninguna omitida |
| Servidor aislado: Worker, permisos y PostgreSQL locales | 198 de 198, ninguna omitida |
| 20 suites de navegador | 495 de 495. `qa-visitas-ux05-f2` pasó de 41 a 67 |
| Convivencia, actualización y reversión con 1.10.0 (publicada) | 17 de 17 |
| Convivencia, actualización y reversión con 1.11.0 y 1.12.0 | 15 de 15 en cada una. Las 2 restantes solo aplican a 1.10.0 |
| Actualización de la app instalada | 6 de 6 |

Las otras 19 suites de navegador se ejecutaron antes de los dos últimos ajustes: quitar el vínculo que quedó en otro
productor al recuperar, y mostrar la fecha completa al seleccionar. Después se repitieron, con el código final, la suite de
F2, las unitarias, el servidor, la convivencia y el Release Gate local.

El Release Gate de GitHub solo se activa en PR hacia `main`; por eso aquí se informa el local.

**Lo que estas pruebas no demuestran.** Todo se ejecutó en Chromium con pantalla de teléfono emulada y datos sintéticos.
No se probó en un teléfono real ni se midió el consumo de producción.

Capturas: `docs/evidencias-visitas-ux05-f2-3/`.

## 7. Compatibilidad, costo y reversión

- La base local sigue en v5. Sin cambios en Supabase, Worker, R2 ni otros módulos. Sin costos nuevos.
- Eliminar ocupa lo mismo que una edición. Un registro cerca del límite de tamaño también se puede eliminar.
- Para revertir se publica el código anterior con un número de App mayor. Lo eliminado sigue eliminado, salvo las fotos en 1.10.0.

## 8. Prueba en Android

Con datos de prueba, unos 10 minutos.

| # | Qué hacer | Debe pasar |
|---|---|---|
| P1 | Crear una visita con un hallazgo, una foto y una recomendación. Eliminar la visita | Los otros tres siguen en Gestión y Evidencias |
| P2 | Abrir la papelera y recuperar la visita | Vuelve con todo vinculado |
| P3 | Registrar tres veces el mismo hallazgo. En Gestión: «Seleccionar», «Ver parecidos», marcar dos y eliminar | Queda uno; los otros dos están en la papelera |
| P4 | Eliminar una foto, recuperarla y descargar el original | La misma imagen, con la misma resolución |
| P5 | En modo avión, repetir P1 y P2 | Funciona igual |
| P6 | Eliminar una solicitud con reserva | Pide anular la reserva primero |

**P1, P2, P3 y P4 son imprescindibles.**
