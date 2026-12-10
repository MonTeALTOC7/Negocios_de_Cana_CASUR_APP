# Medición de CPU del Worker Visitas en QA (guía para Work)

> Estado (1.5.3): **pendiente de medición real.** Este documento NO afirma que el Worker cumpla el límite de CPU del plan
> gratuito de Cloudflare. Las cifras locales de abajo vienen de Node, no de workerd, y solo sirven para orientarse.

## 1. Contexto

- **Referencia medida por Work (Worker vigente 1.5.1, antes de 1.5.2):** 654 invocaciones, 0 errores; CPU P50 1,653 ms,
  P99 12,549 ms, máximo 45,980 ms. La conciliación de 20 reservas usó unos 20 ms en una invocación.

- En la prueba real de Work, la conciliación con `limit=20` consumió unos **20 ms de CPU** en una sola invocación.
  Ese valor queda justo en el límite publicado para Workers Free (10 ms de CPU por invocación; Cloudflare tolera
  picos ocasionales, pero sin garantía).
- Cambios de la versión 1.5, todos aditivos y reversibles:
  1. **Lote por defecto de 5** en `POST /v1/admin/reconcile`. Antes era 20. El límite admitido sigue siendo de 1 a 20.
     El valor por defecto se puede ajustar con la variable `RECONCILE_DEFAULT_LIMIT`, sin desplegar código nuevo.
  2. La respuesta incluye `limit` y `more`. `more: true` indica que pueden quedar pendientes y conviene pedir otro lote.
  3. **Clave HMAC en caché por isolate.** Antes, cada firma importaba la clave de nuevo.
  4. CLI `infra/visitas/tools/conciliar-lotes.mjs`: encadena lotes pequeños con una pausa entre ellos y se detiene
     con `more: false`, al llegar al máximo o ante el primer error.
- Medición orientativa local (Node 22, no workerd): una firma HMAC cuesta unos 74 µs sin la caché y unos 42 µs con ella.
  **La firma no explica los 20 ms.** Lo más probable es que el CPU crezca con el número de subrequests por lote
  (HEAD a R2 más llamadas a Supabase) y con el parseo de JSON. Por eso lo que se espera que reduzca el CPU por
  invocación es **un lote más pequeño**. Hay que confirmarlo midiendo.

## 2. Requisitos

- Worker QA: `casur-visitas-14-qa`. Nunca el de producción.
- Un token de administrador de QA en la variable de entorno `VISITAS_ADMIN_TOKEN`. **No lo escribas en la línea de
  comandos, en archivos ni en capturas.**
- Wrangler con sesión iniciada en la cuenta QA (`npx wrangler login`).
- Datos sintéticos de QA. No uses datos operativos reales.

## 3. Procedimiento

### 3.1 Desplegar la versión candidata en QA

Despliega con la configuración QA que Work ya usa: un `wrangler.toml` local, creado a partir de `worker/wrangler.toml.example`,
que no está en el repositorio. Cambia solo el código del Worker y no toques otros recursos.

```bash
cd infra/visitas/worker && npx wrangler deploy
```

### 3.2 Preparar pendientes sintéticos

Necesitas entre 20 y 30 reservas de subida pendientes en QA, en una mezcla de dos tipos:

- Reservas con el objeto ya en R2: el Worker las registra.
- Reservas sin objeto: el Worker las libera.

La forma más sencilla es iniciar subidas desde la app QA y cortar la red antes del registro. También se pueden crear
con la suite de `tests/pendientes.test.mjs` adaptada a QA.

### 3.3 Medir con `wrangler tail`

En una terminal:

```bash
npx wrangler tail casur-visitas-14-qa --format json > tail-reconcile.jsonl
```

En otra terminal, ejecuta por separado cada configuración: lote de 20 (la referencia anterior), de 10, de 5 y de 3.

```bash
VISITAS_ADMIN_TOKEN="$TOKEN_QA" node infra/visitas/tools/conciliar-lotes.mjs https://casur-visitas-14-qa.tijerinomontealto.workers.dev 20 20 3000
```

```bash
VISITAS_ADMIN_TOKEN="$TOKEN_QA" node infra/visitas/tools/conciliar-lotes.mjs https://casur-visitas-14-qa.tijerinomontealto.workers.dev 5 30 1500
```

Repite con 10 y con 3. Entre configuraciones, vuelve a preparar los pendientes del punto 3.2.

Cada evento del tail trae `cpuTime` y `wallTime` (en ms) junto con la URL. Para extraerlos:

