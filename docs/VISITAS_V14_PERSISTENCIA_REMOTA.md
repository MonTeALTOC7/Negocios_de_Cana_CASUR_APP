# Visitas de Campo 1.4.0 — persistencia remota y consolidación operativa

Estado al 08-Dic-2026 (la sección 9 actualiza lo posterior al 02-Dic-2026: Supabase compartido, cuotas y alcance en servidor).

**Resumen.** Están listos y verificados en desarrollo, sobre una pila local completa:
- el esquema remoto (migración SQL, roles, asignaciones, RLS y RPC),
- el Worker (autenticación, sincronización, originales privados con SHA-256 y enlaces temporales),
- el cliente (sesión individual, indicador de pendientes, cierre seguro, cambio de usuario, entorno y reinstalación).

**No hay sincronización operativa.** No existe todavía un proyecto Supabase de Visitas, ni un bucket R2, ni un Worker
desplegado. Crearlos requiere autorizaciones que este entorno no tiene (sección 8).

> Las pruebas contra la pila local (PostgreSQL 16 real + API Supabase emulada + Worker en workerd + R2 local) **no
> certifican la sincronización en producción.**

## 1. Arquitectura final recomendada

```
 Teléfono (PWA)                     Cloudflare                              Supabase «Visitas» (proyecto propio)
 ───────────────                    ──────────                              ─────────────────────────────────────
 IndexedDB (operativo)   HTTPS      Worker visitas-api                      Auth (usuarios individuales)
  · registros + cola  ───────────►   · verifica el JWT del usuario  ──RPC──► Postgres: esquema visitas (privado)
  · originales + miniaturas          · reenvía el token del usuario          · RLS por rol y asignación
  · etiquetas generadas aquí         · nunca usa service_role                visitas_api (único expuesto)
  · respaldo ZIP                     · SHA-256 de cada original              · push / pull / me / register_blob
                                     · R2 privado ─► originales/xx/sha256
                                     · enlaces firmados ≤ 10 min
```

| Capa | Decisión | Por qué |
|---|---|---|
| Datos estructurados y autenticación | Proyecto Supabase **nuevo y exclusivo de Visitas** (`desarrollo` primero; `produccion` después) | Aísla Visitas del Supabase productivo de Riego e Inventario. Postgres con RLS verificable y Auth con usuarios individuales |
| Fotografías originales | **Cloudflare R2 privado** (sin acceso público), clave `originales/{sha[0:2]}/{sha256}` | No usa Supabase para fotos, sin costo de salida, integridad por contenido (la clave es el SHA-256) |
| API segura | **Cloudflare Worker** `visitas-api` | Único punto de entrada. Verifica identidad, aplica la RLS con el token del propio usuario, calcula el SHA-256, firma el registro del original y emite enlaces temporales |
| Dispositivo | IndexedDB offline-first con la cola existente | Ya probado en 1.3. Ahora con sesión renovable, entorno y cierre seguro |
| Etiquetas | Se generan en el teléfono a partir del original | El servidor guarda solo el original verificable |
| Respaldo | ZIP local verificable, se mantiene | Respaldo independiente del servidor |
| OneDrive, SharePoint, Entra ID | **No son necesarios** | El ZIP sigue pudiendo guardarse en OneDrive a mano, sin integración |

Componentes en el repositorio (ninguno se publica en la PWA: `infra/` está excluido del manifiesto de recursos):

| Ruta | Contenido |
|---|---|
| `infra/visitas/supabase/migrations/20261202000100_visitas_schema.sql` | Esquema, roles, asignaciones, RLS, disparador de integridad y API (`visitas_api`) |
| `infra/visitas/worker/src/index.js` y `wrangler.toml.example` | Worker y configuración sin secretos |
| `infra/visitas/dev/*` | Pila local de desarrollo: PostgreSQL efímero, emulador de Supabase (Auth y RPC) y Miniflare con R2 local |
| `infra/visitas/tests/*.test.mjs` | Matriz RLS (10) y Worker en HS256 y ES256 (10) |
| `modules/visitas/js/sync.js` | Motor de sincronización del cliente |
| `tools/qa-visitas-remoto.cjs` | QA de punta a punta en navegador (16 casos) |
| `tools/visitas-auditoria-fragmentos-gis.mjs` | Auditoría de fragmentos GIS sobre los archivos reales |

