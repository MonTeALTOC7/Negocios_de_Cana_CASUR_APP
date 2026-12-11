# Medición de CPU del Worker Visitas en QA (guía para Work)

> Estado (1.5.5): **Worker 1.5.4 desplegado en QA y medido por Work.** La carga nueva cuesta 3 ms (P50) y 3–5 ms
> (máximo) a 1, 3 y 5 MB. El «reintento» por `PUT` directo llegaba a 11–14 ms a 5 MB.
>
> La **1.5.5** (§ 3.8, candidata, sin desplegar) confirma sin calcular el SHA-256:
> - al usuario que ya posee el archivo;
> - a quien edita un registro que ya refiere ese archivo (propuesta SQL aditiva 20261211000100).
>
> La deduplicación entre usuarios sigue verificando los bytes. Este documento **no** afirma que el Worker cumpla el
> límite de CPU del plan gratuito de Cloudflare: las cifras locales sirven para elegir, no para certificar.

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

### 3.8 Reintentos, deduplicación y PDF (1.5.5)

**Medición real de Work con el Worker 1.5.4 en QA** (versión `c16ab826-df5a-42f8-bb13-190b086f189e`; CPU P50 / máximo
en ms):

| Formato | Tamaño | Carga nueva (`flujo`) | Reintento (`flujo-existente`) |
|---|---|---|---|
| JPEG | 1 MB | 3 / 4 | 4 / 6 |
| JPEG | 3 MB | 3 / 4 | 7 / 11 |
| JPEG | 5 MB | 3 / 4 | 11 / 14 |
| PNG | 1 MB | 3 / 5 | 4 / 5 |
| PNG | 3 MB | 3 / 3 | 7 / 7 |
| PNG | 5 MB | 3 / 4 | 9 / 10 |

- La carga nueva cumple con margen y **no cambia en 1.5.5**.
- El «reintento» sintético era un `PUT` del mismo técnico. El Worker 1.5.4 volvía a recibir el archivo completo y a
  calcular su SHA-256: unos 1,6 ms por MB, y supera los 10 ms desde unos 4–5 MB.

**Reintentos reales frente a pruebas sintéticas.** `uploadBlob` (`modules/visitas/js/sync.js`) hace `HEAD` antes de
`PUT`, y con 200 no vuelve a subir. Desde 1.5.3, `HEAD` da 200 solo a quien **posee** el archivo. Así queda cada caso:

| Caso | Qué hace la PWA | Ruta en el Worker 1.5.4 | Ruta en el Worker 1.5.5 | Frecuencia esperada |
|---|---|---|---|---|
| A · carga nueva | HEAD 404 → PUT | `flujo` (R2 verifica) | igual | cada foto nueva |
| B · mismo usuario, respuesta perdida | HEAD **200** → no sube | (un PUT directo: verificación completa) | HEAD; un PUT directo → 200 `poseido`, sin SHA | habitual, ya barato en la PWA |
| C · objeto en R2, registro pendiente | HEAD 404 → PUT | `flujo` (reescribe la misma clave y registra) | igual | rara (fallo de registro) |
| D · otro usuario que **lee** y no posee, **edita** la foto ajena (pie, etiquetas, vínculos) | HEAD 404 → PUT del original completo | verificación completa + `claim_blob` | con la propuesta 20261211000100: 200 `registro-existente`, **sin SHA y sin acreditar posesión**; sin ella, igual que 1.5.4 | **cada primera edición de una foto ajena** (supervisores) |
| E · sin lectura, solo conoce el SHA | (no es un flujo de la PWA) | verificación: 422 | igual: el id del registro no sirve sin lectura | ataque |
| F · otro usuario con todos los bytes, registro **nuevo** | HEAD 404 → PUT | verificación + `claim_blob` | igual (+1 consulta de posesión) | rara (misma foto en dos registros de usuarios distintos) |
| G · concurrencia | — | una escritura | igual; confirmaciones concurrentes sin efecto | rara |
| H · otro equipo de la misma cuenta | HEAD 200 → no sube | (PUT directo: verificación) | HEAD; PUT directo → `poseido` | habitual, ya barato |
| I · PDF (cuando se active) | `syncPlan`: PUT y luego confirmar | memoria: lectura + validación + SHA + R2 | memoria: lectura + validación + R2 (**R2 verifica el SHA de un PDF nuevo**); el poseedor se confirma sin SHA | baja |
| J · alterado como duplicado | — | 422 `SHA`, sin posesión | igual. Con un registro existente o un poseedor, el cuerpo se descarta: nada se escribe ni se acredita | ataque |

