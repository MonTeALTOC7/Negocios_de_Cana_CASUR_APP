# Visitas · Puesta en operación oficial Zafra 2026/2027 · Limpieza integral

**Revisión 3 (19-Dic-2026).** Incorpora las 5 observaciones de auditoría de la «Aprobación de fase preparatoria».

- **Decisión definitiva del propietario:** *todo lo existente hasta la congelación es de prueba*. Se parte de cero, sin fecha de corte y sin archivo permanente en Supabase ni en R2.
- **Producción:** sigue en App Maestra **1.7.4** · Visitas **1.10.0**. La PWA no cambia.
- **Autorizado (fase preparatoria):** la congelación, el inventario (paso 2) y el respaldo externo temporal (paso 3).
- **Sin autorizar todavía:** todo paso destructivo (5, 6, 8 y la eliminación del respaldo). **No se ejecutó ninguna operación destructiva.**
- **Guía exacta para ChatGPT Work:** [`infra/visitas/operacion/GUIA_WORK.md`](../infra/visitas/operacion/GUIA_WORK.md).

## 1. Respuesta a las observaciones de auditoría

### 1. Validación por huella SHA-256, no solo por conteo

`_huellas.sql` calcula, para cada uno de los cuatro conjuntos, la cantidad **y** un SHA-256 del contenido completo, en orden determinista:

| Conjunto | Campos que entran en la huella |
|---|---|
| Registros | `store`, `id`, `rev`, `deleted`, `owner_id`, `device_id`, `created_at` (UTC, µs) y el JSON completo `data` |
| Originales (`blobs`) | `sha256`, tamaño, tipo, `uploaded_by`, `uploaded_at` |
| Posesiones (`blob_grants`) | la fila completa |
| Reservas (`quota_reservations`) | la fila completa |

Dónde se usa:

- **Exportación.** `02_exportar.sql` guarda las huellas dentro de `exportacion.json`. `r2-lote.mjs parametros` las imprime junto con el SHA-256 del propio archivo exportado.
- **Limpieza.** `04_limpieza.sql` recalcula las huellas y **se detiene sin cambios** si cualquiera difiere de la aprobada, o si la última secuencia cambió.
- **Recuperación.** `07_recuperacion.sql` exige al final huellas **idénticas** a las de la exportación.
- **Prueba 05.** Se cambia el contenido de un registro manteniendo conteos y secuencia, y la limpieza lo rechaza.

### 2. Recuperación de los metadatos de R2

- **Respaldo.** `r2-lote.mjs respaldar` guarda, junto a cada objeto, `objetos/<sha>.meta.json` con el tipo de contenido, los metadatos propios (`uploadedBy`, `environment`, `uploadedAt`), la suma SHA-256 de R2, el ETag y la fecha. Si R2 informa una suma distinta del contenido descargado, lo marca.
- **Restauración.** `restaurar` sube cada objeto con tipo, metadatos y `--checksum-sha256`; R2 rechaza la subida si el contenido no coincide. Después **descarga** cada objeto y verifica su SHA-256 y que los metadatos sean idénticos a los respaldados.
- **Comprobado en la prueba 11.**
- **Nota.** S3 devuelve los nombres de los metadatos propios en minúsculas. El Worker solo usa el tipo de contenido y la suma SHA-256, y ambos se conservan exactos.

### 3. Un equipo olvidado con una sesión antigua de la misma cuenta personal

**Hallazgo.** Con el diseño de la ronda 2, el equipo olvidado **no podía** reintroducir registros, porque el servidor rechaza el entorno `desarrollo` tras la limpieza. **Sí podía** volver a subir fotos de prueba, por este camino:

1. Tras la limpieza, la confirmación de originales (`completeOriginalConfirmations` en `sync.js`) recibe 404.
2. Ante ese 404, vuelve a encolar la foto.
3. El original se sube **antes** que el registro, y el Worker lo acepta con la sesión válida.

**Corrección, sin tocar código de la app ni del Worker:**

