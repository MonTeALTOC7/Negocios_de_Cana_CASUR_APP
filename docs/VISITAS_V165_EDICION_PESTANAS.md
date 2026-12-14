# Visitas 1.6.5 — Edición entre pestañas en Datos

Fecha: 14-Dic-2026 · Base: 1.6.4 (`84fa024`) · Alcance: solo la app (`modules/visitas/js/app.js`, `views-more.js`).
Sin cambios en Supabase, SQL, Worker, otros módulos, Maestro Central ni aforo. La sincronización documental remota
sigue desactivada.

## Defecto

Con Datos abierta en dos pestañas, al escribir «Nombre del técnico» sin guardar, cualquier cambio hecho en la otra
pestaña borraba el texto. Por ejemplo: crear una recomendación, adjuntar una foto o completar una sincronización.

Causa: en `app.js`, el oyente `store.onExternalChange` llamaba a `route()` y reconstruía la pantalla completa. Solo se
protegían los campos `[data-autosave]`, y el nombre del técnico se guarda con un botón.

## Corrección

- **Cambios ordinarios en Datos.** El oyente ya no reconstruye la pantalla ante estos cambios de otra pestaña:
  - registros de `visits`, `findings`, `followups`, `photos`, `outbox` y `syncState`;
  - los ajustes `lastSyncAt`, `lastSyncError` y `docReplay`;
  - la reescritura del ajuste `sync` en cada ciclo (cursor o token renovado), siempre que la sesión siga siendo la misma.

  De esos cambios se encarga `liveSync`, que ya existía. Ahora además repinta el conteo de visitas y fotos, el uso del
  almacenamiento, el estado de respaldo por foto y los bytes pendientes. Sigue repintando los indicadores, el chip de
  estado, el aviso de retirada y el botón. Así se conservan el valor, el foco y el cursor de los campos.
- **Comportamiento previo, sin cambios.** La pantalla se sigue reconstruyendo ante un cambio real de sesión: servidor,
  usuario, entorno, época, sesión vencida o sesión cerrada. Para detectarlo se compara la sesión mostrada al abrir Datos
  con la vigente. También se reconstruye, como antes, ante:
  - cambios de identidad (`identity`, ventana desactualizada), bloqueo o desbloqueo, retirada (`wiped`);
  - cambios en documentos o respaldos;
  - cualquier otro ajuste o mensaje.

  Las demás pantallas no cambian.
- No hay una arquitectura de eventos nueva: se reutilizan el `BroadcastChannel` y `liveSync`.

## Pruebas

Herramienta: `node tools/qa-visitas-165.cjs BASE_URL OUT_DIR`. Usa dos pestañas del mismo perfil, PC 1536 y móvil 390,
y un servidor simulado (`https://visitas.test`).

| # | Comprobación | 1.6.4 (`84fa024`) | 1.6.5 |
|---|---|---|---|
| 1 | La otra pestaña crea una recomendación y sincroniza: el texto, el foco y el cursor siguen; los pendientes vuelven a 0 | FALLA (texto perdido) | PASA |
| 2 | La otra pestaña adjunta una foto por la ficha del hallazgo: el texto sigue; la línea «N fotos» se actualiza | FALLA | PASA |
| 3 | Sin conexión, la otra pestaña crea una recomendación: el texto sigue, el pendiente aparece y no hay solicitudes; al reconectar se sincroniza y el texto sigue | FALLA (texto perdido) | PASA |
| 4 | Guardar el campo: persiste tras recargar | PASA | PASA |
| 5 | La sesión vence en la otra pestaña: Datos se reconstruye y muestra la sesión vencida | PASA | PASA |

Resultados: 1.6.4 da 4/10, lo que reproduce el defecto (`docs/evidencias-visitas-v165/reproduccion-164/resultados.json`).
1.6.5 da 10/10 (`docs/evidencias-visitas-v165/resultados.json` y capturas `{pc,movil}-0N-*.jpg`).

Regresión:
- raíz 280/280;
- QA 1.6.3/1.6.4 12/12;
- F0 17/17;
- sync 10/10;
- Release Gate local OK.