El caso real costoso que faltaba resolver era **D**. La r3 admite sin posesión una edición que conserva el archivo
(`visitas.file_link_check`), pero la PWA no lo sabe: recibe 404 en HEAD y vuelve a subir el original completo. Eso
gasta datos móviles y unos 1,6 ms de CPU por MB.

**Solución 1.5.5 (Worker; SQL aditivo opcional).** Cuando `reserve_upload` informa que el original **ya existe**, el
Worker consulta `authorize_read` sin cobrar operación (lo mismo que usa HEAD):

1. **El usuario ya lo posee** y el tipo y el tamaño coinciden con lo registrado: responde **200** `{existed: true,
   verified: false, held: true, confirmation: 'posesion'}`, con la cabecera `poseido`.
2. **No lo posee**, pero el registro de foto que envía (cabecera `X-Photo-Id`, que la PWA ya manda) existe, lo ve por
   RLS y refiere **este mismo** archivo (`visitas_api.record_has_file`, propuesta 20261211000100): responde **200**
   `{verified: false, held: false, confirmation: 'registro'}`, con la cabecera `registro-existente`. **No acredita
   posesión.** Si después ese usuario quisiera asociar el archivo a un registro **nuevo**, la r3 lo rechaza y el PUT
   con ese registro nuevo exige los bytes completos.
3. **Cualquier otro caso**, incluso si la consulta falla o la propuesta no está aplicada: verificación completa de los
   bytes + `claim_blob`, igual que 1.5.4. Conocer un SHA nunca basta.

Las confirmaciones responden **200, nunca 201**, con `verified: false`: no afirman haber verificado bytes en esa
petición. El cuerpo se recibe y se **descarta** por la vía nativa (`FixedLengthStream` → `arrayBuffer`), sin SHA-256.
Responder con la subida a medias cortaba la conexión en clientes HTTP/1.1 (ECONNRESET, visto en el perfil local), y la
PWA lo trataría como falta de red. Un `WritableStream` de JavaScript resultó **más caro** que el propio SHA y se
descartó.

PDF y cuerpos sin longitud (ruta en memoria): la validación estructural de 1.5.2 sigue **antes** de reservar. Para un
archivo **nuevo**, el SHA-256 lo verifica R2 (opción `sha256`), como en las imágenes desde 1.5.4. El Worker solo lo
calcula para acreditar una posesión.

**Comparación local** (perfilador V8 de workerd; mediana de CPU en ms; R2 externo fuera del hilo). Los valores
absolutos locales **no** son CPU de Cloudflare: la carga nueva de 5 MB da 3 ms en QA y más de 20 ms en local. Además,
la máquina de desarrollo cambió durante la medición, así que solo valen las rondas **alternadas**:

| Caso (4 rondas alternadas, 7 rep. c/u; PDF 3 rondas) | 1.5.4 | 1.5.5 |
|---|---|---|
| JPEG 1 MB · carga nueva | 13,5 | 14,7 (ruido; ruta sin cambios) |
| JPEG 5 MB · carga nueva | 22,1 | 25,3 (ruido; ruta sin cambios) |
| JPEG 1 MB · PUT del poseedor | 10,1 (verifica) | 9,9 (`poseido`) |
| JPEG 5 MB · PUT del poseedor | 21,4 (verifica) | 17,0 (`poseido`) |
| JPEG 1 MB · deduplicación verificada | 10,0 | 11,9 |
| JPEG 5 MB · deduplicación verificada | 20,5 | 23,6 |
| PDF 500 KB · nuevo | 13,8 | 13,9 |
| PDF 2,5 MiB · nuevo | 24,4 | 22,5 |
| PDF 2,5 MiB · PUT del poseedor | 13,5 | 11,7 |
| PDF 2,5 MiB · deduplicación verificada | 14,1 | 14,1 |

