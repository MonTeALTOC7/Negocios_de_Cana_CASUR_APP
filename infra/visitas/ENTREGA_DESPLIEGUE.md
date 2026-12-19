# Visitas 1.4.x · Entrega para verificar y desplegar (Supabase compartido + Worker + R2)

> **1.4.1 (9-dic-2026): corrección del defecto de cuota posterior a `PHOTOS.put`** informado por infraestructura el 7-dic.
> Agrega una tercera migración, cambia el Worker (nuevo hash) y suma una operación de conciliación. Ver la sección 0.

Destino: proyecto Supabase compartido `fbatjsbdybliradxjhdm` (Free, `ca-central-1`), Worker `casur-visitas-14-qa` y bucket
`casur-visitas-originales-desarrollo`. **Solo desarrollo y datos sintéticos.** Sin merge, sin producción.

> **Estado vigente (19-Dic-2026):** este Worker y este bucket **operan en producción** desde la puesta en operación de la Zafra 2026/2027 (`docs/VISITAS_PUESTA_OPERACION_ZAFRA_2627.md`). Los nombres `…-14-qa` y `…-desarrollo` son históricos. Esta guía describe la entrega original de 1.4.x. **No** se debe volver a cargar `environment = desarrollo` ni `ENVIRONMENT=desarrollo` en estos servicios; solo corresponde en una recuperación autorizada.
Quien despliega debe trabajar con el SHA exacto del commit de la PR #79 que se le entregue y verificar el hash del
Worker (paso 9) antes de publicarlo. Las pruebas del repositorio usan una pila local y **no certifican** el comportamiento
en Supabase y Cloudflare reales: la aceptación real es la lista de la sección 4.

## 0b. Corrección 1.6.4 (14-Dic-2026): reserva con tamaño de una carga incompleta

Migración aditiva `supabase/migrations/20261215000100_visitas_reserva_tamano.sql`, aplicada después de las anteriores. Reemplaza
solo `visitas.reserve_original` y `visitas.consume_reservation`. El Worker no cambia. Reversión:
`supabase/rollback/20261215000100_visitas_reserva_tamano_down.sql`. Causa, aplicación y validación:
`docs/VISITAS_V164_CIERRE.md`.

## 0. Corrección 1.4.1: originales pendientes de registro

**Defecto.** En `putBlob`, si `PHOTOS.put` tenía éxito y `register_blob` fallaba (503 transitorio, corte de red, respuesta
perdida), el Worker llamaba a `release_upload`: el objeto quedaba en R2 sin registro ni reserva y sus bytes salían del total que
aplica el bloqueo de 8 GB. Había una segunda vía con el mismo efecto: si el Worker se interrumpía después del PUT (límite de CPU,
corte), la reserva vencía a los 15 minutos y `reserve_original` la borraba.

**Corrección** (`supabase/migrations/20261209000100_visitas_cuota_pendientes.sql` + `worker/src/index.js`):

| Regla | Efecto |
|---|---|
| Una reserva concedida representa un original que **pudo** quedar en R2 | Cuenta para 6/7/8 GB hasta registrarse o conciliarse, aunque venza |
| El Worker ya no libera reservas (ni tras fallar el PUT ni tras fallar el registro) | Responde `502 R2` o `503 REGISTER_PENDING` con `pending: true`; el cliente ya reintenta con espera creciente |
| `release_upload` se conserva por compatibilidad, pero devuelve `false` y deja auditoría `quota_release_ignored` | Un Worker anterior o una llamada directa no pueden descontar bytes |
| El reintento de la misma foto reutiliza la reserva | Sin bytes duplicados; renueva el plazo de 15 min; cobra 1 operación A por cada PUT real |
| `register_blob` es idempotente y acepta registrar sin reserva (la firma HMAC prueba que el Worker verificó y escribió) | Respuestas ambiguas y registros concurrentes no fallan ni duplican |
| Vencido el plazo, la reserva queda «estancada» (visible en `GET /v1/quota` → `pending`) | Apta para conciliar |
| `POST /v1/admin/reconcile?limit=N` (solo administradores, N ≤ 20) | Cobra 1 operación B por HEAD **antes** de hacerlo; HEAD en R2: presente con el mismo tamaño y la misma suma SHA-256 → se registra a nombre de quien reservó; ausente → se libera; cualquier diferencia o error → sigue pendiente y contando. **Nunca borra objetos** |
| Tope de reservas pendientes por usuario (`pending_max_per_user`, 20) | Evita que reservas sin carga real inflen el total sin límite; fotos nuevas → `503 QUOTA_PENDING`; los reintentos pasan |