- **Paso 5 · `03_cerrar_sesiones.sql`.** Cierra todas las sesiones y tokens de renovación de **todos** los usuarios de Visitas (cuenta personal y sintéticas). Sin token de renovación, ningún equipo obtiene una sesión nueva.
- **Espera.** Hay que esperar el vencimiento JWT del proyecto **más 120 s**:
  - pasado el vencimiento, el token de acceso ya no sirve;
  - y además el Worker vuelve a consultar Auth cada ≤ 120 s (`SESSION_CHECK_TTL`) y responde 401.
- **Comprobación previa en la limpieza.** `04_limpieza.sql` se niega a ejecutar si:
  - falta la constancia del cierre;
  - no transcurrió ese plazo;
  - o queda alguna sesión abierta de un usuario de Visitas.
- **Después de la limpieza.** El equipo olvidado tendría que volver a iniciar sesión.
  - Sus datos locales son de otra identidad (`OTHER_OWNER`) y sus documentos bloquean el ingreso hasta exportarlos o retirarlos.
  - Si aun así sincroniza, el servidor rechaza sus registros con el entorno anterior.
  - Las fotos huérfanas que intentara subir sin registro no tienen efecto en los datos, y el inventario de control las detectaría (observación 4).

**Pruebas que lo respaldan:**

- **Prueba 07.** El cierre afecta solo a los usuarios de Visitas; la sesión de otra aplicación queda intacta.
- **Prueba 06.** La limpieza se niega sin cierre, antes del plazo y con sesiones abiertas.
- **Prueba 08.** Tras la limpieza, un cambio con el entorno anterior se rechaza, incluidos los registros con foto.
- **`worker.test.mjs` (líneas 171-173).** Una sesión revocada recibe 401, también en la subida de originales, y no llega a R2.

**Efecto lateral:** el cierre también cierra la sesión de esas cuentas en otras aplicaciones del mismo proyecto Supabase, que deberán volver a iniciar sesión. No cambia correo, contraseña ni perfil. Requiere autorización expresa.

### 4. Objetos huérfanos en R2

`r2-lote.mjs inventario` lista **todo** el bucket, con paginación, y clasifica cada objeto:

| Clase | Qué es |
|---|---|
| `manifiesto-registrado` | Está en `blobs` |
| `manifiesto-reserva` | Está en `quota_reservations` |
| `operativo-vigente` | Es de un registro operativo (solo en los inventarios de control posteriores) |
| `huerfano-visitas` | Tiene una clave `originales/…` que no está en `blobs` ni en las reservas |
| `ajeno` | Cualquier otra clave |

Reglas:

- **Nunca elimina** huérfanos ni ajenos. Se informan al propietario, que decide aparte.
- **Momentos en que se ejecuta:**
  - antes, en el paso 3;
  - después de la eliminación, de forma automática al final de `eliminar`;
  - como control, en el paso 10.
- **Bytes restantes.** El informe da `bytes_restantes`, la base de bytes del paso 9. Así los huérfanos y los ajenos siguen contados y el almacenamiento no se falsea.

### 5. Número definitivo de pruebas

Se ejecutaron sobre PostgreSQL real 16 y 17, aplicando las migraciones y propuestas como en QA, con `psql` real y un R2 simulado con la misma API S3:

| Archivo | PostgreSQL 16 | PostgreSQL 17 |
|---|---|---|
| `tests/operacion-zafra.test.mjs` | **11/11** | **11/11** |
| `tests/respaldo.test.mjs` (`pg_dump` y verificación) | 2/2 | 2/2 |
| `tests/worker.test.mjs` (incluye la sesión revocada) | 26/26 | 26/26 |

Total: **39 pruebas por versión, 78 ejecuciones, 0 fallos.** El detalle de las 11 pruebas está en §6.

## 2. Qué se limpia y qué se preserva