```bash
jq -r 'select(.event.request.url|test("/v1/admin/reconcile")) | [.eventTimestamp, .event.request.url, .cpuTime, .wallTime, .outcome] | @tsv' tail-reconcile.jsonl
```

Si tu versión de wrangler no expone `cpuTime` en el tail, ve al panel: **Workers & Pages → casur-visitas-14-qa →
Observability / Metrics → CPU time**, filtra por la ventana de la prueba y anota P50, P99 y el máximo.

### 3.4 Medir también las rutas frecuentes

Con la app QA haz unas 20 subidas de fotografías y unos 5 respaldos. Anota el `cpuTime` de las rutas reales del Worker
(corrección 1.5.2: la versión anterior de esta guía nombraba rutas que no existen):

- `PUT /v1/blobs/:sha` (verificación, reserva de cuota, R2 y registro en una sola petición)
- `HEAD /v1/blobs/:sha` y `GET /v1/blobs/:sha`
- `POST /v1/blobs/:sha/link` y `GET /v1/files/:sha`
- `POST /v1/changes` y `GET /v1/changes`
- `GET /v1/quota`

### 3.5 Documentos (1.5.2): fotos de 1, 3 y 5 MB y PDF representativos

Solo después de aplicar la propuesta SQL y con `ACCEPT_DOCUMENTS = "1"` en el Worker QA (`DOCUMENTOS_WORK.md` § 3–4).
Con el tail abierto, sube con un token de técnico de QA (en variable de entorno) fotos sintéticas de 1, 3 y 5 MB
(requiere `MAX_PHOTO_BYTES` ≥ 5 MB) y cada PDF de `tests/fixtures/pdf/`, más un PDF truncado (debe dar 422 sin reservar):

```bash
for f in infra/visitas/tests/fixtures/pdf/*.pdf; do h=$(sha256sum "$f" | cut -d' ' -f1); curl -s -o /dev/null -w "%{http_code} $f\n" -X PUT -H "Authorization: Bearer $VISITAS_TECNICO_TOKEN" -H "Content-Type: application/pdf" --data-binary @"$f" "$WORKER_QA/v1/blobs/$h"; done
```

```bash
jq -r 'select(.event.request.url|test("/v1/blobs/")) | [.event.request.method, .event.request.url, .cpuTime, .wallTime, .outcome] | @tsv' tail-documentos.jsonl
```

Referencia local reproducible (no es CPU de Cloudflare): `node infra/visitas/tools/medir-validacion-pdf.mjs`. En el
equipo de desarrollo (Node 22, 30 repeticiones, milisegundos de reloj):

| Caso | Bytes | p50 | p99 |
|---|---|---|---|
| validatePdf, tabla clásica (digital, escaneado, multipágina, incremental, linealizado) | 10–21 K | 0,03–0,12 | 0,16–0,68 |
| validatePdf, referencias comprimidas (FlateDecode) | 17 K | 0,30–0,69 | 0,68–1,46 |
| validatePdf, PDF generado de 1 MB / 2,5 MiB | 1 M / 2,6 M | 0,19 | 0,33–0,37 |
| rechazo: truncado / solo «%PDF-» | — | 0,005–0,013 | 0,01–0,08 |
| SHA-256 (ya existía en 1.5.1) de 1 / 3 / 5 MB | — | 0,8 / 2,1 / 3,3 | 3,3–4,6 |

Lectura: el costo de la validación **no crece con el tamaño** (lee la cola, las referencias y una muestra de objetos)
y es menor que el SHA-256 que el Worker ya calculaba. Un PDF inválido se rechaza antes del SHA-256, de la reserva y de
R2, así que cuesta menos que una carga válida. El costo dominante de `PUT` sigue siendo el SHA-256 del archivo
completo, proporcional al tamaño: una foto de 5 MB puede acercarse al límite de 10 ms en workerd y debe medirse.

### 3.6 Seguridad de archivos (1.5.3): costo adicional de la autorización

Qué agrega la r3 al trabajo del Worker (CPU propia; el tiempo de espera de la base **no** cuenta como CPU de Cloudflare):