## 2. Inventario de infraestructura y permisos (verificado en este entorno)

| Recurso | Situación verificada | Consecuencia |
|---|---|---|
| Supabase de Riego e Inventario | Productivo y compartido. Su referencia está en el código de esos módulos | **No se tocó.** El Worker de ejemplo advierte que no debe apuntar a él |
| Proyecto Supabase para Visitas | No existe | Debe crearlo un administrador de la organización de Supabase de CASUR |
| Credenciales de Supabase o Cloudflare en este entorno | No hay (no hay variables, archivos ni secretos utilizables) | No se puede crear ni desplegar nada desde aquí |
| Secretos de GitHub del repositorio | La API de secretos, variables y entornos responde 403 a esta sesión | No se pueden leer ni usar |
| Cloudflare | Hay una cuenta con Pages (`casur-maestro-ux-review`) cuyas credenciales están solo como secretos de GitHub Actions para las previews | No hay Workers, R2 ni D1 para Visitas. Habilitar R2 exige completar el alta de la suscripción R2 (medio de pago), aun dentro del nivel gratuito |
| GitHub Pages y Cloudflare Pages | Alojamiento estático | No sirven como backend |
| Herramientas locales | PostgreSQL 16, Node 22, Miniflare 4 (workerd) y Chromium | Permitieron verificar todo en local |

## 3. Costos estimados por volumen de fotos

Precios publicados por los proveedores, en USD, consultados para esta entrega. **Verificar al contratar.**

| Servicio | Gratis | Pago |
|---|---|---|
| R2 | 10 GB-mes, 1 M operaciones A y 10 M operaciones B por mes. Salida gratis | $0.015 por GB-mes · A: $4.50 por millón · B: $0.36 por millón |
| Workers | 100 000 solicitudes por día; 10 ms de CPU por solicitud | $5 al mes: 10 M solicitudes (luego $0.30 por millón) y 30 M ms de CPU (luego $0.02 por millón) |
| Supabase | 500 MB de base, 50 000 usuarios activos al mes, 2 proyectos activos. **Se pausa tras 1 semana sin uso** | Pro desde $25 al mes por organización (incluye $10 de cómputo). Cada proyecto adicional Micro cuesta ~$10 al mes |

Supuestos de cálculo:
- 3 MB por original.
- 22 días hábiles al mes.
- Las fotos se conservan (el almacenamiento se acumula).
- ~1 operación A por foto (PUT). HEAD y GET son operaciones B.

| Escenario | Fotos por mes | GB nuevos por mes | Acumulado a 12 meses | R2 en el mes 12 | Operaciones R2 |
|---|---|---|---|---|---|
| Piloto: 5 técnicos × 15 fotos/día | 1 650 | ≈ 5 GB | ≈ 59 GB | ≈ $0.74 | Muy por debajo de lo gratuito |
| Operación: 10 técnicos × 15 fotos/día | 3 300 | ≈ 10 GB | ≈ 119 GB | ≈ $1.63 | Muy por debajo de lo gratuito |
| Intensivo: 20 técnicos × 30 fotos/día | 13 200 | ≈ 40 GB | ≈ 475 GB | ≈ $6.98 | Muy por debajo de lo gratuito |

**Solicitudes al Worker.** Un dispositivo abierto 8 h sincroniza cerca de 500 veces al día. Con 20 dispositivos son
unas 10 000 solicitudes diarias, dentro del nivel gratuito.

**Riesgo del plan gratuito.** El SHA-256 de un original de 3 MB dentro del Worker puede superar los 10 ms de CPU, y
eso hay que medirlo en el despliegue de desarrollo. Para producción se recomienda Workers Paid ($5 al mes).

**Base de datos.** Un registro ocupa unos 2–5 KB. 10 técnicos generan ≈ 80 000 registros al año, que con índices son
≈ 0,4 GB:
- cabe en el plan gratuito durante el desarrollo;
- en producción conviene Pro, por las copias de seguridad diarias y porque el proyecto no se pausa.

**Total mensual estimado:**

| Etapa | Costo | Condiciones |
|---|---|---|
| Desarrollo | $0 | Proyecto gratuito sujeto a pausa por inactividad. Workers y R2 gratuitos, pero R2 exige el alta de la suscripción |
| Producción | ≈ $15–37 | Workers Paid $5 + R2 $0–7 + Supabase +$10 si la organización ya es Pro, o $25 si hay que contratar Pro |