| Ámbito | Se limpia | Se preserva |
|---|---|---|
| Supabase · `visitas` | Todo `records` (incluidas las eliminaciones lógicas), `blob_grants`, `blobs` y `quota_reservations`. Los perfiles sintéticos pasan a inactivos. | La estructura y `catalog_*` (Maestro). El perfil personal y sus asignaciones. `settings` (secreto y topes). **`ops_usage`**, los contadores mensuales reales de R2. **`audit`**, más sus constancias. **`change_seq`**, que no se reinicia. |
| Supabase · Auth | Solo las **sesiones** de los usuarios de Visitas (paso 5) | Las cuentas, incluida la personal sin cambios, y todo lo de otras aplicaciones |
| R2 | Los objetos del manifiesto, verificados uno a uno | El bucket, los huérfanos (se informan) y los objetos ajenos |
| Worker | — | Código, secretos, CORS y `ACCEPT_DOCUMENTS` desactivado. Solo cambia `ENVIRONMENT`. |
| Cada equipo · Visitas | Registros, fotos, miniaturas, documentos, respaldos locales, cola, conflictos, confirmaciones, sesión y cursor | `deviceId` y las preferencias |
| Cada equipo · fuera de Visitas | — | Los demás módulos, el Maestro, los catálogos, las geometrías, el aforo y el Service Worker |

**Almacenamiento, sin falsear:**

- **Base transitoria.** Entre los pasos 6 y 8, la base de bytes incluye lo que sigue físicamente en R2.
- **Base definitiva.** En el paso 9, la base pasa a `bytes_restantes` del inventario posterior, contrastado con el panel de R2.
- **Contadores mensuales.** `ops_usage` no se toca, y los contadores de Cloudflare tampoco.

## 3. Respaldo externo temporal (autorizado)

Se guarda **fuera** de Supabase y R2: en el equipo de Work y, en copia, en el almacenamiento del propietario.

| Pieza | Herramienta | Verificación |
|---|---|---|
| Volcado completo `visitas` y `visitas_api` | `pg_dump` (DOCUMENTOS_WORK §2) | Restauración aislada con huella idéntica (`verificar-respaldo.mjs`). Es **secreto** (incluye `blob_secret`). |
| Exportación dirigida | `02_exportar.sql` produce `exportacion.json`, en una transacción de solo lectura `repeatable read` | Huellas SHA-256 de los cuatro conjuntos y SHA-256 del archivo |
| Inventario de R2 «antes» | `r2-lote.mjs inventario --nombre antes` | Clasificación completa y bytes |
| Objetos y metadatos de R2 | `r2-lote.mjs respaldar` y `verificar` | SHA-256, tamaño y metadatos de cada objeto |
| Cada equipo | «Exportar todo» y «Comprobar» | ZIP v4 verificado; la retirada lo exige |

## 4. Orden de ejecución (obligatorio)

| Paso | Quién | Acción | Si falla |
|---|---|---|---|
| 0 | Propietario | **Congelación**: desde aquí no se registra nada | — |
| 1 | Propietario | En cada equipo: sincronizar hasta 0 pendientes, 0 errores y 0 conflictos; «Recuperar todos» en la cuarentena | No seguir. El servidor no cambió. |
| 2 | Work | `01_inventario.sql` (solo lectura). Incluye huellas y sesiones abiertas. Elegir `admin_id` y los sintéticos. | — |
| 3 | Work y propietario | Respaldo (§3). En los equipos, el ZIP comprobado. | Sin respaldo verificado no se continúa |
| 4 | Propietario | En cada equipo: **Retirar datos del equipo** | Ver §5; no pasar al 5 |
| 5 | Work · **destructivo** | `03_cerrar_sesiones.sql`, y **esperar** el vencimiento JWT + 120 s | Se puede repetir |
| 6 | Work · **destructivo** | `04_limpieza.sql`: una transacción; sin cambios si algo difiere | Nada cambió. Si la huella difiere, volver al paso 2. |
| 7 | Work | `ENVIRONMENT=produccion` en el Worker; comprobar `/health` | Reintentar; sin riesgo para los datos |
| 8 | Work · **destructivo** | `r2-lote.mjs eliminar --autorizado`; termina con el inventario «despues-de-eliminar» | Fallo parcial: repetir (idempotente) |
| 9 | Work | `05_base_r2.sql` con `bytes_restantes`, contrastado con el panel | Repetir con la medición corregida |
| 10 | Work y propietario | `06_verificacion.sql` (todo `t`), inventario de control de R2, `/health`. En cada equipo: iniciar sesión; arranca **vacía** y **sin franja**. | Informar; no crear registros de validación |
| 11 | Propietario | **Primer registro operativo oficial** (hallazgo con foto). Work confirma `environment = produccion`. | — |
| 12 | Propietario | Aceptación definitiva. Con autorización: se borra el respaldo temporal y se revoca el token de API de R2. | — |

