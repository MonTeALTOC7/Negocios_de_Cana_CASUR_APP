# Visitas 1.6.6 — Protección de ediciones no guardadas en Datos

Fecha: 14-Dic-2026 · Base: 1.6.5 (`5086183`, rechazada por Work: la pérdida de texto seguía siendo intermitente).

Alcance: solo la app (`modules/visitas/js/app.js`, `views-more.js`). Sin cambios en SQL, Supabase, Worker ni en el
backend de Cloudflare, otros módulos, Maestro Central ni aforo. La sincronización documental remota sigue desactivada.

## Diagnóstico confirmado

Se reprodujo con la pila local real: PWA en Chromium con dos pestañas, Worker en workerd con R2 local, API Supabase
emulada y PostgreSQL 16. El token dura 20 s para forzar la renovación ordinaria de sesión.

Instrumentación en la pestaña A:
- cada mensaje entre pestañas;
- cada evento de sincronización;
- cada reconstrucción de Datos, detectada porque el campo «Nombre del técnico» pasa a ser otro elemento.

De forma temporal y sin publicar, también se registró qué llamada a `route()` reconstruía y la sesión que comparaba
`datosAbsorbs`.

**Causa:** en 1.6.5, `datosAbsorbs` comparaba la sesión vigente con la sesión mostrada en Datos (`datosSession`).
Esa sesión solo se registraba dentro de `route()`. Datos también se pinta con llamadas directas a `viewData()`, por
ejemplo al iniciar sesión, al sincronizar tras resolver un conflicto, al generar un respaldo o al solicitar
persistencia, y en esos casos el valor quedaba viejo. Tras iniciar sesión valía `[null,null,null,null,false,false]`
(«sin sesión»).

El siguiente ciclo de sincronización de la otra pestaña reescribe la configuración `sync`: cursor, cuota o token
renovado. Con el valor viejo, ese cambio se interpretaba como un cambio real de sesión y `route()` reconstruía Datos.
En el registro, la secuencia fue: mensaje `settings/sync` → `NO absorbido … ds=[null,…]` → `route` → `REBUILD`.

Esa reconstrucción volvía a registrar la sesión, por eso las repeticiones siguientes pasaban. Eso explica la
intermitencia («falla en uno de dos intentos») y explica los dos casos del informe de Work:

| Secuencia en 1.6.5 | Resultado |
|---|---|
| Fotografía con conexión desde otra pestaña | falla en la 1.ª repetición tras iniciar sesión; las 9 siguientes pasan |
| Sin conexión + reconexión (secuencia aislada) | pierde el texto al reconectar y sincronizar (1.ª repetición); las siguientes pasan |
| Recomendación y fotografía sin conexión | pasan: sin red no hay ciclo de sincronización que reescriba `sync` |

Revisado y descartado como causa en estas secuencias: los campos de la sesión no cambian en la renovación ordinaria
(registro `sesion` vacío). Los cambios agrupados (`photos` + `syncState` en un mismo mensaje) se absorbían bien. Los
pintados asíncronos de `liveSync` no tocan el formulario.

Además, cualquier reconstrucción legítima de Datos borraba el formulario aunque no hubiera ningún fallo. Por ejemplo:
un cambio no ordinario en otra pestaña, como documentos, respaldos u otros ajustes, o una llamada directa a
`viewData()`. En 1.6.5 eso daba 10 de 10 fallos en la prueba 3b.

## Corrección

1. **Borrador explícito del formulario Configuración** (`views-more.js`).
   - **Qué protege:** nombre del técnico, categorías favoritas y ubicación automática, además del foco y el cursor del
     nombre cuando los tenía.
   - **Dónde vive:** en la memoria de esta pestaña, separado del DOM. Cada pintado de Datos lo repone, sea por una
     actualización ordinaria, una reconstrucción, una llamada directa a `viewData` o una navegación.
   - **Indicador:** mientras exista el borrador, el formulario muestra «Cambios sin guardar».
   - **No se guarda solo:** solo el botón «Guardar» escribe la configuración, y después de guardar el borrador se
     descarta.
   - **Ámbito:** identidad del equipo (`boundIdentity`) y época de la sesión. No se traslada a otra identidad ni a otra
     sesión.
   - **Cuándo se descarta:** con el acceso local bloqueado, con la sesión cerrada y en la retirada de datos. El cambio
     de identidad deja la pestaña desactualizada (STALE_TAB) y al recargar no hay borrador.
   - **Lo que nunca incluye:** servidor, usuario, contraseña ni tokens. Los formularios de autenticación no participan.
   - **Detalle técnico:** Chromium emite `blur` antes de quitar el nodo, así que el foco se olvida solo si el campo
     sigue en pantalla, es decir, si el usuario salió de él.
2. **Sesión mostrada registrada en cada pintado.** `viewData()` registra la sesión que muestra (`datosShownSession`) y
   `app.js` la usa en lugar del valor que antes se guardaba en `route()`. Así la renovación ordinaria ya no reconstruye
   Datos.
3. **Scroll en Datos.** Una reconstrucción de Datos por un cambio de otra pestaña conserva la posición de scroll en vez
   de volver arriba.

Lo que no cambia: un cambio real de sesión, identidad, bloqueo o retirada sigue reconstruyendo o bloqueando la
pantalla como antes, y las demás pantallas siguen igual.

## Validación

Herramienta: `node tools/qa-visitas-166.cjs BASE_URL OUT_DIR [REPS]`. Usa la pila local real. `ONLY=2` ejecuta una sola
secuencia.

Cada repetición espera al fin COMPLETO de la sincronización antes de comprobar el texto. Se considera completa cuando:
- no queda nada pendiente ni con error;
- no hay ningún ciclo en curso en A ni en B;
- pasan 2 s sin mensajes.

En cada repetición se comprueban el nombre, las favoritas, la ubicación automática, el foco, el cursor y que la
configuración guardada no cambió (no hay guardado automático).

| Secuencia (10 repeticiones) | 1.6.5 `5086183` | 1.6.6 |
|---|---|---|
| 1 · Fotografía con conexión desde otra pestaña | 9/10 (falla la 1.ª) | 10/10 (0 reconstrucciones) |
| 2 · Fotografía + recomendación sin conexión, luego reconexión | 10/10 tras la secuencia 1; aislada: 2/3 (falla la 1.ª) | 10/10; aislada: 10/10 |
| 3 · Sincronización con renovación de token y configuración sin guardar | 10/10 | 10/10 |
| 3b · Reconstrucción forzada (cambio no ordinario / `viewData` directo) | 0/10 | 10/10 |
| 4 · Guardar: persiste tras recargar | PASA | PASA |
| 5a · Cierre de sesión y bloqueo desde otra pestaña: no se impide; el borrador se descarta | PASA | PASA |
| 5b · Cambio real de identidad: STALE_TAB, sin formulario, sin borrador tras recargar, sin contraseñas guardadas | PASA | PASA |
| **Total** | **32/43** | **43/43** |

Evidencia en `docs/evidencias-visitas-v166/`: capturas, `resultados.json` y `diagnostico.json` con el registro de
eventos de cada repetición. Los datos de 1.6.5 están en `diagnostico-165/`.

Regresión:
- raíz 280/280;
- QA 1.6.5 10/10;
- QA 1.6.3/1.6.4 12/12;
- F0 17/17;
- sync 10/10;
- Release Gate local OK.
