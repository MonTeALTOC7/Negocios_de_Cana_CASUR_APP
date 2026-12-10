# Medición de CPU del Worker Visitas en QA (guía para Work)

> Estado (1.5.4): **pendiente de medición real del Worker 1.5.4.** Este documento NO afirma que el Worker cumpla el límite
> de CPU del plan gratuito de Cloudflare. Work midió 1.5.3 en QA: el `PUT` de fotos de 1, 3 y 5 MB usó 11, 19 y 35 ms.
> La 1.5.4 (§ 3.7) envía el cuerpo de las imágenes nuevas en flujo a R2, que verifica el SHA-256. En local reduce entre
> 31 y 58 % el CPU de cargas de 1 a 10 MB. Las cifras locales sirven para elegir, no para certificar.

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

### 3.7 Carga de archivos (1.5.4): `PUT /v1/blobs/:sha` bajo Workers Free

**Medición real de Work con el Worker 1.5.3 en QA** (una muestra por caso, PNG): PUT de 1 MB 11 ms, de 3 MB 19 ms y de
5 MB 35 ms; reintento idempotente de 1 MB 7 ms; HEAD 1 ms; GET 1–2 ms; push 1 ms; pull 2 ms; enlace 1 ms; conciliación
de 5 en 6 ms y de 3 en 4 ms. El PUT es la única ruta que supera el límite nominal de 10 ms, y crece unos 6 ms por MB.

**Causa (perfil en workerd, `tools/perfilar-carga.mjs`).** En 1.5.3 los bytes del archivo **pasaban por JavaScript**
tres veces:

1. `readCapped` lee el cuerpo trozo a trozo en un bucle JS y copia cada trozo a un búfer.
2. `crypto.subtle.digest` calcula el SHA-256 del archivo completo dentro del aislamiento (unos 2 ms por MB en local).
3. `PHOTOS.put(bytes)` vuelve a copiar el búfer a la subpetición de R2.

Las tres crecen con el tamaño. En local, 1.5.3 mostró unos 7 ms por MB, la misma pendiente que midió Work en QA (unos
6 ms por MB entre 1 y 5 MB). Esa coincidencia valida la pendiente local, aunque no los valores absolutos.

**Alternativas evaluadas**

| | Qué hace | Resultado |
|---|---|---|
| A1 | `arrayBuffer()` en vez del bucle de lectura; SHA en el Worker | reduce el costo de lectura; el SHA-256 sigue en el Worker (~2 ms/MB) |
| A2 | `crypto.DigestStream` (SHA en flujo) | **más lento** que A1: 7,8 ms a 1 MB y 27,5 ms a 5 MB en local, porque el flujo pasa por JS. Descartada |
| **A3 (elegida)** | **flujo directo a R2 con verificación SHA-256 del lado de R2** | el cuerpo no entra a JS en una carga nueva; la pendiente baja a ~2,2 ms/MB en local |
| B | carga directa del navegador a R2 con URL prefirmada (S3) | solo si A no alcanza en QA real; descrita abajo, **no implementada** |

**Qué hace 1.5.4, ruta en flujo.** Aplica a imagen nueva con `Content-Length`. Es el caso normal, porque el cliente
envía un `Blob` y el navegador fija la longitud.

1. Valida tipo, perfil y longitud declarada como antes. Si supera el máximo responde 413 **antes** de reservar.
2. Lee solo los primeros 16 bytes para la verificación de tipo real; si no coinciden, 415 sin reservar.
3. Reserva cuota (`reserve_upload`) **antes** de escribir.
4. Envía el cuerpo a R2 por un `FixedLengthStream` del tamaño declarado, con la opción `sha256`. **R2 calcula el SHA-256
   de lo que recibe y rechaza la escritura si no coincide** (error 10037 → 422 `SHA`). Un cuerpo más corto o más largo que
   el declarado aborta el flujo y no queda objeto.
5. Exige que el objeto que devuelve R2 tenga el tamaño exacto y declare ese SHA-256. Si no, falla cerrado con 502 y la
   reserva queda para la conciliación.
6. Solo entonces firma (HMAC) y llama a `register_blob`. La posesión (`blob_grants`, `carga`) se emite **después** de
   que R2 verificó los bytes.