| Ruta | Antes (1.5.2) | 1.5.3 | CPU adicional del Worker |
|---|---|---|---|
| `PUT` de archivo nuevo | SHA-256 + reserva + R2 + `register_blob` | igual | ninguna |
| `PUT` de archivo que ya existía | SHA-256 + reserva (`exists`) | + 1 RPC `claim_blob` (firma HMAC de ~100 bytes) | una firma HMAC y un `fetch`; despreciable frente al SHA-256 |
| `HEAD` | 1 RPC `authorize_read` | igual (lee `held` de la misma respuesta) | ninguna; sin consultas repetidas |
| `GET` / enlace / descarga | 1 RPC `authorize_read` | igual | ninguna |
| `/v1/changes` con fotos | `push` | igual (la verificación de posesión ocurre dentro de la base) | ninguna |
| Recuperación en otro equipo | HEAD 200 → sin PUT | si el usuario no posee la foto: HEAD 404 → `PUT` una vez (SHA-256 del archivo) → `claim_blob` | un SHA-256 por foto **no poseída** y solo la primera vez; el GET de descarga no cambia |

Costo en la **base** (lo paga Supabase, no el Worker), medido en aislamiento con
`node infra/visitas/tools/medir-autorizacion-archivos.mjs 2000` (PostgreSQL 16 local, 2 000 fotos, 300 llamadas, ms
de reloj incluyendo el viaje local):

| Llamada | Antes de r3 p50 / p99 | Con r3 p50 / p99 |
|---|---|---|
| `authorize_read` del autor | 0,5 / 0,9 | 0,6 / 0,9 |
| `authorize_read` del supervisor (lee, no posee) | **112 / 154** | 0,9 / 1,3 |
| `authorize_read` denegado (usuario ajeno) | **115 / 148** | 0,8 / 1,3 |
| `push` de una foto nueva | 1,1 / 2,0 | 1,2 / 2,5 |

Hallazgo: la política de lectura **vigente** recorre todas las fotos en cada lectura de quien no es el autor (la
subconsulta bajo la RLS de `records` no puede usar el índice por SHA), y crece con la cantidad de fotos. La r3 lo
resuelve con `visitas.file_ref_visible`, que busca por índice y aplica el mismo predicado de `records_read` (prueba de
paridad en `tests/archivos-seguridad.test.mjs`). Cifras locales: **no** prueban el comportamiento en Supabase ni el
cumplimiento del plan gratuito de Cloudflare; Work debe medir en QA (`wrangler tail` sobre `HEAD`, `GET`, `PUT` existente
y `/v1/changes`, con fotos de 1, 3 y 5 MB, como en § 3.5).

## 4. Qué registrar

| Ruta | Lote | n invocaciones | CPU P50 (ms) | CPU máx (ms) | Wall P50 (ms) | outcome ≠ ok |
|------|------|----------------|--------------|--------------|---------------|--------------|
| reconcile | 20 | | | | | |
| reconcile | 10 | | | | | |
| reconcile | 5 | | | | | |
| reconcile | 3 | | | | | |
| PUT foto 1 / 3 / 5 MB | — | | | | | |
| PUT PDF (cada fixture) | — | | | | | |
| PUT PDF truncado (422) | — | | | | | |
| changes / quota | — | | | | | |

## 5. Criterio de decisión

- Si el **máximo** con lote 5 queda por debajo de 10 ms y el P99 por debajo de 8 ms, deja `RECONCILE_DEFAULT_LIMIT=5`
  (o no lo definas) y usa la CLI de lotes sucesivos.
- Si con lote 5 sigue habiendo picos de 10 ms o más, prueba con 3. Si el CPU **no baja** al reducir el lote, el costo
  no está en el lote: avisa a Claude y adjunta el JSONL **sin tokens** para perfilar (posibles causas: parseo de
  respuestas de Supabase, tamaño de la consulta de pendientes).
- Si `PUT` de PDF válido supera en más de 1 ms (P50) al `PUT` de una foto de tamaño parecido, la validación cuesta más
  de lo previsto: avisa a Claude con el JSONL sin tokens.
- Si alguna ruta frecuente (`PUT /v1/blobs/:sha` o `/v1/changes`) supera 10 ms de forma sostenida, es un hallazgo **bloqueante para
  el plan Free** y hay que informarlo antes de liberar.
- No se contrata el plan de pago. Objetivo: US$0 mensuales.

## 6. Reversión

- Documentos: quitar `ACCEPT_DOCUMENTS` (los PDF se rechazan con 415 antes de leer el cuerpo, sin costo de validación).

- Sin desplegar: define `RECONCILE_DEFAULT_LIMIT=20` para recuperar el comportamiento anterior. El límite máximo
  sigue siendo 20.
- Los clientes anteriores siguen funcionando porque `limit` explícito se respeta. Los campos nuevos (`limit` y `more`)
  solo se agregan a la respuesta.