Sin cambios: umbrales 6/7/8 GB, topes A 300 000 y B 3 000 000, cliente de la PWA, interfaz.

**Conciliación (operación periódica del administrador).** Con el token del perfil administrador (de `/auth/login`, sin
guardarlo en archivos ni en el chat):
```bash
curl -s -X POST -H "Authorization: Bearer $TOKEN" "https://casur-visitas-14-qa.tijerinomontealto.workers.dev/v1/admin/reconcile?limit=20"
```
Devuelve `{checked, registered, released, busy, none, mismatch, errors, items, quota}`. Repetir hasta que `quota.pending.stale`
sea 0. `mismatch` o `errors` persistentes: revisar el objeto en el panel de R2 (clave `originales/{sha[0:2]}/{sha}`) antes de
cualquier decisión manual; mientras tanto el original sigue contando.

## 1. Qué cambió respecto del informe de infraestructura

| Punto del informe | Resuelto en |
|---|---|
| Migración aditiva para el proyecto compartido, con reversión | `supabase/migrations/20261202000100_visitas_schema.sql` + `20261208000100_visitas_cuotas.sql`; reversión en `supabase/rollback/` |
| Perfil activo antes de tocar R2; emisor, audiencia, vigencia y revocación de sesión | `worker/src/index.js` (`putBlob`, `verifyJwt`, `checkSession`) |
| Firma: falta de secreto = rechazo explícito (antes podía evaluarse a NULL); el MIME forma parte de la firma | `visitas.valid_blob_signature`, `visitas.config_ready`, `register_blob` |
| Límites de entrada, también sin `Content-Length`; contenido verificado por sus bytes iniciales; idempotencia por SHA-256 | `readCapped`, `sniffsAs`, `reserve_upload` (`exists`) |
| Cuota persistente y atómica: aviso 6 GB, alerta 7 GB, bloqueo preventivo 8 GB; topes mensuales clase A y B | `20261208000100_visitas_cuotas.sql`, `GET /v1/quota` |
| Identidad y alcance en el servidor con fuente autorizada | `visitas.catalog_haciendas` / `catalog_suertes` (del Maestro), zona derivada en el disparador, asignaciones validadas |
| Perfil administrador-técnico individual | `supabase/provision/02_perfil_administrador.sql` |
| **1.4.1** · original escrito en R2 con registro fallido o reserva vencida quedaba fuera del total | `20261209000100_visitas_cuota_pendientes.sql`, `putBlob`, `POST /v1/admin/reconcile` |

## 2. Garantías para Riego e Inventario (probadas)

`tests/migracion.test.mjs` simula un proyecto compartido (roles y privilegios por defecto de Supabase, tablas con RLS,
funciones, vistas, cuentas de Auth y datos de «Riego» e «Inventario») y compara una instantánea del catálogo de PostgreSQL
**antes y después** de aplicar las migraciones, la configuración y el catálogo, y de nuevo **tras revertir**: objetos, columnas,
permisos, políticas, restricciones, disparadores, extensiones, roles, membresías, ajustes y filas de esas aplicaciones son idénticos.
Además:
- La migración **aborta sin cambios** si ya existe `visitas` o `visitas_api`, o si falta `pgcrypto` en `extensions`.
- No hay clave foránea hacia `auth.users`: Visitas no puede impedir que otra aplicación elimine una cuenta de Auth.
- No cambia roles, privilegios por defecto, extensiones ni parámetros de la API. Exponer `visitas_api` es un paso manual (4).
- `anon` y `public` no tienen permisos ni `EXECUTE` en ningún objeto de Visitas, aunque el proyecto tenga privilegios por defecto amplios.
- Una cuenta de Auth de otra aplicación **sin perfil de Visitas** recibe 403 en todas las rutas.

## 3. Orden de aplicación en Supabase

Todo con una persona autorizada, **en este orden**, y registrando el resultado de cada paso.

0. **Comprobar el estado previo (solo lectura):**
   ```sql
   select nspname from pg_namespace where nspname in ('visitas', 'visitas_api');   -- debe devolver 0 filas
   select to_regprocedure('extensions.hmac(text,text,text)');                      -- debe existir
   ```