## 4. Migraciones y adaptadores

**Migración SQL** (`infra/visitas/supabase/migrations/20261202000100_visitas_schema.sql`). Es aditiva: crea solo los
esquemas `visitas` y `visitas_api` y no modifica nada existente.

Tablas:

| Tabla | Contenido |
|---|---|
| `profiles` | Rol `admin`, `supervisor` o `tecnico`, y si el perfil está activo |
| `assignments` | Asignaciones por `productor`, `finca` o `zona` |
| `records` | Un registro por elemento. `store` es `visits`, `findings`, `followups` o `photos`; además `rev`, `data` jsonb, `owner_id`, `environment`, `seq` y `deleted` |
| `blobs` | Originales verificados por el Worker |
| `audit` | Registro de cambios |
| `settings` | `environment` y `blob_secret`. Sin acceso para los usuarios |

Disparador de integridad:
- El dueño, el tipo y el id son inmutables.
- El entorno lo fija el servidor.
- Productor, zona, suerte y borrado se derivan de los datos.
- Cada registro admite como máximo 64 KB.
- Una foto exige un original registrado.

API, con funciones `SECURITY INVOKER` (la RLS aplica siempre):

| Función | Qué hace |
|---|---|
| `push` | Lote de hasta 200 cambios, idempotente, con conflictos por `baseRev` y bloqueo para que el orden de `seq` sea el de confirmación |
| `pull` | Lectura incremental por cursor |
| `me` | Perfil y asignaciones del usuario |
| `register_blob` | Registro de un original, con firma HMAC del Worker válida 10 minutos y atada al usuario |
| `can_read_blob` | Si el usuario puede leer un original |
| `admin_set_profile`, `admin_set_assignments` | Administración, solo para el rol `admin` |

**Adaptador del servidor.** `infra/visitas/worker/src/index.js`:
- Rutas `/auth/login`, `/auth/refresh`, `/auth/logout`, `/v1/changes` (POST y GET), `/v1/blobs/{sha}` (HEAD, PUT y
  GET), `/v1/blobs/{sha}/link` y `/v1/files/{sha}`.
- Verifica el JWT con HS256 (secreto) o con ES256/RS256 (JWKS del proyecto).

**Adaptador del cliente.** `modules/visitas/js/sync.js` usa el mismo protocolo, sin cambios en la cola ni en el modelo:
- Renovación automática de la sesión, con un único intento a la vez y tolerante a varias pestañas.
- Marca `env` en cada registro enviado.
- Cierre de sesión seguro (sección 5).
- Bloqueo del cambio de usuario.
- Descarga de originales por tandas, verificada por SHA-256 y con miniatura regenerada.

## 5. Matriz de seguridad

Columnas: Ad = administrador, Sup = supervisor, Téc = técnico, An = anónimo o perfil inactivo.

| Acción | Ad | Sup | Téc | An | Lo impone |
|---|---|---|---|---|---|
| Leer registros | Todos | Su zona | Los propios y los de sus productores o fincas | ✗ | RLS `records_read` |
| Crear registros | Sí | En su zona | En sus asignaciones; un borrador sin productor solo lo ve su dueño | ✗ | RLS `records_insert` |
| Modificar registros | Sí | En su zona; el dueño se conserva | Los propios dentro de sus asignaciones | ✗ | RLS `records_update` y disparador |
| Cambiar dueño, tipo, id o entorno | ✗ | ✗ | ✗ | ✗ | Disparador `records_guard` y validación de `env` |
| Subir un original | Sí | Sí | Sí | ✗ | Worker: JWT, tipo `image/*`, ≤ 25 MB y SHA-256 exacto (si no coincide, 422) |
| Registrar un original sin pasar por el Worker | ✗ | ✗ | ✗ | ✗ | HMAC con un secreto que solo conocen el Worker y la base (vence en 10 min y está atado al usuario) |
| Leer o descargar un original | Todos | Si ve un registro que lo usa | Los suyos y los de registros visibles | ✗ | `can_read_blob` bajo la RLS |
| Enlace temporal | Igual que la lectura | | | ✗ | HMAC con vencimiento ≤ 600 s; alterado o vencido → 403 |
| Leer la configuración o los secretos | ✗ | ✗ | ✗ | ✗ | Sin permisos sobre `visitas.settings` |
| Administrar perfiles y asignaciones | Sí | ✗ | ✗ | ✗ | `admin_set_*` comprueba el rol |
| Llamar a la API desde otro origen | — | — | — | — | CORS con lista de orígenes permitidos |

