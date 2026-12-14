# Visitas de Campo — persistencia y sincronización

> **Actualización 1.4.0 (02-Dic-2026).** La arquitectura recomendada es otra: Supabase **propio** de Visitas, R2
> privado y un Worker. Las secciones 1, 2 y 6 de este documento quedan como antecedente.
> - Diseño, seguridad, costos, estado y autorizaciones: `docs/VISITAS_V14_PERSISTENCIA_REMOTA.md`.
> - Servidor: `infra/visitas/`.
>
> El protocolo de la sección 4 se mantiene, con tres agregados:
> - `POST /auth/refresh`;
> - `POST /auth/logout`;
> - el campo `env` en cada registro.

Estado al 28-Nov-2026: **cliente de sincronización implementado y probado contra un servidor de desarrollo local.**
**No hay sincronización operativa entre dispositivos**, porque CASUR no tiene todavía un backend autorizado para Visitas.
En la aplicación, el estado visible es «Guardado localmente · sincronización no configurada».

## 1. Auditoría de la infraestructura existente

| Recurso | Situación | ¿Reutilizable para Visitas? |
|---|---|---|
| Supabase `fbatjsbdybliradxjhdm` | Lo usan Riego e Inventario en producción: Auth (GoTrue), Realtime, RLS y clave *publishable* en el cliente | Solo con autorización expresa: es un servicio productivo compartido (riesgo R7 en `docs/ARCHITECTURE.md`). Además, la regla vigente del propietario prohíbe **guardar fotografías en Supabase** |
| Cloudflare Pages (`casur-maestro-ux-review`) | Previews HTTPS de esta candidata | Solo para alojamiento estático. No hay Workers, D1 ni R2 configurados para Visitas |
| GitHub Pages | Publicación estática de la App Maestra | No ofrece backend |
| OneDrive empresarial | Destino que ya se recomienda en Visitas para guardar los respaldos ZIP | Podría alojar originales mediante Microsoft Graph. Requiere registrar una aplicación en Entra ID, lo que solo puede hacer un administrador |

Este entorno no tiene credenciales, cuentas ni acceso administrativo a ninguno de estos servicios, y no se crearon.

## 2. Alternativas (resumen)

| Opción | Datos estructurados | Fotografías | Seguridad | Costo | Mantenimiento |
|---|---|---|---|---|---|
| A. Supabase existente, con esquema `visitas_*` y RLS por técnico | Postgres, RLS y Auth ya en uso | **No permitido** por la regla del propietario. Requiere otro almacenamiento | Buena con RLS; superficie compartida con Riego e Inventario | Sin costo nuevo mientras siga dentro del plan actual | Bajo, pero cualquier cambio afecta a dos módulos en producción |
| B. Proyecto Supabase nuevo y dedicado | Aislado | Mismo bloqueo para fotos | Buena | Plan gratuito limitado (500 MB de base, 1 GB de archivos, pausa por inactividad) | Medio |
| C. Cloudflare Workers, D1 y R2 con Cloudflare Access | D1 (SQLite) | R2 privado con URLs firmadas | Buena con Access o JWT | El nivel gratuito cubre el volumen previsto, pero exige una cuenta con facturación | Medio: hay que mantener un Worker |
| D. Datos en A o C, y originales en OneDrive o SharePoint (Graph) | Según la opción elegida | Almacenamiento corporativo ya contratado | Cuentas corporativas | Sin costo nuevo | Requiere TI (Entra ID) |

**Recomendación:** opción **D**.
- Datos estructurados en un esquema propio con RLS por técnico: el Supabase existente si el propietario lo autoriza; si no, la opción C.
- Originales en el almacenamiento corporativo de Microsoft.

Así se respeta la regla «no fotografías en Supabase» y no se contrata nada nuevo. La decisión es del propietario.

## 3. Arquitectura offline-first (implementada en el cliente)

- **IndexedDB `casur-visitas` v3** es el almacenamiento operativo. Todo se guarda primero en el teléfono.
- **Cola persistente (`outbox`).** Cada escritura de una visita, hallazgo, seguimiento o foto deja su entrada en la cola
  en la **misma transacción**. Si la escritura falla, no queda cola; si la cola falla, no queda escritura.
- **Estado remoto (`syncState`).** Guarda la revisión confirmada por el servidor para cada registro.
- **Identificadores** UUID (`crypto.randomUUID`), con un prefijo por tipo de registro.
- **Idempotencia.** El servidor responde `ok` sin duplicar si recibe la misma revisión con el mismo contenido.
- **Versiones y conflictos.** Cada cambio viaja con `rev` y `baseRev`, la última revisión confirmada.
  - Si en el servidor hay otra revisión, responde `conflict` con su versión.
  - El técnico elige «Conservar la del teléfono» o «Usar la del servidor». Nada se pisa en silencio.
