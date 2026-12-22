# Visitas UX05 · F2.1: corregir registros existentes

**Candidata:** Visitas 1.12.0 · App Maestra 1.7.6. **Sin merge y sin publicar.**
**Base:** `aff6254` (PR #85, Visitas 1.11.0). Rama: `claude/visitas-ux05-f2-1-editar`.
Aplica las decisiones F2-D1, F2-D2 y F2-D3 aceptadas el 22-Dic-2026. El plan completo de F2 está en `docs/VISITAS_UX05_F2_PLAN.md`.

## 1. Qué podés hacer ahora

| Necesidad | Cómo se hace |
|---|---|
| Un registro quedó en la suerte o la finca equivocada | «Corregir ubicación» en la ficha del hallazgo, seguimiento, foto o visita |
| Quitar una suerte de una visita, o cambiar su finca | «Suertes o finca» en la ficha de la visita |
| Corregir una recomendación, solicitud, compromiso o atención | «Editar» en su ficha |
| Corregir la categoría de un hallazgo | «Ampliar o editar» → Detalles técnicos |
| Corregir o anular una entrega; corregir una reserva | En la tarjeta de la reserva, con motivo |
| Leer, copiar o escribir un texto largo | «Ver completo» y «Copiar» en las fichas; iconos de copiar y ampliar en cada cuadro de texto |
| Saber qué cambió y por qué | «Historial de cambios» en cada ficha |

## 2. Cómo funciona «Corregir ubicación»

1. Muestra dónde está registrado y pide la finca y la suerte correctas.
2. Lista los registros asociados, **todos marcados** (F2-D2). Al desmarcar un seguimiento se desmarcan también sus fotos.
3. Resume el cambio antes de guardar: de dónde a dónde, cuántos registros y qué vínculos se quitan.
4. El motivo es **obligatorio si cambia la finca** y opcional si cambia la suerte (F2-D1). El cambio de finca pide además confirmación.
5. Guarda todo en una sola operación local. Si algo falla, no cambia nada.

| Caso | Qué hace |
|---|---|
| El registro pasa a una suerte que su visita no incluye | Ofrece agregar esa suerte a la visita |
| Se quita de la visita una suerte con registros | Pregunta por ellos: pasarlos a otra suerte o sacarlos de la visita |
| Un registro asociado se queda en la finca anterior | Se desvincula, porque no puede haber vínculos entre productores distintos |
| Otro equipo cambió algo mientras revisabas | No escribe nada y pide revisar de nuevo |

**No cambian nunca:** el identificador, el autor, la fecha de registro, la lectura original del GPS y los archivos de las fotos.
La ficha muestra esa lectura original cuando la ubicación fue corregida, y los informes de visita y de hallazgo indican
dónde estaba el registro antes y el motivo.

## 3. Dos personas, el mismo registro

Hasta 1.11.0, si otro equipo cambiaba un hallazgo mientras lo escribías, se perdía tu texto. Ahora:

- Los cambios en campos distintos **se unen solos**.
- Si los dos cambiaron el mismo campo, se muestran ambas versiones: la tuya, la otra o las dos.
- La versión que no queda **se conserva en el historial**, también al usar los botones rápidos de Datos y respaldos.
- Si salís de la pantalla o se actualiza la app sin elegir, queda lo que escribiste y la otra versión pasa al historial.

## 4. Vista previa sin acceso al servidor

En una dirección `pages.dev`, la app rechaza el inicio de sesión **antes de enviar nada** y no muestra el formulario de
contraseña. La herramienta que publica la vista previa agrega una segunda barrera: una política del navegador que impide
conectarse a cualquier otro servidor.

La candidata 1.11.0 (`aff6254`) solo tiene la segunda barrera. Allí el formulario todavía se ve, pero el navegador
bloquea el envío.

## 5. Tus instrucciones y dónde quedan

| Instrucción | Estado |
|---|---|
| 1. Todo registro editable, eliminable, recuperable y vinculable | Editar: **hecho**. Vincular: F2.2. Eliminar y recuperar: F2.3 y F2.4 |
| 2. Selección múltiple para duplicados | F2.3, incorporada al plan |
| 3. Textos largos ampliables, editables y copiables | **Hecho** |
| 4. Eliminar una visita no elimina lo asociado | F2.3, fijado en el plan. Hoy las visitas no se pueden eliminar |
| 5. Conservar GPS original, trazabilidad y archivos | **Hecho y probado** en F2.1 |
| 6. Sin conversión ni pérdida de calidad | **Hecho y probado**: mismos bytes y misma huella SHA-256 |
| 7. Papelera distinta de la liberación de espacio | Definido en el plan, § 6. La papelera **no** libera espacio |
| 8. Vista previa sin credenciales de producción | **Hecho** (§ 4) |

## 6. Verificación

| Prueba | Resultado |
|---|---|
| Release Gate local (mismos pasos que GitHub), contra `main` | Aprobado |
| Pruebas unitarias y de la App Maestra | 350 de 350, ninguna omitida |
| Servidor aislado: Worker, permisos y PostgreSQL locales | 198 de 198, ninguna omitida |
| 20 suites de navegador | 469 de 469. La nueva, `qa-visitas-ux05-f2`, tiene 41 |
| Convivencia, actualización y reversión con 1.10.0 (publicada) | 15 de 15 |
| Convivencia, actualización y reversión con 1.11.0 (PR #85) | 13 de 13. Las 2 restantes solo aplican a 1.10.0 |
| Actualización de la app instalada | 6 de 6 |
| Paquete de vista previa: uso sin conexión y bloqueo de salidas | Aprobado. 0 peticiones externas al intentar iniciar sesión |

El Release Gate de GitHub solo se activa en PR hacia `main`; por eso aquí se informa el local.

**Fallo intermitente de cierre de sesión: causa demostrada y corregida.** Era un defecto de la prueba, no de la app.

- **Causa.** Iniciar sesión programa sola una sincronización a los 300 ms. La prueba abría una segunda pestaña y después
  preparaba la carrera. Si abrirla tardaba más de 300 ms, la cola ya se había enviado, no quedaba nada que renovar y el
  ciclo terminaba bien.
- **Evidencia.** Al retrasar la segunda pestaña 400 ms, falla siempre. De 54 ejecuciones con traza, las 5 con el resultado
  fallido tenían el envío automático terminado antes; en las 49 correctas no había ocurrido.
- **La app se probó aparte.** Se cerró la sesión en 88 instantes distintos del ciclo, desde la misma pestaña y desde otra. En
  ninguno revivió la sesión, se enviaron datos después ni se vació la cola pendiente.
- **Corrección.** La prueba espera a que la petición esté en vuelo, no un tiempo fijo. Se agregó otra que cierra la sesión en
  cada una de las 5 fases, desde ambas pestañas. Pasaron 36 de 36 bajo carga, y fallan si se quita la protección.

**Pruebas que cambiaron de expectativa**, porque cambió el comportamiento:

| Suite | Antes | Ahora |
|---|---|---|
| `qa-visitas` | Con dos ventanas, avisaba y perdía el texto de la segunda | Muestra ambas versiones; la descartada queda en el historial |
| `qa-visitas-ux05` | La vista previa no conectaba con producción | No sale ninguna petición y no hay formulario de contraseña |
| `qa-visitas-documentos` | El motivo se pedía en un cuadro del navegador | Se pide en una hoja de la app |

Capturas con datos sintéticos: `docs/evidencias-visitas-ux05-f2-1/`.

**Lo que estas pruebas no demuestran.** Todo se ejecutó en Chromium con pantalla de teléfono emulada y datos sintéticos.
No se probó en un teléfono real ni se midió el consumo de producción.

### Defectos encontrados y corregidos durante el desarrollo

| Defecto | Origen |
|---|---|
| Lo que se escribía se perdía si otro equipo cambiaba el hallazgo | Existente en 1.10.0 y 1.11.0 |
| Cada autoguardado agregaba una entrada al historial: escribir un párrafo podía repetirlo decenas de veces y superar el límite del servidor | Existente. Ahora una misma edición es un solo cambio |
| La lista para agregar suertes a una visita salía vacía | Existente |
| Recuperar una copia de emergencia devolvía el hallazgo a su suerte anterior | Existente |
| Un campo nunca llenado se tomaba como cambio y provocaba una comparación falsa | De esta entrega, detectado por su suite |
| Aviso de unión sin que nadie más hubiera editado | De esta entrega, detectado por la regresión |
| Cambiar de pantalla con la comparación abierta dejaba la app detenida en la anterior | De esta entrega, detectado por la regresión |

## 7. Compatibilidad y reversión

- La base local sigue en v5. No hay cambios en Supabase, el Worker, R2 ni en otros módulos.
- 1.10.0 y 1.11.0 muestran los registros corregidos en su nueva suerte y no cuentan las entregas anuladas.
- Para revertir se publica el código anterior con un número de App mayor. Si 1.7.6 ya se hubiera usado para revertir 1.11.0, esta entrega toma el siguiente.

## 8. Límites conocidos

- **Tamaño:** un registro con su historial no puede pasar de unos 55 KB. La app avisa antes de guardar y lo escrito sigue en pantalla.
- **Permisos:** mover un registro a una finca que el usuario no tiene asignada lo rechaza el servidor. Se ve en Datos y respaldos.
- **Sincronización por partes:** mover una visita grande es una sola operación en tu teléfono, pero al otro equipo puede llegar en varios envíos.
- **Registros eliminados** asociados a uno que se corrige no se mueven. Se resuelve en F2.3, junto con la papelera.

## 9. Prueba en Android

Con datos de prueba, unos 15 minutos. Usar la vista previa de **esta** PR, cuando se autorice; no la de la PR #85.

| # | Qué hacer | Debe pasar |
|---|---|---|
| E1 | Crear una visita con un hallazgo, una foto y una recomendación. En el hallazgo, «Corregir ubicación» a otra suerte | Los tres aparecen en la nueva suerte, sin repetirse |
| E2 | Abrir la foto en «Original» y descargarla | La misma imagen, con la misma resolución |
| E3 | Repetir E1 cambiando de finca, sin motivo | No deja guardar hasta escribirlo, y pide confirmación |
| E4 | Editar una solicitud: cambiar una cantidad y agregar un concepto | Cambia la misma solicitud; el historial muestra antes y después |
| E5 | Escribir una observación larga con «Ampliar», cerrar la app desde recientes y volver | El texto está completo |
| E6 | «Copiar» un texto y pegarlo en otra app | Se pega igual |
| E7 | Quitar de la visita una suerte con un hallazgo | Pregunta qué hacer con él |
| E8 | En modo avión, repetir E1 y E4 | Funciona igual |

**E1, E2, E3 y E5 son imprescindibles.**