Reglas adicionales:
- El cliente no decide permisos: muestra lo que el servidor acepta o rechaza.
- No hay claves administrativas en la PWA, en el Service Worker ni en GitHub: el Worker usa la clave *publishable* y el
  token del usuario.
- **Cierre de sesión:**
  - borra del teléfono los registros, fotos, respaldos, la cola y la configuración personal del técnico, en una sola
    transacción;
  - solo procede si el servidor ya confirmó todo y no hay formularios sin guardar;
  - revoca los tokens de renovación de la sesión.
- **Cambio de usuario:** otro usuario no puede iniciar sesión mientras el teléfono conserve datos de otro técnico o de
  otro entorno.
- **Entornos:** cada registro lleva `env` y el servidor rechaza los de otro entorno. La PWA muestra una franja visible
  «Entorno de DESARROLLO · registros de prueba, no operativos».

Límites conocidos:
- Un token de acceso ya emitido sigue siendo válido hasta su vencimiento, igual que en Supabase. Se recomienda
  configurar el vencimiento del JWT en 900 s.
- IndexedDB no está cifrado por la aplicación: la protección del teléfono depende del bloqueo de pantalla.
- Un registro fuera de las asignaciones queda «Con error» y **bloquea el cierre de sesión** hasta que el administrador
  ajuste la asignación o el registro se retire. Así no se pierde.

## 6. Pruebas verificables

| Prueba | Resultado | Comando |
|---|---|---|
| Matriz RLS sobre PostgreSQL 16 real con la migración real | **10/10** | `npm test --prefix infra/visitas` |
| Worker real (workerd) en HS256 y ES256/JWKS: credenciales, perfil inactivo, token falso o vencido, renovación con rotación, cierre de sesión, RLS, carga parcial (422), tipo (415), tamaño (413), R2 privado, enlaces firmados y CORS | **10/10** (mismo comando, 20 en total) | `npm test --prefix infra/visitas` |
| QA de punta a punta en navegador contra la pila local | **16/16** | `node tools/qa-visitas-remoto.cjs http://127.0.0.1:4590/Negocios_de_Cana_CASUR_APP/ OUT` |
| Auditoría de fragmentos GIS sobre los archivos reales | **OK** | `node tools/visitas-auditoria-fragmentos-gis.mjs OUT.json` |
| Regresiones: `qa-visitas` 27/27 · `qa-visitas-migracion` 8/8 · `qa-visitas-evidencias` 6/6 · `qa-visitas-sync` 10/10 · `qa-visitas-update` 6/6 · `qa-maestro-central` 10/10 · `qa-produccion-publicada` 18/18 · `qa-update-162-170` | **PASS** | — |
| Release Gate local | **OK** | `bash tools/release-gate-local.sh origin/main` |

**Las 10 validaciones del pedido** (`tools/qa-visitas-remoto.cjs`):

| N.º | Validación | Qué se comprobó |
|---|---|---|
| 1 | Hallazgo independiente sin conexión | Queda en el teléfono, no crea una visita y el indicador lo muestra pendiente |
| 2 | Fotos etiquetadas | Original con SHA-256 y etiqueta generada localmente, sin conexión |
| 3 | Sincronización al reconectar | Automática. Los datos quedan en PostgreSQL con `env=desarrollo` y el original en R2 |
| 4 | Otro dispositivo | Recibe los mismos registros |
| 5 | Descarga de originales | SHA-256 idéntico en el dispositivo y en el enlace temporal |
| 6 | Carga interrumpida | Con cuerpo incompleto (422) y con corte de red: se reintenta. No se marca ni se registra antes de tiempo |
| 7 | Sin duplicados | Reenvíos completos desde dos dispositivos: los registros, la auditoría y R2 no cambian |
| 8 | Conflicto | Se detecta, se muestra en el indicador y en Datos, y el técnico decide |
| 9 | Acceso no autorizado | Otro técnico no recibe registros ajenos. Un cambio forjado da `forbidden` y un original ajeno, 404. Un registro fuera de las asignaciones queda «Con error» visible y el supervisor de la zona sí lo ve |
| 10 | Reinstalación | Un dispositivo limpio recupera los registros y los originales verificados |