Lectura: en local la recepción del cuerpo domina (la carga nueva, que en QA cuesta 3 ms, aquí cuesta 14–25 ms), así que
el ahorro del SHA se ve atenuado. La deduplicación verificada paga **una consulta más** a la base (`authorize_read`, y
`record_has_file` si llega `X-Photo-Id`): en local, donde cada `fetch` cuesta varios ms de JavaScript del simulador,
son +2–3 ms; en Cloudflare una subpetición cuesta del orden de 0,3–0,5 ms. Se acepta porque es la ruta rara y porque
elimina por completo la ruta frecuente del caso D.

**Qué esperar en QA real** (orientativo, no certificado):

- `poseido` y `registro-existente`: la consulta a la base más la recepción del cuerpo sin SHA. Debería quedar por debajo
  del «reintento» de 1.5.4 (4 / 7 / 9–11 ms a 1 / 3 / 5 MB) y crecer poco con el tamaño, porque la carga nueva, que
  también recibe todo el cuerpo, cuesta 3 ms planos en QA. Solo Work puede confirmarlo.
- Deduplicación verificada (F, E, J): igual que el reintento de 1.5.4, más una consulta (~0,3–0,5 ms). **Por encima de
  ~5 MB puede superar 10 ms.** Es una ruta rara en la PWA: otro usuario con exactamente los mismos bytes para un
  registro **nuevo**.
- PDF nuevo: sin el SHA del Worker. La validación estructural no crece con el tamaño (§ 3.5).

**Medición real reutilizando archivos existentes** (`tools/medir-carga-qa.mjs reutilizar`; no crea objetos en R2):

1. Obtén la lista de originales sintéticos ya cargados. En el editor SQL de QA (solo lectura), con el UUID del técnico
   sintético que los subió:
   ```sql
   select sha256, size, content_type from visitas.blobs
    where uploaded_by = '<uuid del técnico sintético>' and content_type in ('image/jpeg', 'image/png')
    order by uploaded_at desc limit 120;
   ```
   Exporta el resultado como TSV a `lista-qa.tsv`, en el orden sha, tamaño, tipo. Las cargas que se hagan desde
   ahora con `cargar` ya guardan el SHA en su salida JSONL, que sirve directamente como `--lista`. Con `--semilla`,
   los bytes se regeneran sin lista.
2. Con el tail abierto, mide estas fases:
   ```bash
   node infra/visitas/tools/medir-carga-qa.mjs reutilizar --url="$WORKER_QA" --lista=lista-qa.tsv --fases=head,reintento,duplicado --confirmar
   ```
   - `head`: reintento real de la PWA.
   - `reintento`: confirmación `poseido`, con un cuerpo de relleno del tamaño exacto.
   - `duplicado`: deduplicación verificada por otro técnico (`VISITAS_TECNICO2_TOKEN`). Descarga cada original una vez
     con el técnico 1 (lectura clase B). Solo vale la primera vez por usuario y archivo; después aparece como
     `duplicado-omitido`.

   Para más muestras de deduplicación, repite con otro técnico sintético como técnico 2.
3. **D en la PWA** (no se puede simular con archivos sueltos: requiere un registro):
   - Con un perfil supervisor de QA, edita el pie o las etiquetas de unas 10 fotos de un técnico. Que sean de 1, 3 y
     5 MB, que el supervisor nunca haya subido.
   - En las herramientas de red, el `PUT` debe responder 200 con `X-Visitas-Carga: registro-existente`, y el registro
     debe sincronizar sin error.
   - Sin la propuesta 20261211000100, la respuesta es 201 `flujo-existente`.
   - El costo no depende del tamaño, así que bastan unas 10 muestras.
4. Resume con `node infra/visitas/tools/medir-carga-qa.mjs resumir --tail=tail-155.jsonl`. Aparece un grupo por caso
   (`?m=…-head`, `…-reintento`, `…-duplicado`).

**Recuperación de reserva pendiente con objeto presente (C) y conciliación con objetos.** Hasta ahora Work solo midió
la conciliación sin objeto: 8 ms con lote de 5 y 5 ms con lote de 3. Para crear pendientes **con objeto** sin tocar el
código:

