# Visitas 1.4.0 · Entrega para verificar y desplegar (Supabase compartido + Worker + R2)

Destino: proyecto Supabase compartido `fbatjsbdybliradxjhdm` (Free, `ca-central-1`), Worker `casur-visitas-14-qa` y bucket
`casur-visitas-originales-desarrollo`. **Solo desarrollo y datos sintéticos.** Sin merge, sin producción.
Quien despliega debe trabajar con el SHA exacto del commit de la PR #79 que se le entregue y verificar el hash del
Worker (paso 9) antes de publicarlo. Las pruebas del repositorio usan una pila local y **no certifican** el comportamiento
en Supabase y Cloudflare reales: la aceptación real es la lista de la sección 4.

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
1. **Probar antes en PostgreSQL 17 aislado.** Las pruebas del repositorio corren en PostgreSQL 16 y el proyecto es 17.11: aplicar las dos migraciones en una instancia 17 limpia (como en la verificación anterior del informe) y ejecutar `03_verificacion.sql`.
2. **Respaldo lógico** del proyecto compartido antes de cambiar nada (panel de Supabase o `pg_dump`).
3. **Aplicar las migraciones**, cada archivo completo y en una sola transacción: primero `20261202000100_visitas_schema.sql`,
   luego `20261208000100_visitas_cuotas.sql`. Si el preflight falla, no se creó nada: parar y avisar.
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
8. **Verificación en solo lectura:** `03_verificacion.sql` debe devolver `ok = true` en todas las filas.
9. **Worker** (módulo `worker/src/index.js` de ese SHA). Anotar el SHA-256 del archivo (`sha256sum`) y comprobar que coincide con el desplegado.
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

## 5. Reversión

- Cuotas: `supabase/rollback/20261208000100_visitas_cuotas_down.sql` (conserva registros y originales registrados).
- Todo Visitas: `supabase/rollback/20261202000100_visitas_schema_down.sql`. Si hay datos pide `set visitas.confirmar_borrado = 'si'`.
  Respaldar antes con `pg_dump --schema=visitas`. Después, quitar `visitas_api` de «Exposed schemas».
- Worker: volver al módulo anterior; el bucket y sus objetos no se tocan.

## 6. Límites conocidos y riesgos residuales

- **Enlaces temporales:** se cobra una lectura clase B al emitirlos; las repeticiones del mismo enlace dentro de sus 5 minutos no se cuentan (la ruta no lleva sesión). Por eso los topes de Visitas son el 30 % de la cuota gratuita de la cuenta (A: 300 000, B: 3 000 000 al mes).
- **Revocación:** depende de que `GET /auth/v1/user` rechace una sesión cerrada. Hay una ventana de hasta `SESSION_CHECK_TTL` (30 s) por instancia del Worker. Sin cambiar parámetros globales de Auth.
- **Base de bytes:** lo que se escriba en el bucket fuera del Worker no entra en la cuenta salvo que se actualice `r2_baseline_bytes` (`admin_set_quota`). GB decimales (10⁹).
- **Abuso por un usuario autorizado:** conviene una regla de limitación de peticiones en Cloudflare (plan gratuito: 1 regla). No está configurada.
- **Workers Free:** 10 ms de CPU por petición; el SHA-256 de una foto de 3 MB debe medirse en el despliegue real (si excede, plan de pago).
- **Auth compartido:** registro abierto, política de contraseñas y límites de Auth son de todo el proyecto y no se cambian aquí; sin perfil no hay acceso a Visitas.
- **Secreto de firma** en `visitas.settings`: solo lo leen funciones definer, pero está en la base y en sus respaldos; se rota actualizando la tabla y el secreto del Worker a la vez.