Casos adicionales:
- Renovación de la sesión vencida.
- Bloqueo del cambio de usuario.
- Cierre de sesión con pendientes (rechazado) y sin pendientes (borrado).
- La aplicación se cierra después de que el servidor confirmó y antes de procesar la respuesta: no se pierde ni se
  duplica.
- Edición mientras el registro viaja: se envía la versión nueva.

**Auditoría GIS** (`docs/evidencias-visitas-v14/auditoria-fragmentos-gis.json`):

| Comprobación | Resultado |
|---|---|
| Suertes fusionadas / manifiesto | 1047 / 1047 |
| Partes poligonales / fragmentos del manifiesto | 8242 / 8242 |
| Suertes con varios fragmentos | 902 |
| Diferencia de área | 0 |
| Suertes mezcladas entre zonas | 0 |
| Partes perdidas o duplicadas | 0 |
| SHA-256 de las zonas | Verificado |

Se corrigió `fragmentCount` de la fusión: contaba entidades y ahora cuenta partes. Ninguna vista lo usaba.

**Corrección del QA existente.** `page.waitForFunction` de Playwright **no espera promesas**: un predicado `async` que
devuelve `false` se cumple igual (comprobado: resuelve en 77 ms). En `tools/qa-visitas-sync.cjs` la espera de «se
envía al recuperar la conexión» pasaba sin comprobar nada. Se reemplazó por un sondeo real, y la QA nueva usa una
espera explícita (`until`).

Se auditaron todos los `waitForFunction` de `tools/`: había 6 predicados que devuelven promesas en 3 QA más. Todos se
reemplazaron por `waitAsync`, un sondeo que tolera la recarga de la página durante una actualización y limita cada
intento.

| QA | Resultado con espera real |
|---|---|
| `qa-visitas-update` (2) | 6/6 |
| `qa-bundle-consecutive-release` (2) | 2/2 etapas PASS |
| `qa-c2-updates` (2) | Corregida, pero **no ejecutable sobre el árbol actual** |

`qa-c2-updates` es la QA histórica de la publicación C2/C4. Fija el aforo `2026.10.25-aforo.1101` y sus totales
oficiales, y ya falla antes de la sección corregida, también en su versión original. Para ejecutarla habría que
actualizar sus expectativas a la generación vigente.

Evidencias: `docs/evidencias-visitas-v14/` (capturas en 412 px y resultados JSON).

## 7. Estado de cada función

| Función | Estado |
|---|---|
| Registro rápido: foto → finca y suerte → comentario o hallazgo → etiqueta → guardar → compartir | **Operativo** en el teléfono, sin cambios de flujo. No crea visitas automáticamente |
| Visitas formales, catálogo, mapa, etiquetas y respaldo ZIP | **Operativo** y sin regresiones |
| Indicador compacto de pendientes (registros y fotos), sincronización manual y automática | **Implementado y verificado** contra la pila local. Solo aparece con una sesión |
| Sesión individual, renovación y cierre seguro | **Verificado** contra el emulador de Supabase Auth. Sin usuarios reales |
| Esquema, RLS y API | **Verificado** en PostgreSQL 16 local. **No aplicado** en ningún Supabase |
| Worker y R2 privado | **Verificado** en workerd y R2 locales. **No desplegado**; el bucket no existe |
| Sincronización entre dispositivos reales | **No operativa** hasta aprovisionar (sección 8) |
| Producción | **No preparada.** Requiere su propio proyecto, bucket, Worker, usuarios y autorización expresa |

## 8. Autorizaciones exactas pendientes (por qué y quién)