1. Genera los archivos:
   ```bash
   node infra/visitas/tools/medir-carga-qa.mjs generar --semilla=qa-155-pend --tamanos=20000000 --tipos=image/jpeg --reps=5 --dir=pend-qa
   ```
2. Con un técnico **sintético** (nunca tu cuenta personal), lanza en paralelo las 5 subidas con velocidad limitada,
   para que tarden unos 2 minutos cada una:
   ```bash
   cut -f1,4 pend-qa/manifiesto.tsv | while read h f; do curl -s -o /dev/null -w "%{http_code} $f\n" --limit-rate 160k -X PUT -H "Authorization: Bearer $VISITAS_TECNICO_TOKEN" -H "Content-Type: image/jpeg" --data-binary @"pend-qa/$f" "$WORKER_QA/v1/blobs/$h?m=pendiente" & done; wait
   ```
3. Durante la subida, cuando ya hayan empezado (la reserva se hace al inicio), desactiva el perfil del técnico
   sintético en el editor SQL de QA:
   ```sql
   update visitas.profiles set active = false where user_id = '<uuid del técnico sintético>';
   ```
   Al terminar cada subida, R2 guarda el objeto, pero `register_blob` se niega y la respuesta es 403 con
   `pending: true`. **Reactiva el perfil en cuanto terminen**:
   ```sql
   update visitas.profiles set active = true where user_id = '<uuid del técnico sintético>';
   ```
4. Comprueba los pendientes con objeto presente:
   ```sql
   select sha256, size, expires_at from visitas.quota_reservations;
   ```
   Para cada SHA, HEAD con el administrador debe dar 404, porque aún no hay registro.
5. Espera más de 15 minutos (caducidad) y concilia con el tail abierto: primero lote de 3, luego lote de 5 (repite los
   pasos 1–4 con otra semilla para el segundo lote).
   ```bash
   VISITAS_ADMIN_TOKEN="$TOKEN_QA" node infra/visitas/tools/conciliar-lotes.mjs "$WORKER_QA" 3 10 1500
   ```
   Cada elemento debe dar `registered`. Comprueba después: originales intactos (GET con el técnico y SHA-256 igual),
   posesión `conciliacion`, cuota contada una vez y 0 reservas.
6. Mantén `RECONCILE_DEFAULT_LIMIT = 5` salvo que el lote de 5 con objetos supere 10 ms. En ese caso, define 3 sin
   desplegar código.

**PDF: comprobación controlada del backend sin activar el cliente.** Es la aprobación del backend documental. **No**
es la activación del cliente ni la liberación.

- Solo en el Worker **QA**, con autorización expresa y por una ventana acotada: `ACCEPT_DOCUMENTS = "1"`. El frontend
  sigue con `DOC_SYNC.enabled = false` y `documents` fuera de `SYNC_STORES`. Ninguna app los envía.
- Genera los PDF de prueba (válidos para la validación 1.5.2 y reproducibles):
  ```bash
  node infra/visitas/tools/medir-carga-qa.mjs generar --semilla=qa-155-pdf --tamanos=150000,300000,500000,1000000,2621340 --tipos=application/pdf --reps=3 --dir=pdf-qa
  ```
- Con un técnico sintético, sube con curl cada PDF de `pdf-qa/` y de `infra/visitas/tests/fixtures/pdf/`. Las fixtures
  son digital, escaneado, multipágina, linealizado, incremental y con xref comprimida. Ejemplo:
  ```bash
  cut -f1,4 pdf-qa/manifiesto.tsv | while read h f; do curl -s -o /dev/null -w "%{http_code} $f\n" -X PUT -H "Authorization: Bearer $VISITAS_TECNICO_TOKEN" -H "Content-Type: application/pdf" --data-binary @"pdf-qa/$f" "$WORKER_QA/v1/blobs/$h?m=pdf-nuevo"; sleep 0.4; done
  ```
  Después:
  - repite con `?m=pdf-poseedor` (200 `poseido`);
  - repite con `VISITAS_TECNICO2_TOKEN` y `?m=pdf-duplicado` (201 `memoria-existente`);
  - sube un PDF truncado: `head -c 200000` de uno de ellos, con su propio SHA (422 `PDF_INVALID`, sin reserva).

  Con la lista `pdf-qa/manifiesto.tsv`, `reutilizar --lista=pdf-qa/manifiesto.tsv` mide también las tres fases con
  PDF.