Nota de integridad: la 1.5.3 **ya** enviaba la opción `sha256` a R2, y además calculaba el SHA-256 en el Worker. Así que
la 1.5.4 no agrega una confianza nueva: quita la verificación duplicada del Worker en las cargas nuevas y deja la de R2,
que ocurre en el servidor sobre los bytes recibidos. Nunca se usa un SHA enviado por el cliente sin comprobar los bytes.
Que R2 rechace de verdad en producción se comprueba en QA con `--probar-alterado` (paso 3 del protocolo).

**Rutas que siguen en memoria** (SHA calculado en el Worker, igual que 1.5.3):

- PDF, porque `validatePdf` necesita el archivo completo.
- Cuerpo sin `Content-Length` (fragmentado), con tope de lectura.
- Deduplicación. Si el objeto ya existe, el Worker **debe** comprobar los bytes para acreditar la posesión: los lee a
  través de un `FixedLengthStream`, calcula el SHA-256 y llama a `claim_blob`. No se escribe nada en R2.

La cabecera de respuesta `X-Visitas-Carga` dice qué ruta se usó: `flujo`, `flujo-existente`, `memoria` o
`memoria-existente`. Sirve para que Work confirme que las fotos de la app real van por `flujo`.

**Comparación local, antes y después.** Perfilador V8 por el inspector de workerd, muestreo cada 50 µs, CPU del
aislamiento sin tiempo de espera. Son 9 repeticiones × 2 rondas alternadas por versión, con R2 externo simulado fuera del
hilo del Worker. Las cifras son mediana (p50) de CPU en ms. **El valor absoluto local tiene un piso de ~11 ms que en
Cloudflare es de ~1–3 ms (HEAD real: 1 ms)**, así que estas cifras **no** son CPU de Cloudflare; sirven para comparar.

| Archivo | Nuevo 1.5.3 | Nuevo 1.5.4 | Cambio | Duplicado 1.5.3 | Duplicado 1.5.4 |
|---|---|---|---|---|---|
| JPEG 250 KB | 13,1 | 12,2 | −7 % | 8,2 | 8,2 |
| JPEG 500 KB | 14,6 | 12,2 | −16 % | 10,0 | 8,6 |
| JPEG 1 MB | 18,7 | 12,9 | −31 % | 12,1 | 9,2 |
| JPEG 2 MB | 28,3 | 15,1 | −47 % | 18,0 | 13,0 |
| JPEG 3 MB | 32,1 | 17,8 | −44 % | 21,7 | 14,9 |
| JPEG 5 MB | 46,8 | 21,8 | −53 % | 31,3 | 20,5 |
| JPEG 10 MB | 81,4 | 37,0 | −55 % | 54,3 | 30,8 |
| PNG 1 MB | 17,2 | 11,9 | −31 % | 11,5 | 8,4 |
| PNG 3 MB | 33,7 | 16,8 | −50 % | 24,4 | 13,9 |
| PNG 5 MB | 44,0 | 20,6 | −53 % | 30,2 | 22,2 |
| PNG 10 MB | 76,1 | 32,3 | −58 % | 52,6 | 27,8 |
| PDF fixtures (10–21 KB) | 12,0–13,8 | 10,7–12,3 | −6 a −17 % | 8,2–8,9 | 6,4–8,0 |
| PDF 1 MB | 18,8 | 15,6 | −17 % | 11,4 | 9,1 |
| PDF 2,5 MiB | 27,3 | 24,0 | −12 % | 18,2 | 12,6 |

Calibración con socket directo al Worker (`--directo`, sin el Worker de entrada de Miniflare; JPEG, 5 repeticiones;
p50 de carga nueva): 250 KB 10,6; 1 MB 10,1; 3 MB 17,0; 5 MB 18,2; 10 MB 31,9. La pendiente casi no cambia, así que la
parte que crece en 1.5.4 es el bombeo nativo del cuerpo hacia la subpetición, o un artefacto local. Solo QA real lo
distingue.

**Proyección para Cloudflare (orientativa, NO certificada).** Piso real de ~2–3 ms más la pendiente local de 1.5.4
(~2,2 ms/MB):

| Carga nueva | Proyección |
|---|---|
| 1 MB | ~4–6 ms |
| 3 MB | ~6–11 ms |
| 5 MB | ~9–16 ms |

Si el bombeo nativo en Cloudflare es más barato que en local, los valores serán menores. **Mientras Work no mida, no se
declara cumplimiento del plan Free.**

**Protocolo de medición real (Work).**

1. Despliega el Worker 1.5.4 en QA. Ver `DOCUMENTOS_WORK.md` § 3.7: la r3 ya está aplicada y no se toca la base.
2. Abre el tail en una terminal propia:
   ```bash
   npx wrangler tail casur-visitas-14-qa --format json > tail-carga.jsonl
   ```