| N.º | Acción | Por qué requiere autorización | Quién |
|---|---|---|---|
| 1 | Crear el proyecto Supabase **`casur-visitas-desarrollo`**, separado del de Riego e Inventario, en plan gratuito | Crea un recurso nuevo en la organización de Supabase de CASUR. Hay que confirmar que quede cupo de proyectos gratuitos o decidir el plan | Administrador de la organización de Supabase |
| 2 | Aplicar la migración, exponer **solo** el esquema `visitas_api` en la API, cargar `visitas.settings` (`environment=desarrollo` y un `blob_secret` aleatorio que no se guarda en Git) y fijar el vencimiento del JWT | Cambia la configuración del proyecto nuevo | Administrador del proyecto, o este entorno si recibe credenciales de **ese** proyecto |
| 3 | Habilitar R2 en la cuenta de Cloudflare y crear el bucket privado **`casur-visitas-originales-desarrollo`** | Habilitar R2 exige el alta de la suscripción con medio de pago, aunque se use el nivel gratuito | Titular de la cuenta de Cloudflare |
| 4 | Desplegar el Worker **`visitas-api-desarrollo`** con sus 4 secretos y `ALLOWED_ORIGINS` (origen de la preview) | Requiere un token de API de Cloudflare con permisos de Workers y R2, que este entorno no tiene | Titular de la cuenta, o una credencial delegada con ese alcance |
| 5 | Dar de alta a los usuarios de prueba y sus asignaciones | Son datos personales. No van a GitHub | Administración de CASUR (rol `admin` en Visitas) |
| 6 | Producción: proyecto, bucket y Worker propios, Workers Paid, política de retención de fotos, copias de seguridad y aprobación | Costo recurrente y datos operativos reales | Propietario |

Con 1 a 5, en este entorno se puede ejecutar la QA de punta a punta contra el despliegue real de desarrollo. Basta
cambiar el servidor en «Datos → Sincronización». La guía paso a paso está en `infra/visitas/README.md`.

## 9. Actualización del 08-Dic-2026: Supabase compartido, Worker endurecido y cuotas

El informe de infraestructura del 07-Dic-2026 confirmó que existen el proyecto Supabase `fbatjsbdybliradxjhdm` (compartido, plan
Free), el bucket R2 privado `casur-visitas-originales-desarrollo` y un Worker de desarrollo con configuración parcial. Esta
sección sustituye a la 8 para el entorno de desarrollo; **nada de lo de abajo se aplicó todavía en esos servicios**: queda
preparado y probado en local para que lo verifique y despliegue quien tiene acceso (guía: `infra/visitas/ENTREGA_DESPLIEGUE.md`).

### 9.1 Migración aditiva para el proyecto compartido

- Dos migraciones: `20261202000100_visitas_schema.sql` (revisada) y `20261208000100_visitas_cuotas.sql`. Crean solo `visitas` y
  `visitas_api`; abortan sin cambios si esos esquemas existen o falta `pgcrypto`. No hay clave foránea hacia `auth.users`.
- Reversión probada: `supabase/rollback/*_down.sql`. Si hay datos exige confirmación explícita.
- **Prueba de no afectación** (`tests/migracion.test.mjs`): instantánea del catálogo de PostgreSQL con objetos sintéticos de Riego e
  Inventario, idéntica antes y después de aplicar, y tras revertir.
- Falla cerrado: sin `environment` y sin `blob_secret` (≥ 32 caracteres) no hay escrituras ni registros de originales. El defecto
  anterior (firma evaluada a NULL si faltaba el secreto) está corregido y probado.

### 9.2 Identidad y alcance en el servidor

- Catálogo del Maestro en la base (`catalog_haciendas`, `catalog_suertes`), generado de la generación publicada (100 haciendas, 1053 suertes).
- La **zona** de cada registro la fija el servidor desde el catálogo; la que declara el cliente se ignora. Un productor fuera del
  catálogo o una suerte que no corresponde al productor se rechazan. Las asignaciones (productor, finca, zona y ahora **suerte**)
  se validan contra el catálogo. Siempre queda al menos un administrador activo.
- Una cuenta de Auth de otra aplicación sin perfil de Visitas recibe 403 en todas las rutas.

### 9.3 Worker

Orden obligatorio antes de tocar R2: token (firma, emisor, audiencia, vigencia, sesión) → sesión vigente en Auth (el cierre de
sesión invalida el token) → perfil activo → cuerpo leído con tope aunque no haya `Content-Length` → tipo y bytes iniciales →
SHA-256 → reserva atómica de cuota → PUT en R2 → registro con firma `sha:tamaño:tipo:usuario:instante`. HEAD se resuelve en la
base. Enlaces: vigencia ≤ 10 min, usuario con formato válido, firma comparada en tiempo constante. `/health` informa qué falta
configurar; con configuración incompleta responde 503 y no toca R2.

### 9.4 Cuotas (todo en la base, atómico, antes de escribir)