- Criterio: máximo < 10 ms por grupo y 0 `exceededCpu`. Además, la descarga devuelve el mismo SHA-256 con
  `Content-Disposition: attachment`.
- Al terminar, quita `ACCEPT_DOCUMENTS` y vuelve a desplegar. Los PDF de prueba quedan como originales sintéticos de
  QA.

**Criterios de aceptación 1.5.5 en QA real:**

- Carga nueva: sin regresión respecto de § 3.7.
- `poseido` y `registro-existente`: máximo < 10 ms a 1, 3 y 5 MB.
- Deduplicación verificada: informa la cifra por tamaño. Si 5 MB supera 10 ms, se decide aparte (ver riesgos), porque
  es una ruta rara.
- PDF ≤ 2,5 MiB: máximo < 10 ms.
- Conciliación con objetos: lotes de 3 y 5 < 10 ms.
- En todos los casos: 0 `exceededCpu`, 0 pérdidas (SHA-256 de cada descarga igual al registrado), sin posesiones
  indebidas, y P99 < 8 ms cuando haya 100 o más muestras por grupo.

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
| PUT `poseido` 1 / 3 / 5 MB (1.5.5, `reutilizar` fase reintento) | — | ≥ 30 c/u | | | | |
| HEAD del poseedor (1.5.5, fase head) | — | ≥ 30 | | | | |
| PUT deduplicación verificada 1 / 3 / 5 MB (1.5.5, fase duplicado) | — | ≥ 10 c/u | | | | |
| PUT `registro-existente` (1.5.5 + SQL 20261211000100, edición en la PWA) | — | ≥ 10 | | | | |
| reconcile con objeto presente, lote 3 / 5 (§ 3.8) | 3 / 5 | ≥ 2 c/u | | | | |
| PUT PDF 150 KB … 2,5 MiB nuevo / poseedor / duplicado (§ 3.8) | — | 3 c/u | | | | |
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
- 1.5.5: aplica los criterios de aceptación de § 3.8. Si la deduplicación verificada de 5 MB supera 10 ms y lo demás
  cumple, **no** bloquea por sí sola: es una ruta rara en la PWA. Informa la cifra y su frecuencia observada (grupo
  `flujo-existente` en el tail de una semana de QA) para decidir con datos.
- No se contrata el plan de pago. Objetivo: US$0 mensuales.

## 6. Reversión

- 1.5.5: vuelve a desplegar el Worker 1.5.4 (`infra/visitas/worker/src/` del commit `021b5a2`). Si se aplicó la
  propuesta 20261211000100, puedes dejarla (el Worker 1.5.4 no la usa) o revertirla con
  `supabase/propuestas/20261211000100_visitas_confirmacion_archivo.rollback.sql`, **antes** de cualquier reversión de
  r3. No hay datos que migrar: la 1.5.5 no escribe objetos, registros ni posesiones distintos de los de 1.5.4.

- Cargas 1.5.4: vuelve a desplegar el Worker 1.5.3 (`infra/visitas/worker/src/` del commit `1ea9c58`). **No hay SQL
  que revertir**: la 1.5.4 no cambia la base y la r3 sigue aplicada. Los objetos subidos en flujo son idénticos a los
  de 1.5.3, con la misma clave, los mismos metadatos y el mismo registro, así que la 1.5.3 los lee sin cambios.

- Documentos: quitar `ACCEPT_DOCUMENTS` (los PDF se rechazan con 415 antes de leer el cuerpo, sin costo de validación).

- Sin desplegar: define `RECONCILE_DEFAULT_LIMIT=20` para recuperar el comportamiento anterior. El límite máximo
  sigue siendo 20.
- Los clientes anteriores siguen funcionando porque `limit` explícito se respeta. Los campos nuevos (`limit` y `more`)
  solo se agregan a la respuesta.
