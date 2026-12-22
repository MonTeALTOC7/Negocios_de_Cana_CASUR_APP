# Dictamen de publicación · Visitas 1.11.0 · App Maestra 1.7.5

**PR #85** · base `main` `8e0612a` · fecha: 22-Dic-2026 · **sin merge y sin publicar**

## Dictamen

**Apta para publicar, con una condición: que apruebes la validación en tu Android.**

Los controles automáticos están completos y en verde. Lo que Chromium no puede demostrar es el GPS en movimiento, la
cámara real, el botón Atrás del teléfono y el cierre de la app por Android. Para eso está la vista previa, con la guía
`docs/VISITAS_UX05_VALIDACION_ANDROID.md`.

Publicar requiere tu autorización expresa. Este documento no la reemplaza.

## Lo que se corrigió desde `286fc18`

1. **Un borrador que no se pudo guardar ya no se informa como guardado.** La actualización se cancela, se pregunta antes de salir y hay un aviso fijo hasta que se resuelva.
2. **Los borradores respetan la identidad**, también con ventanas viejas, congeladas o con la sesión cerrada en otra ventana.
3. **Atrás mientras una pantalla carga** ya no devuelve a esa pantalla. Apareció durante esta verificación.
4. **La vista previa se identifica** y rechaza una sesión de producción.

Detalle: `docs/VISITAS_UX05_F0_F1.md` § 2.

## Verificación

| Control | Resultado |
|---|---|
| Unitarias e integración (`tests/`) | 335 de 335, 0 omitidas |
| Backend de Visitas | 198 de 198 |
| Recorridos en Chromium (21 suites) | 448 de 448, incluidas 19 nuevas de esta revisión |
| Pruebas nuevas contra `286fc18` | 15 fallan allí; todas pasan ahora |
| Compatibilidad con 1.10.0 | Las dos versiones a la vez contra el servidor real en local: datos idénticos, sin descargas repetidas |
| Fotografías originales | Misma huella SHA-256 tras sincronizar, editar, actualizar y revertir |
| Actualización 1.10.0 → 1.11.0 | Registros idénticos, IndexedDB sigue en v5, borrador recuperado, uso sin conexión |
| Actualización con el teléfono sin espacio | Se cancela; al liberar espacio se instala y el texto vuelve |
| Reversión | Registros idénticos y original intacto |
| Release Gate | OK en local; en GitHub, ver la PR #85 |
| Archivos de otros módulos | Ninguno modificado, salvo la versión publicada de la App |

## Riesgos que quedan

| Riesgo | Importancia | Qué hacer |
|---|---|---|
| Sin prueba en teléfono real | **Alta** | Es la condición de este dictamen |
| Si otro equipo cambia un hallazgo mientras lo escribís, se pierde lo escrito | Media | **Ya ocurre en 1.10.0**; esta versión no lo empeora ni lo corrige. Primera corrección de F2.1. Hasta entonces, no editar el mismo hallazgo en dos equipos a la vez |
| Sin espacio, lo escrito vive solo mientras la app esté abierta | Media | El aviso lo dice. Guardar el registro o liberar espacio |
| Cuota de la nube agotada: la ficha de esa foto espera su archivo | Baja | F4 |
| 1.10.0 no entiende los formatos futuros de fotos | Ninguna hoy | 1.11.0 no los escribe |
| Costo | Baja | Sin servicios ni solicitudes periódicas nuevas. **El consumo real de producción no se midió**, y no se garantiza US$0 |

## Pasos para publicar, cuando lo autorices

1. Aprobar la guía de Android. Son imprescindibles G2, C2, B1, S1, S2 y D1.
2. En cada equipo con 1.10.0: sincronizar y comprobar que no queden pendientes.
3. Hacer el merge de la PR #85 sin commits posteriores al validado.
4. Comprobar GitHub Pages: App 1.7.5 y Visitas 1.11.0.
5. Actualizar **primero un equipo**: confirmar cantidad de registros, una foto original y una sincronización. Después, los demás.
6. Comprobar la versión a la vista en cada equipo. Hace falta para F2.4 y F3.

**Si algo falla:** publicar hacia adelante el código de 1.10.0 con App 1.7.6. Se ensayó. Antes conviene terminar los
borradores, porque 1.10.0 no los muestra.

## Después

F2 está definida en `docs/VISITAS_UX05_F2_PLAN.md`. Empieza por corregir registros en la suerte equivocada y necesita tres
decisiones tuyas.