1. **Probar antes en PostgreSQL 17 aislado.** Las pruebas del repositorio corren en PostgreSQL 16 y el proyecto es 17.11: aplicar las **tres** migraciones en una instancia 17 limpia (como en la verificación anterior del informe) y ejecutar `03_verificacion.sql` (ahora 12 filas). Repetir allí el caso del informe: PUT correcto + `register_blob` 503 → `quota_status().bytes.reserved` conserva el tamaño; reintento → pasa a `stored` sin duplicar.
2. **Respaldo lógico** del proyecto compartido antes de cambiar nada (panel de Supabase o `pg_dump`).
3. **Aplicar las migraciones**, cada archivo completo y en una sola transacción: primero `20261202000100_visitas_schema.sql`,
   luego `20261208000100_visitas_cuotas.sql` y por último `20261209000100_visitas_cuota_pendientes.sql`. Si el preflight falla,
   no se creó nada: parar y avisar.
4. **Exponer `visitas_api` conservando la lista actual.** Leer primero la lista vigente de «Exposed schemas» (Settings → API,
   o la Management API) y escribir **esa misma lista más `visitas_api`**; nunca reemplazarla. `visitas` NO se expone.
   Verificar después que Riego e Inventario siguen respondiendo igual.
5. **Configuración** (`supabase/provision/01_configuracion.sql`), con variables, sin guardar valores en Git:
   - `environment = desarrollo`;
   - `blob_secret` aleatorio de ≥ 32 caracteres (p. ej. `openssl rand -hex 32`); el **mismo valor** es el secreto `BLOB_SIGNING_SECRET` del Worker;
   - `baseline_bytes` = bytes que ya hay en el bucket (inventario del día; el informe midió 94 297). La cuota cuenta desde ahí.
6. **Catálogo del Maestro:** `node infra/visitas/tools/generar-catalogo.mjs > catalogo.sql` y ejecutarlo. Reemplaza el catálogo
   (100 haciendas y 1053 suertes de la generación publicada) sin tocar registros. Repetirlo cuando cambie la generación del Maestro.
   Sin catálogo, ningún técnico puede registrar (falla cerrado).
7. **Perfil administrador-técnico:** crear la cuenta individual en Auth y ejecutar `02_perfil_administrador.sql` con su correo y nombre.
8. **Verificación en solo lectura:** `03_verificacion.sql` debe devolver `ok = true` en las 12 filas.
9. **Worker** (módulo `worker/src/index.js` de ese SHA). Anotar el SHA-256 del archivo (`sha256sum`) y comprobar que coincide con el desplegado. El de 1.4.1 figura en la descripción de la PR #79 y difiere del de 1.4.0 (`4fdf5a4a…`): no desplegar el anterior.
   - Variables: `ENVIRONMENT=desarrollo`, `SUPABASE_URL`, `ALLOWED_ORIGINS` (solo el origen de la PWA), `MAX_PHOTO_BYTES=26214400`, `FILE_URL_TTL=300`, `SESSION_CHECK_TTL=30`.
   - Binding R2: `PHOTOS` → `casur-visitas-originales-desarrollo`.
   - Secretos: `SUPABASE_PUBLISHABLE_KEY`, `BLOB_SIGNING_SECRET`, `FILE_URL_SECRET` (aleatorio nuevo, ≥ 32 caracteres). `SUPABASE_JWT_SECRET` **no** hace falta: el proyecto firma con ES256 y se usa el JWKS.
   - `GET /health` informa `ready: {supabase, photos, signing, links}` sin revelar valores; los cuatro deben ser `true`.
   - Mientras falte algo, el Worker rechaza con 503 `CONFIG` y **no toca R2**.

## 4. Aceptación real (no sustituible por las pruebas locales)

Con datos sintéticos y la preview HTTPS de la PR, registrar el resultado de cada punto:
1. Ingreso individual del perfil administrador-técnico; ingreso de una cuenta de Auth **sin** perfil → 403.
2. Alta de visita, hallazgo, seguimiento y foto; edición de cada tipo; los cuatro viajan y se ven desde otro perfil de dispositivo.
3. Conflicto entre dos dispositivos y su resolución; cola sin conexión; recuperación tras reinstalar.
4. Foto original íntegra (SHA-256 igual), con etiqueta generada en el teléfono; objeto en R2 con clave `originales/{sha[0:2]}/{sha}`.
5. **Revocación:** iniciar sesión, cerrar sesión desde la app y reutilizar el token anterior en `/v1/changes` → 401 (si Auth no revoca la sesión en `GET /auth/v1/user`, avisar: el límite pasa a ser el vencimiento del token).
6. **Cuota:** `GET /v1/quota` con el nivel real; con `r2_baseline_bytes` temporal en 6,2 GB aparece el aviso; en 8 GB la carga responde 507 sin escribir en R2. Restaurar el valor real.
7. **Topes:** bajar temporalmente `ops_a_monthly_cap` a 1 con `visitas_api.admin_set_quota` → la segunda subida responde 429; restaurar.
8. Contadores de Cloudflare (clase A y B del bucket y de la cuenta) frente a `quota_status().ops`.
9. Riego e Inventario: misma respuesta que antes en sus pantallas y consultas.
10. **Pendientes y conciliación (1.4.1):** una carga normal deja `pending.count = 0`. Para el caso de fallo, sin tocar
    Supabase en producción: con datos sintéticos, revocar temporalmente `EXECUTE` de `visitas_api.register_blob` a `authenticated`
    (o renombrarla) en el proyecto de desarrollo, subir una foto → respuesta con `pending: true`, objeto presente en R2 y
    `quota_status().bytes.reserved` = tamaño; restaurar el permiso, reintentar desde la app → `stored` sube y `reserved` vuelve a 0.
    Repetir sin reintentar, esperar 15 min y ejecutar `POST /v1/admin/reconcile` → `registered = 1`, una operación B cobrada, el
    objeto sigue en R2. Medir la CPU de la conciliación de 20 originales en Workers Free.