3. Prueba de seguridad primero. Tokens de técnicos QA **en variables de entorno**; nunca en la línea de comandos.
   ```bash
   node infra/visitas/tools/medir-carga-qa.mjs cargar --url="$WORKER_QA" --tamanos=1000000 --tipos=image/jpeg --reps=1 --probar-alterado --confirmar
   ```
   Debe imprimir `OK verificación SHA-256 en R2`. Si dice `FALLO`, **detente** y revierte a 1.5.3 (§ 6). Antes de
   avisar a Claude, mira el detalle:
   - **Alterado 201:** R2 aceptó contenido alterado. Es bloqueante.
   - **Alterado 502 con HEAD 404:** R2 rechazó la escritura, pero con un mensaje que el Worker no reconoce como
     discrepancia de suma. No es inseguro, porque no queda objeto, pero hay que ajustar la clasificación. Adjunta el
     evento del tail sin tokens.
   Fuente: la referencia de la API de Workers para R2 documenta la opción `sha256` («to check the received object's
   integrity») y que la suma enviada aparece en `checksums` del objeto devuelto. **No** documenta el código de rechazo,
   y por eso esta prueba es obligatoria.
4. **Arranque en frío.** Justo después de desplegar, la primera petición crea el aislamiento. Anota aparte las 3
   primeras muestras de cada grupo o haz una carga de calentamiento. Repite la serie completa al menos 2 veces en
   momentos distintos, separadas por más de 15 minutos sin tráfico, para capturar arranques en frío reales.
5. **Serie principal.** 30 repeticiones; con `VISITAS_TECNICO2_TOKEN` también mide la deduplicación por otro usuario:
   ```bash
   node infra/visitas/tools/medir-carga-qa.mjs cargar --url="$WORKER_QA" --tamanos=1000000,3000000,5000000 --tipos=image/jpeg,image/png --reps=30 --pausa=400 --confirmar
   ```
   Ocupa unos 540 MB en R2 QA; la herramienta lo muestra antes y sin `--confirmar` no sube nada. Los archivos quedan
   guardados como originales sintéticos de QA y **no se borran**.
6. **Serie complementaria.** Imágenes de 250 KB y 500 KB, 10 repeticiones; 10 MB, 10 repeticiones (requiere
   `MAX_PHOTO_BYTES` ≥ 10 MB); los PDF de § 3.5.
7. **Fotos reales de la app.** Haz 20 fotos desde la app QA y anota la cabecera `X-Visitas-Carga` en las herramientas de
   red del navegador. Debe ser `flujo`. Si aparece `memoria` en imágenes, el navegador no envió `Content-Length`: avisa a
   Claude.
8. Corta el tail y resume:
   ```bash
   node infra/visitas/tools/medir-carga-qa.mjs resumir --tail=tail-carga.jsonl
   ```
   Agrupa por caso (`?m=`) y da n, CPU P50, P99 y máximo, wall P50, resultados distintos de `ok` y `exceededCpu`, con
   veredicto por grupo PUT. Con menos de 100 muestras el P99 es prácticamente el máximo: la herramienta lo marca «P99 no
   estimable».
9. Comprueba la integridad: el estado de cuota, `admin_unverified_files` vacío y la huella antes y después (debe
   cambiar solo en los archivos sintéticos agregados).

**Criterio de aceptación en QA real**, por tamaño representativo: 1 y 3 MB obligatorios, 5 MB deseable.

- CPU máximo < 10 ms.
- P99 < 8 ms, cuando haya muestras suficientes para estimarlo.
- 0 `exceededCpu` y 0 errores de CPU.
- 0 pérdidas: cada 201 tiene objeto en R2 con el SHA correcto.
- Sin duplicación injustificada: reintento y duplicado no crean objetos.
- La prueba de alterado da `OK`.

Si 5 MB no cumple y 1 y 3 MB sí, informa la cifra. El tope de tamaño **no** se reduce sin decisión explícita. Las
opciones son: aceptar los picos ocasionales que Cloudflare tolera sin garantía, implementar la alternativa B solo para
archivos grandes, o fijar un tope documentado.

**Riesgos residuales de 1.5.4**

1. En la ruta en flujo, la reserva y la operación A se cobran **antes** de que R2 verifique. Un contenido alterado deja
   una reserva pendiente, acotada por `pending_max_per_user` (20), que la conciliación libera cuando caduca a los 15
   minutos y no hay objeto.
