# Medición de CPU del Worker Visitas en QA (guía para Work)

> Estado: **pendiente de medición real.** Este documento NO afirma que el Worker cumpla el límite de CPU del plan
> gratuito de Cloudflare. Las cifras locales de abajo vienen de Node, no de workerd, y solo sirven para orientarse.

## 1. Contexto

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

Con la app QA haz unas 20 subidas de fotografías y unos 5 respaldos. Anota el `cpuTime` de:

- `/v1/blobs/reserve`
- `PUT` de blob
- `/v1/blobs/commit`
- `/v1/sync/*`

## 4. Qué registrar

| Ruta | Lote | n invocaciones | CPU P50 (ms) | CPU máx (ms) | Wall P50 (ms) | outcome ≠ ok |
|------|------|----------------|--------------|--------------|---------------|--------------|
| reconcile | 20 | | | | | |
| reconcile | 10 | | | | | |
| reconcile | 5 | | | | | |
| reconcile | 3 | | | | | |
| reserve / put / commit | — | | | | | |

## 5. Criterio de decisión

- Si el **máximo** con lote 5 queda por debajo de 10 ms y el P99 por debajo de 8 ms, deja `RECONCILE_DEFAULT_LIMIT=5`
  (o no lo definas) y usa la CLI de lotes sucesivos.
- Si con lote 5 sigue habiendo picos de 10 ms o más, prueba con 3. Si el CPU **no baja** al reducir el lote, el costo
  no está en el lote: avisa a Claude y adjunta el JSONL **sin tokens** para perfilar (posibles causas: parseo de
  respuestas de Supabase, tamaño de la consulta de pendientes).
- Si alguna ruta frecuente (reserve, put o commit) supera 10 ms de forma sostenida, es un hallazgo **bloqueante para
  el plan Free** y hay que informarlo antes de liberar.
- No se contrata el plan de pago. Objetivo: US$0 mensuales.

## 6. Reversión

- Sin desplegar: define `RECONCILE_DEFAULT_LIMIT=20` para recuperar el comportamiento anterior. El límite máximo
  sigue siendo 20.
- Los clientes anteriores siguen funcionando porque `limit` explícito se respeta. Los campos nuevos (`limit` y `more`)
  solo se agregan a la respuesta.