| Concepto | Regla |
|---|---|
| Bytes de originales | base del inventario previo + originales registrados + reservas vigentes (15 min). GB decimales |
| 6 GB / 7 GB | niveles **aviso** y **alerta**, visibles en `GET /v1/quota`, en la respuesta de la carga y en «Datos → Sincronización» |
| 8 GB | **bloqueo preventivo:** una carga que haría superarlos responde 507 y no escribe; las fotos confirmadas se conservan |
| Operaciones clase A (escrituras) | tope mensual UTC de Visitas: 300 000 (30 % de la cuota gratuita de la cuenta), contado antes del PUT |
| Operaciones clase B (lecturas) | tope mensual: 3 000 000, contado antes de cada lectura o enlace; HEAD no cuesta (se responde desde la base) |
| Si la cuota no se puede verificar | 503 y no se escribe |
| Concurrencia | un bloqueo de fila única serializa reservas y cargos; misma foto reservada varias veces cuenta una vez |

Valores ajustables solo por un administrador (`visitas_api.admin_set_quota`, con auditoría). El cliente muestra los avisos, guarda la
foto en el teléfono cuando el servidor está lleno o sin cupo y espacia el reintento (1 h) sin bloquear la sincronización de datos.

### 9.5 Pruebas añadidas (locales; no certifican producción)

| Suite | Resultado |
|---|---|
| `rls.test.mjs` (matriz de seguridad, alcance por catálogo, asignaciones, firma con tipo/tamaño/reserva) | 12/12 |
| `cuotas.test.mjs` (6/7/8 GB, límites exactos, concurrencia 10→2, clase A y B, período mensual, reservas, perfil activo) | 11/11 |
| `migracion.test.mjs` (no afectación y reversión sobre proyecto compartido simulado, preflight, falla cerrado, plantillas, generador) | 8/8 |
| `worker.test.mjs` ×2 firmas (HS256 y ES256), con R2 espía que demuestra qué llamadas se hacen y cuáles no | 26/26 |
| QA de punta a punta en Chromium contra la pila local, con una comprobación nueva de cuota llena y recuperación | 17/17 |

### 9.6 Pendiente (requiere acceso a los servicios reales)

1. Aplicar migraciones, exponer `visitas_api` conservando la lista, cargar configuración, catálogo y perfil (guía, paso 4).
2. Desplegar el Worker con binding `PHOTOS` y los tres secretos, y verificar su hash.
3. Aceptación real (guía, sección 4), en especial la revocación de sesión contra GoTrue real, los contadores de Cloudflare y la CPU del Worker gratuito.
4. Regla de limitación de peticiones en Cloudflare y el resto de los riesgos de la sección 6 de la guía.

## 10. Actualización del 09-Dic-2026 (backend 1.4.1): originales pendientes de registro

Corrige el defecto que infraestructura reprodujo el 07-Dic-2026 (fallo de `register_blob` después de un `PHOTOS.put` exitoso) y
una segunda vía con el mismo efecto: el vencimiento de 15 minutos de la reserva. **Solo backend** (migración aditiva y Worker): la
PWA, su interfaz y su cliente de sincronización no cambian, y la versión de módulo sigue siendo Visitas 1.4.0.

- Migración `20261209000100_visitas_cuota_pendientes.sql`, con reversión probada idéntica a la migración de cuotas.
- Toda reserva sin registrar cuenta para 6/7/8 GB, vencida o no. El vencimiento solo la marca como estancada (`GET /v1/quota` → `pending`).
- El Worker ya no libera reservas: `502 R2` / `503 REGISTER_PENDING` con `pending: true`; el cliente existente ya reintenta.
- Reintento idempotente: misma reserva, sin bytes duplicados, una operación A por cada PUT real; registro idempotente y concurrente.
- Conciliación del administrador: `POST /v1/admin/reconcile` (HEAD cobrado como clase B antes de hacerlo; presente e íntegro → registro;
  ausente → liberación; diferencia → sigue pendiente). Nunca borra objetos de R2.
- Tope de 20 reservas pendientes por usuario (`pending_max_per_user`).
- Pruebas: `tests/pendientes.test.mjs` (18), más los ajustes intencionales en `cuotas.test.mjs`, `rls.test.mjs` y `migracion.test.mjs`.
  Total del backend: 75/75. QA de punta a punta en Chromium sin cambios: 17/17.
- Guía para infraestructura: `infra/visitas/ENTREGA_DESPLIEGUE.md`, sección 0 y pasos 1, 3, 8, 9, aceptación 10 y reversión.