2. Un `Content-Length` falso con el SHA de un archivo que otro usuario aún no ha subido deja una reserva de otro tamaño.
   La carga legítima de ese SHA recibe 503 hasta la caducidad y la conciliación del administrador. Para hacerlo hay que
   conocer de antemano el SHA de una foto ajena no subida. Está cubierto por una prueba y no se pierden datos: el
   cliente reintenta.
3. Un cliente sin `Content-Length`, por ejemplo con HTTP/2 fragmentado, va por la ruta en memoria, que tiene el costo de
   1.5.3 sin el bucle de lectura. Se detecta por la cabecera `X-Visitas-Carga`.
4. La deduplicación y los PDF siguen calculando el SHA en el Worker; es inherente a probar la posesión y a validar el
   PDF.
5. El costo nativo de enviar el cuerpo a R2 en Cloudflare no se puede medir en local.

**Alternativa B** (documentada, no implementada; solo si A no alcanza):

- El Worker autoriza y reserva, y emite una URL S3 prefirmada de R2 con validez de pocos minutos. La URL fija la clave
  bajo un prefijo `pendientes/`, el `Content-Length` exacto y `x-amz-checksum-sha256`.
- El navegador sube directo a R2, sin CPU del Worker.
- Un `POST` de confirmación hace HEAD (tamaño y suma), copia o registra y emite la posesión.
- Las credenciales S3 solo viven como secretos del Worker, nunca en el frontend. Una regla de ciclo de vida de R2 borra
  lo que quede en `pendientes/`.
- Costo: US$0 dentro de las cuotas de R2, pero la verificación de posesión depende de la suma que R2 calcula. Exige
  cambios en el cliente (nueva publicación del frontend), CORS en el bucket, una ruta nueva y migración SQL aditiva para
  el estado «prefirmado». Es más superficie de ataque y más complejidad.

## 4. Qué registrar

| Ruta | Lote | n invocaciones | CPU P50 (ms) | CPU máx (ms) | Wall P50 (ms) | outcome ≠ ok |
|------|------|----------------|--------------|--------------|---------------|--------------|
| reconcile | 20 | | | | | |
| reconcile | 10 | | | | | |
| reconcile | 5 | | | | | |
| reconcile | 3 | | | | | |
| PUT foto 1 / 3 / 5 MB (1.5.3, referencia) | — | 1 c/u | 11 / 19 / 35 | | | |
| PUT nuevo `flujo` JPEG/PNG 1 MB (1.5.4) | — | ≥ 30 | | | | |
| PUT nuevo `flujo` JPEG/PNG 3 MB (1.5.4) | — | ≥ 30 | | | | |
| PUT nuevo `flujo` JPEG/PNG 5 MB (1.5.4) | — | ≥ 30 | | | | |
| PUT `flujo-existente` reintento / duplicado (1.5.4) | — | ≥ 30 | | | | |
| PUT 250 KB / 500 KB / 10 MB (1.5.4) | — | 10 | | | | |
| prueba de alterado (422 + 201) | — | 1 | | | | |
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
- Cargas 1.5.4: aplica el criterio de aceptación de § 3.7 (máximo < 10 ms; P99 < 8 ms si es estimable; 0
  `exceededCpu`; 0 pérdidas; prueba de alterado OK). Si no se cumple, **no** se declara cumplimiento del plan Free:
  informa las cifras y elige entre las opciones de § 3.7.
- No se contrata el plan de pago. Objetivo: US$0 mensuales.

## 6. Reversión

- Cargas 1.5.4: vuelve a desplegar el Worker 1.5.3 (`infra/visitas/worker/src/` del commit `1ea9c58`). **No hay SQL
  que revertir**: la 1.5.4 no cambia la base y la r3 sigue aplicada. Los objetos subidos en flujo son idénticos a los
  de 1.5.3, con la misma clave, los mismos metadatos y el mismo registro, así que la 1.5.3 los lee sin cambios.

- Documentos: quitar `ACCEPT_DOCUMENTS` (los PDF se rechazan con 415 antes de leer el cuerpo, sin costo de validación).

- Sin desplegar: define `RECONCILE_DEFAULT_LIMIT=20` para recuperar el comportamiento anterior. El límite máximo
  sigue siendo 20.
- Los clientes anteriores siguen funcionando porque `limit` explícito se respeta. Los campos nuevos (`limit` y `more`)
  solo se agregan a la respuesta.