- **Fotografías.** El original se sube antes que los datos, se verifica por SHA-256 y se omite si ya existe (HEAD). Una
  foto se marca «Sincronizado» **solo** cuando el servidor confirmó sus datos y su archivo.
  - Cargas interrumpidas: se reintentan con espera creciente.
  - En el segundo dispositivo, los originales se descargan y se verifican por SHA-256.
  - Si el dispositivo supera el 90 % de su cuota de almacenamiento, no se descargan más originales.
  - El tamaño máximo por foto es 25 MB.
- **Reintentos.** Se sincroniza al recuperar la conexión, al volver a la aplicación, después de escrituras locales
  (diferido) y cada minuto. Tras un error, la espera crece desde 5 s hasta un máximo de 15 min.
- **Borrados.** Son lógicos (`deletedAt`) y se sincronizan como cualquier cambio.
- **Estados visibles:**
  - Guardado localmente.
  - Pendiente de sincronizar.
  - Sincronizado.
  - Conflicto.
  - Error.
- **Sesión individual.** Cada técnico inicia sesión con su usuario. La contraseña no se guarda; el token solo existe en
  el dispositivo. No hay claves administrativas en el cliente, en el Service Worker ni en GitHub.

Código: `modules/visitas/js/sync.js` (motor) y `modules/visitas/js/store.js` (cola en la misma transacción).

## 4. Protocolo

| Método | Ruta | Uso |
|---|---|---|
| POST | `/auth/login` | `{username, password}` → `{token, refreshToken, expiresAt, user:{id, name, role, assignments}, environment}`. En 1.4 lo resuelve Supabase Auth a través del Worker |
| POST | `/auth/refresh` | `{refreshToken}` → igual que `/auth/login`. El token de renovación rota en cada uso |
| POST | `/auth/logout` | Revoca los tokens de renovación de la sesión |
| POST | `/v1/changes` | `{deviceId, changes:[{store, id, rev, baseRev, deleted, data}]}` → `{results:[{store, id, status: ok, conflict, forbidden o rejected, remoteRev, remote}]}` |
| GET | `/v1/changes?since=&limit=` | `{changes:[{store, id, rev, data}], cursor, hasMore}`. Solo devuelve los registros que el usuario puede ver |
| HEAD, PUT, GET | `/v1/blobs/{sha256}` | Original de la foto. El servidor rechaza (422) un contenido que no coincide con su SHA-256 |

Reglas que el servidor debe cumplir:
- Un técnico solo ve y modifica sus registros. Un supervisor ve todos.
- Rechaza una foto cuyo original no está almacenado.
- Toda operación lleva un token válido.

## 5. Pruebas

Las pruebas usan `tools/visitas-sync-dev-server.mjs`, un servidor de **desarrollo** que solo escucha en 127.0.0.1,
guarda en memoria y usa usuarios sintéticos. La prueba es `tools/qa-visitas-sync.cjs` y cubre:
- Sin servidor configurado: estado «Guardado localmente».
- Credenciales incorrectas y sesión individual.
- Hallazgo y foto sincronizados, con el original confirmado.
- Idempotencia.
- Funcionamiento sin conexión y reenvío automático.
- Error del servidor (503) y carga interrumpida (500), con reintento.
- Segundo dispositivo.
- Conflicto y su resolución.
- Acceso de otro técnico (403) y token inválido (401).

**Pendiente con un backend real autorizado:**
- Las pruebas de aceptación 14 a 18 (sin duplicados, fotos en el almacenamiento remoto, segundo dispositivo
  autenticado, rechazo de accesos y errores de red) contra la infraestructura de CASUR.
- Las políticas RLS reales.
- El almacenamiento corporativo de las fotos.

## 6. Bloqueo exacto y decisiones del propietario

1. **Autorizar el backend de datos:**
   - Esquema `visitas_*` en el Supabase existente, que es compartido con Riego e Inventario y cuyos cambios afectan a
     ambos.
   - O bien un servicio nuevo. Cualquier servicio con costo requiere autorización.
2. **Definir dónde se guardan los originales.** Las fotografías en Supabase están prohibidas; OneDrive o SharePoint
   mediante Graph requieren una aplicación registrada por TI.
3. **Definir el proveedor de identidad y el alta de los técnicos**, con sus roles y ámbitos (por zona o por productor).
4. **Entregar al entorno de desarrollo las credenciales de un proyecto de prueba.** Nunca credenciales de producción ni
   administrativas.

Con esas decisiones, solo hay que agregar un adaptador de transporte (Supabase o Worker) que implemente el protocolo. El
motor, la cola, los estados y las pruebas ya existen.