## 5. Reversión

- 1.4.1: `supabase/rollback/20261209000100_visitas_cuota_pendientes_down.sql` **primero** (restaura idénticas las funciones de
  cuotas). Conciliar antes (`pending.count` = 0) o sumar los pendientes a `r2_baseline_bytes`: con las funciones anteriores las
  reservas vencidas vuelven a dejar de contar.
- Cuotas: `supabase/rollback/20261208000100_visitas_cuotas_down.sql` (conserva registros y originales registrados).
- Todo Visitas: `supabase/rollback/20261202000100_visitas_schema_down.sql`. Si hay datos pide `set visitas.confirmar_borrado = 'si'`.
  Respaldar antes con `pg_dump --schema=visitas`. Después, quitar `visitas_api` de «Exposed schemas».
- Worker: volver al módulo anterior; el bucket y sus objetos no se tocan.

## 6. Límites conocidos y riesgos residuales

- **Enlaces temporales:** se cobra una lectura clase B al emitirlos; las repeticiones del mismo enlace dentro de sus 5 minutos no se cuentan (la ruta no lleva sesión). Por eso los topes de Visitas son el 30 % de la cuota gratuita de la cuenta (A: 300 000, B: 3 000 000 al mes).
  Cota del riesgo (revisada en 1.4.1): toda lectura de R2 hecha por Visitas pasa por una petición al Worker, y Workers Free admite
  100 000 peticiones por día (≈ 3,1 millones por mes de 31 días). Aun si todas fueran repeticiones de enlaces, las lecturas B de
  Visitas no superan ≈ 3,1 millones/mes, por debajo de los 10 millones gratuitos de la cuenta. El riesgo residual es el uso de B
  por **otros** servicios de la misma cuenta, que no está bajo el control de Visitas: conciliarlo con la analítica de Cloudflare
  (punto 8). La caché de Cloudflare no reduce estas lecturas en `*.workers.dev`; con dominio propio se podría evaluar.
- **Originales pendientes (1.4.1):** cuentan aunque nunca lleguen a R2 (p. ej. el Worker se cortó antes del PUT). Es un error
  conservador: el total puede sobrestimar hasta que la conciliación los libere; nunca subestima.
- **Conciliación manual:** no hay tarea programada (sin una cuenta de servicio no puede autenticarse); la ejecuta el administrador.
- **Objetos anteriores a la corrección:** un objeto que haya quedado huérfano antes de desplegar 1.4.1 no tiene reserva y no aparece
  en la conciliación; se cubre con `r2_baseline_bytes` a partir del inventario del bucket.
- **Revocación:** depende de que `GET /auth/v1/user` rechace una sesión cerrada. Hay una ventana de hasta `SESSION_CHECK_TTL` (30 s) por instancia del Worker. Sin cambiar parámetros globales de Auth.
- **Base de bytes:** lo que se escriba en el bucket fuera del Worker no entra en la cuenta salvo que se actualice `r2_baseline_bytes` (`admin_set_quota`). GB decimales (10⁹).
- **Abuso por un usuario autorizado:** conviene una regla de limitación de peticiones en Cloudflare (plan gratuito: 1 regla). No está configurada.
- **Workers Free:** 10 ms de CPU por petición; el SHA-256 de una foto de 3 MB debe medirse en el despliegue real (si excede, plan de pago).
- **Auth compartido:** registro abierto, política de contraseñas y límites de Auth son de todo el proyecto y no se cambian aquí; sin perfil no hay acceso a Visitas.
- **Secreto de firma** en `visitas.settings`: solo lo leen funciones definer, pero está en la base y en sus respaldos; se rota actualizando la tabla y el secreto del Worker a la vez.