## 5. Fallos parciales

| Situación | Efecto | Tratamiento |
|---|---|---|
| Un equipo no llega a 0 pendientes o no se retira | Ninguno | Resolver los conflictos y repetir. No pasar al paso 5. |
| Un equipo tiene documentos de otra identidad | Impiden el nuevo ingreso | Antes del paso 5, entrar con esa identidad y retirar |
| Aparece un equipo olvidado | Sin sesión: 401 en todo, incluidos los originales. Con un ingreso nuevo: registros rechazados por el entorno; documentos de otra identidad (bloqueo) | Exportar su ZIP. Con autorización, borrar los datos del sitio en ese navegador (afecta también a otros módulos de ese navegador). El inventario de control de R2 muestra cualquier huérfano. |
| La limpieza falla o la huella difiere | Transacción revertida | Volver al paso 2 (nuevo inventario y nueva exportación) |
| Supabase quedó limpio y R2 a medias | Objetos todavía contados en la base transitoria | Repetir `eliminar` |
| Aparecen huérfanos | Ninguno en los datos | Se informan; **no** se borran automáticamente |
| Se eliminó algo necesario en R2 | — | `r2-lote.mjs restaurar` (verifica por descarga) |
| Hay que deshacer todo | — | 1) `restaurar`. 2) `07_recuperacion.sql` con `restaurar_entorno=si`, que exige huellas idénticas. 3) `ENVIRONMENT=desarrollo`. 4) Los equipos vuelven a entrar. Se niega si ya hay registros. Último recurso: el `pg_dump`. |

## 6. Pruebas automatizadas (`infra/visitas/tests/operacion-zafra.test.mjs`)

1. **Inventario.** Es de solo lectura y muestra huellas y sesiones abiertas por perfil.
2. **Exportación.** Contiene el contenido completo con huellas, sin secretos ni correos.
3. **Inventario de R2.** Paginado; clasifica manifiesto, reserva, huérfano y ajeno; no elimina nada.
4. **Respaldo de R2.** Guarda bytes y metadatos verificados; es idempotente y repara una copia dañada.
5. **Huella SHA-256.** Detecta un cambio de contenido con los mismos conteos y la misma secuencia.
6. **Limpieza: negativas.** Se niega sin cierre de sesiones, antes del plazo, con sesiones abiertas, con otro perfil activo o con parámetros inválidos.
7. **Cierre de sesiones.** Afecta solo a los usuarios de Visitas, con constancia; deja intacta la otra aplicación.
8. **Limpieza integral.** Todo queda en cero; se conservan contadores, auditoría, perfiles y secuencia; `produccion`; un cambio con el entorno anterior se rechaza; un perfil sintético no escribe.
9. **Eliminación en R2.** Se exige `--autorizado`; un fallo parcial se resuelve con un reintento; huérfano y ajeno quedan intactos; se detecta una reintroducción.
10. **Base de bytes.** Se calcula desde el inventario, y la verificación final da todo `t`.
11. **Recuperación.** Se niega si hay registros; R2 restaurado con metadatos y verificado por descarga; Supabase con huellas idénticas.

## 7. Riesgos residuales

- **Las pruebas no certifican Supabase ni Cloudflare reales.** Las órdenes `aws s3api` se ensayaron contra un simulador. Por eso cada paso se verifica, es repetible y empieza con un inventario.
- **Esquema de Auth.** `03_cerrar_sesiones.sql` exige que existan `auth.sessions` y `auth.refresh_tokens`, y se detiene si no.
- **Supabase Free.** No ofrece respaldos descargables automáticos. Recomendación: un `pg_dump` y un ZIP semanales.
- **Nombres heredados.** `casur-visitas-14-qa` y `…-originales-desarrollo` quedan como están. Es solo estético.
- **Soportes documentales.** Siguen siendo solo locales. La sincronización documental remota sigue desactivada.
