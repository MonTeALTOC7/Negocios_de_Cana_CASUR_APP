# Visitas 1.5.6 · Cierre focalizado de CPU y conciliación

Fecha: 12-Dic-2026 · Rama `claude/maestro-central-visitas` (PR #79) · Base 1.5.5 (`89f8acd`).

## Alcance

Esta versión cierra los tres pendientes que Work dejó abiertos tras aprobar la 1.5.5:

- **A.** El primer PDF.
- **B.** La deduplicación verificada de fotos grandes.
- **C.** C12: conciliación con originales presentes, que también completa la parte de F13 que dependía de ella.

Qué cambia y qué no:

- **Worker operativo:** solo agrega una cabecera de respuesta de diagnóstico (`X-Visitas-Aislamiento`) y exporta
  funciones internas para el arnés QA. **Sin cambios de comportamiento.**
- **SQL:** ninguna. La r3 y `20261211000100` no se tocan.
- **Herramientas, pruebas y documentación:**
  - el modo `arranque` de `medir-carga-qa.mjs`;
  - el perfilador `perfilar-arranque.mjs`;
  - el arnés QA aparte `qa/c12/` con su CLI `c12-qa.mjs`;
  - pruebas nuevas.
- **Frontend:** el servido sigue idéntico a 1.5.1 (`387e964`). No se republica la preview.
- **Infraestructura real:** no se desplegó nada, no se intervino Supabase ni Cloudflare. **No se declara el
  cumplimiento del plan Free.**

## 1. Diagnóstico del primer PDF (A)

**Lo observado por Work:**
- Diez variantes del PDF digital de 18 618 bytes: 11, 4, 4, 4, 3, 3, 4, 3, 3 y 4 ms. Ray ID del primero:
  `a689d8236ab56bba`. En la ventana anterior el primero también costó 11 ms.
- Las dos ventanas empezaron justo después de un despliegue (activar `ACCEPT_DOCUMENTS`), así que el primer PDF fue la
  primera solicitud de un aislamiento nuevo.

**Auditoría:** `index.js`, `pdf.js`, `putBuffered`, `validatePdf`, la inicialización del aislamiento, las estructuras y
expresiones regulares, la descompresión, la importación de claves, el JWT, el HMAC, la primera validación y la primera
operación de R2.

| Fuente posible | Evidencia local | Aporte al exceso |
|---|---|---|
| Primer uso de `validatePdf` (compilación perezosa, expresiones regulares, `latin1`) | Node, proceso nuevo: 1,1–1,3 ms la primera vez frente a 0,1–0,2 ms después | ~1 ms |
| Primera subpetición (pila de red y JSON de Supabase) | workerd, aislamiento nuevo: `fetch` +6,7 ms en el primer paso | La mayor |
| Compilación perezosa del resto de la ruta (`putBuffered`, `base`, `hex`, `sign`, `tableSection`) | +1,1 / +1,1 / +1,0 / +0,7 / +0,3 ms | ~4 ms |
| Primer uso criptográfico (HMAC, ES256, SHA-256) | Micro-pruebas en workerd: sin costo estable de primer uso; los picos de ~1 ms cambian de operación | Ruido |
| DecompressionStream | Solo en xref comprimidas; el PDF digital no la usa | 0 |

**Secuencias en un aislamiento nuevo** (`tools/perfilar-arranque.mjs`, 6 rondas, ES256; mediana por paso, ms locales):

| Secuencia | Pasos (ms) |
|---|---|
| `pdf-primero` | PDF 21,1 → 14,9 → 12,1 → 12,3 → 11,9 |
| `auth-primero` | HEAD 7,0 → PDF 17,8 → 12,1 → 11,7 |
| `foto-primero` | foto 17,8 → PDF 14,9 → 12,0 → 12,2 |

Las cifras locales son absolutas de un equipo de desarrollo y no son CPU de Cloudflare. Lo que importa es el patrón:

1. El exceso va con la **primera solicitud del aislamiento**, sea cual sea su tipo.
2. Un PDF que no va primero paga un exceso mucho menor (3–6 ms locales), que es el primer uso de su propia ruta.

**Separación pedida:**

| Situación | Resultado |
|---|---|
| 1. Primera invocación del Worker | Concentra el exceso |
| 2. Primera solicitud autenticada | Es la misma que 1 en las ventanas de Work |
| 3. Primera operación criptográfica | Sin costo propio detectable |
| 4. Primer PDF de un aislamiento activo | Exceso menor |
| 5. Primer uso de cada estructura documental | ~1 ms |
| 6. Solicitudes posteriores | Sin exceso |

**Conclusión: hipótesis acotada, no causa raíz demostrada en Cloudflare.** El pico es casi todo costo de arranque del
aislamiento, no del validador. Queda pendiente confirmarlo en QA con la cabecera nueva (§ 3).

## 2. Optimización implementada (A)

**No se optimiza el validador PDF.** Su aporte (~1 ms) no justifica tocar una pieza de integridad. Tampoco se agregan
solicitudes de calentamiento.

Lo implementado son instrumentos para demostrarlo o descartarlo con CPU real:

- **Cabecera `X-Visitas-Aislamiento`**, solo en `/v1/*`:
  `id=<8 hex al azar por aislamiento>;n=<orden>;pdf=<validaciones>;jwks=<descargas>;claves=<importaciones HMAC>;sesiones=<consultas>`.
  - Sin datos personales ni secretos.
  - Separa el frío (`n=1`) del primer PDF de un aislamiento activo (`pdf=1`, `n>1`).
  - Detecta el cambio de aislamiento (`id` distinto).
  - La PWA no la lee.
- **`medir-carga-qa.mjs arranque`:** secuencias ordenadas (`quota`, `head`, `foto`, `pdf`) con clasificación por paso
  (`frio`, `primer-pdf`, `posterior`, `otro-aislamiento`).
  - Cada PDF es una variante nueva del mismo archivo: byte a byte igual, más una cola única de espacios tras `%%EOF`
    que la validación admite. Sin pérdida de legibilidad ni de firmas.
  - Todas las filas de `cargar` y `reutilizar` guardan también la cabecera.
- **`tools/perfilar-arranque.mjs`:** perfil de CPU V8 en aislamientos nuevos (un Miniflare por ronda), con el exceso
  por función del primer paso frente al último.

## 3. Rendimiento antes y después

**Worker 1.5.5 (`89f8acd`) frente a 1.5.6**, local: workerd, socket directo, R2 externo simulado, 7 repeticiones,
2 rondas intercaladas. Mediana de los P50 en ms de CPU V8 del aislamiento:

| Caso | Ruta | 1.5.5 | 1.5.6 |
|---|---|---|---|
| JPEG 1 MB | nueva / poseedor / duplicada | 10,4 / 6,9 / 8,7 | 9,9 / 6,6 / 8,9 |
| JPEG 3 MB | nueva / poseedor / duplicada | 12,8 / 11,9 / 12,3 | 13,3 / 10,8 / 13,4 |
| JPEG 5 MB | nueva / poseedor / duplicada | 20,0 / 15,2 / 16,4 | 20,2 / 15,8 / 16,3 |
| PNG 1 MB | nueva / poseedor / duplicada | 9,9 / 6,3 / 8,0 | 11,6 / 7,3 / 9,2 |
| PNG 3 MB | nueva / poseedor / duplicada | 13,2 / 8,7 / 11,2 | 14,4 / 9,7 / 12,2 |
| PNG 5 MB | nueva / poseedor / duplicada | 22,6 / 17,0 / 16,8 | 21,5 / 16,8 / 16,3 |
| PDF 150 KB | nueva / poseedor / duplicada | 9,0 / 5,9 / 7,3 | 9,8 / 5,7 / 6,6 |
| PDF 300 KB | nueva / poseedor / duplicada | 7,8 / 4,7 / 8,0 | 7,0 / 5,5 / 6,7 |
| PDF 0,95 MiB | nueva / poseedor / duplicada | 11,2 / 5,9 / 7,8 | 12,0 / 6,0 / 8,5 |
| PDF 2,50 MiB | nueva / poseedor / duplicada | 22,6 / 7,6 / 11,0 | 17,0 / 8,4 / 9,8 |

- Las diferencias van en los dos sentidos y están dentro de la variación entre rondas (hasta ±3 ms en local).
- **La cabecera no tiene costo medible.**
- Las cifras locales son varias veces mayores que las de Cloudflare: por ejemplo, la carga nueva cuesta 3 ms en QA real.
  Sirven para comparar versiones, no para certificar.
- **No hay «después» real del primer PDF:** la 1.5.6 no cambia ese costo. Lo que aporta es la medición que lo explica
  (§ 14).

## 4. Diagnóstico de la deduplicación (B)

Detalle: `infra/visitas/CPU_WORKER_WORK.md` § 3.11. En una deduplicación real (otro técnico, sin posesión, mismos
bytes), el Worker:

1. verifica JWT y sesión;
2. reserva (`exists`);
3. ejecuta `authorize_read` (`allowed: false` cuando no ve el registro ajeno, así que `record_has_file` no
   interviene);
4. recibe el cuerpo completo de forma nativa (FixedLengthStream → `arrayBuffer`, una sola copia);
5. calcula el SHA-256 nativo;
6. ejecuta HMAC y `claim_blob`.

| Componente | CPU estimada en Cloudflare |
|---|---|
| Recepción del cuerpo | ~0,5 ms/MB |
| SHA-256 | ~0,75 ms/MB |
| Fijo (4 subpeticiones, JWT, HMAC, JSON) | ~5–6 ms |
| **Total a 1 / 3 / 5 MB** | **~7–8 / ~10 / ~12–13** (medido: 13 ms a 5 MB) |

En el perfil local de una PNG de 5 MB duplicada, la CPU propia se reparte en `digest` 3,5, `(program)` 4,0, `fetch`
3,0, `releaseLock` 1,5 y `feed` 1,0 ms. No hay copias evitables ni trabajo en JavaScript que sobre.

**Con cambios pequeños no baja de 10 ms a 5 MB:** verificar 5 MB en el Worker cuesta ~6 ms por sí solo.

| Alternativa | Por qué no |
|---|---|
| `DigestStream` | Más lento según la evidencia de 1.5.4 (27,5 ms a 5 MB). Sin evidencia nueva no se reimplementa |
| `put` condicional | No prueba que los bytes coincidan |
| ETag MD5 | Más débil y no más barato |
| Fusionar consultas | ~1 ms con SQL nueva: no alcanza |

## 5. Solución y garantías de seguridad (B)

**Decisión:** no cambiar la ruta de deduplicación en 1.5.6. Se **documenta la alternativa viable**
(`CPU_WORKER_WORK.md` § 3.11) y su criterio de activación.

**La alternativa:** verificación delegada en R2 mediante un objeto temporal en un bucket separado.
- Implicaciones:
  - un binding `VERIFY` con ciclo de vida de 1 día;
  - borrado inmediato del temporal;
  - SQL aditiva para contabilizar los bytes temporales en vuelo;
  - una operación A y un borrado por deduplicación.
- Costo estimado: ~4–6 ms fijos sea cual sea el tamaño.
- Riesgos: una pieza más que auditar y un segundo bucket.

**Criterio de activación:** frecuencia real de `flujo-existente` ≥ 3 MB, o cualquier `exceededCpu` en esa ruta.

**Garantías que se mantienen** (sin cambios en 1.5.6):
- Conocer un SHA nunca concede posesión.
- No se acepta ninguna declaración del cliente: se verifican todos los bytes.
- El original nunca se sobrescribe y su autoría y metadatos no cambian.
- No se crean objetos permanentes adicionales.
- La confirmación sin bytes sigue limitada a `poseido` y `registro-existente`.

Los cinco casos siguen separados y cubiertos por pruebas:

| Caso | Tratamiento |
|---|---|
| Carga nueva | `flujo`, verificada por R2 |
| Confirmación del poseedor | `poseido` |
| Edición de un registro existente | `registro-existente`, sin posesión |
| Deduplicación real entre usuarios | `flujo-existente`, verificación completa + `claim_blob` |
| Intento de apropiación conociendo el SHA | 422 `SHA`, sin posesión |

## 6. Herramienta reproducible C12 (C)

Hay dos piezas:

- **Arnés QA aparte** `infra/visitas/qa/c12/index.js`: Worker `casur-visitas-c12-qa`, **fuera del bundle operativo**.
  1. Reserva con `reserve_upload` **oficial**, con la cuota y el cobro reales.
  2. Escribe el original completo en R2 con la opción `sha256` y los mismos metadatos que el Worker operativo
     (`putOptions`).
  3. Verifica tamaño y suma.
  4. **Se detiene antes de `register_blob`.** No firma, no acredita y no borra.
- **CLI** `infra/visitas/tools/c12-qa.mjs`, con los pasos `preparar`, `conciliar`, `recuperar` y `verificar`. Todo
  lo posterior al arnés usa el Worker **operativo**:
  - la conciliación real (`/v1/admin/reconcile`);
  - el reintento normal del técnico;
  - HEAD, descarga y cuota.

  Escenarios: `lote3`, `lote5`, `mixto`, `suma` y `tamano`. El vencimiento normal de 15 minutos se espera con
  `--esperar`: no hay ninguna ventana de milisegundos.

**Los 12 estados exigidos:**

| # | Estado | Cómo se cumple |
|---|---|---|
| 1 | Técnico sintético autenticado | JWT + sesión + lista `QA_C12_USERS` + rol `tecnico` |
| 2 | Reserva oficial | `reserve_upload` real |
| 3 | Contabilidad correcta | Operación A cobrada por la base; `verificar` lo comprueba |
| 4 | Archivo completo en R2 | `put` con los bytes exactos |
| 5 | SHA y tamaño verificados | R2 verifica `sha256`; el arnés comprueba `size` y `checksums` |
| 6 | Metadatos | `putOptions` del Worker operativo |
| 7 | Detención controlada antes de `register_blob` | El arnés no la llama |
| 8 | Reserva pendiente | Lo verifica la prueba y la cuota |
| 9 | Vencimiento normal | Espera real de 15 minutos |
| 10 | Conciliación real por el Worker normal | `POST /v1/admin/reconcile` |
| 11 | Registro + posesión `conciliacion` | `admin_resolve_upload` (r3) |
| 12 | Recuperación y descarga completa | HEAD 200 y GET con el SHA igual |

**Controles del arnés:**
- secreto `QA_C12_SECRET` en `X-QA-C12`, con comparación de tiempo constante; sin secreto, 503;
- entorno distinto de `prod*` y coincidente con el de la base;
- solo técnicos sintéticos listados; un administrador se rechaza;
- `confirmar: "C12"`, como máximo 6 elementos, de 1 KB a 5 MB;
- repetición de la misma ejecución → 409 **antes** de escribir.

Ningún técnico puede activarlo desde la PWA ni desde el Worker operativo.

## 7. Pruebas de conciliación aisladas

`infra/visitas/tests/c12-conciliacion.test.mjs`: Miniflare con dos Workers (el operativo y el arnés) que comparten el
bucket, PostgreSQL con r3 y 20261211000100, y la API Supabase emulada. Siete pruebas:

1. El arnés no forma parte del Worker operativo: ninguna referencia en `worker/src`, y el arnés no registra, no
   acredita ni borra.
2. Controles: sin secreto, secreto incorrecto, producción, otro entorno, técnico no listado, administrador, sin
   sesión, sin confirmación, demasiados elementos, tamaño fuera de rango, escenario desconocido y otra ruta. **Ninguno
   reserva, cobra ni escribe.**
3. `lote3`:
   - la reserva oficial queda cobrada, sin registro ni posesión;
   - R2 guarda los bytes exactos con los metadatos del operativo, y HEAD da 404 antes de conciliar;
   - la conciliación da 3 `registered` con posesión `conciliacion`;
   - el **reintento de conciliación** revisa 0;
   - `verificar` pasa: bytes y operaciones A sin doble conteo.
4. `lote5` (5 `registered`) y `mixto` (3 `registered` y 2 `released`): la conciliación no escribe ni borra objetos.
5. `suma`: `mismatch` sin registro, recuperación por el `PUT` normal (201 `flujo`), objeto corregido, conciliación
   repetida 0, A = 3.
6. `tamano`: lo mismo que `suma`.
7. Ejecución repetida: 409 sin reserva, cargo ni escritura nuevos, y contenido reproducible fuera del arnés.

El vencimiento se adelanta solo en la base **local** de la prueba. En QA, Work espera el plazo real.

También hay pruebas nuevas de la cabecera (`worker-documentos.test.mjs`, workerd real) y del modo `arranque`
(`medir-carga-qa.test.mjs`).

## 8. Resultados de regresión completos

| Suite | Resultado |
|---|---|
| `infra/visitas` `npm test`, PostgreSQL 16 | 183/183 (antes 174; +7 C12, +1 cabecera, +1 `arranque`) |
| `infra/visitas` `npm test`, PostgreSQL 17 | 183/183 |
| Raíz `node --test tests/*.test.mjs` | 223/223 |
| `tools/release-gate-local.sh origin/main` | OK (incluye la versión coordinada de la PWA 1.7.0) |
| Diff del frontend frente a `387e964` | Vacío |

Cubren sin cambios:
- r3, `20261211000100`, `record_has_file` y `blob_grants`;
- RLS, SHA, autenticación (HS256 y ES256), autorización y descargas privadas;
- cuotas, conciliación, reintentos y conflictos;
- autoría, fotos históricas, integridad documental y validación PDF;
- confirmación `poseido` y `registro-existente`, y deduplicación verificada.

## 9. Riesgos residuales

- **Primer PDF:** la explicación sigue siendo una hipótesis hasta la medición § 3.9 en QA. Si se confirma el arranque
  del aislamiento, el pico de 9–12 ms se repite una vez por aislamiento (tras despliegues o inactividad). Sin
  `exceededCpu` observados hasta hoy.
- **Deduplicación de 5 MB:** 12–13 ms en QA. Es rara en la PWA. Si Cloudflare la cortara, el técnico 2 reintentaría y
  su registro esperaría, pero no se pierde nada. La alternativa está documentada.
- **Arnés C12 desplegado:** mientras exista y tenga secreto, permite crear originales sintéticos contabilizados para
  los técnicos listados. Hay que retirarlo al terminar.
- **Cabecera de diagnóstico:** revela un id aleatorio por aislamiento y contadores. No revela identidad, datos ni
  secretos. Puede retirarse en una versión posterior cuando cierre el diagnóstico.
- **Sin certificación Free:** con muestras pequeñas, el P99 no es estimable.
- Siguen vigentes los riesgos de 1.5.3–1.5.5 (`DOCUMENTOS_WORK.md` § 8).

## 10–11. Commit y SHA-256 de los archivos críticos

El SHA exacto del commit está en el PR #79 y en el informe de entrega. SHA-256 de los archivos (también en
`infra/visitas/DOCUMENTOS_WORK.md` § 9):

| Archivo (`infra/visitas/…`) | SHA-256 |
|---|---|
| `worker/src/index.js` | `ecb4d140f85d62efd548234145d402d18549e24c87348127aa4bd3dddf36522c` |
| `worker/src/pdf.js` (sin cambios) | `532cd91bf12a96b24a546fddfa3293a0c6aee39aac2c857ce62329a206b2eeb3` |
| `qa/c12/index.js` (arnés QA) | `059aaf605caf4c1e16d88e85d6f9c944e7743c7847c26d12a822175b69839b2d` |
| `qa/c12/wrangler.toml.example` | `75fbdc916703e8399c8992133f89e87b45a12bc10808b75f93eca91e62b3bee5` |
| `tools/c12-qa.mjs` | `cd2536116509cfcc62724f1d818d09d804daacbb557b0c339f473c0be8f3d859` |
| `tools/medir-carga-qa.mjs` | `bdda7612dfa1145d9b5cc967889405f783add5c71bc1e1cafd3a172461f532ee` |
| `tools/perfilar-arranque.mjs` | `424cb9eff84845cc14786f894a022cd91423f473394abd99c3369cdad73e0659` |
| `supabase/propuestas/20261210000100_visitas_documentos.sql` (r3, sin cambios) | `1ad85ecc931c947df05e421460e395b124975da433850f12b09ff032e8e0155e` |
| `supabase/propuestas/20261211000100_visitas_confirmacion_archivo.sql` (sin cambios) | `6c44881d2feff14c4a6f38846c3968e4db54f16f4e27b7d0c429603808bc1f7f` |
| `supabase/propuestas/20261211000100_visitas_confirmacion_archivo.rollback.sql` (sin cambios) | `670cb810625cb285e6fb8cd5fada222f800a0a5f871e5c224635651ae5130847` |

## 12–13. PR y Release Gate

PR #79 actualizado, con el título y la descripción de la 1.5.6. CI Release Gate sobre el commit entregado.

## 14. Instrucciones para Work

En `infra/visitas/DOCUMENTOS_WORK.md` § 4.4 y `infra/visitas/CPU_WORKER_WORK.md` § 3.9–3.12:

1. Comprueba los SHA-256.
2. Despliega el Worker 1.5.6 en QA (sin variables ni secretos nuevos).
3. Mide el primer PDF con el protocolo progresivo, en dos ventanas.
4. Ejecuta C12 con el arnés en los cinco escenarios. `verificar` debe terminar sin fallas, y los lotes 3 y 5 con
   objetos deben quedar en máximo < 10 ms.
5. Registra la frecuencia de `flujo-existente` ≥ 3 MB.
6. Cierra las sesiones sintéticas y retira el arnés.

Usa siempre cuentas **sintéticas**, también el administrador de la conciliación. Nunca la cuenta personal.

## 15. Reversión

- Vuelve a desplegar el Worker 1.5.5 (`infra/visitas/worker/src/` del commit `89f8acd`). No hay SQL ni datos que
  revertir.
- Retira el arnés: `npx wrangler secret delete QA_C12_SECRET` y `npx wrangler delete` desde
  `infra/visitas/qa/c12`.
- Los originales sintéticos que dejaron C12 o `arranque` quedan registrados y contabilizados: **no se borran**.

## 16. Compatibilidad con el frontend existente

**No hace falta publicar el frontend.** La 1.5.6 solo agrega una cabecera de respuesta que el cliente 1.5.1 ignora.
No cambian el cuerpo ni el código de ninguna respuesta, ni las rutas, la autenticación, la sincronización, la
deduplicación o la conciliación.

El diff del frontend frente a `387e964` (`git diff 387e964 -- . ':!infra' ':!docs' ':!tests'`) es vacío.
`DOC_SYNC.enabled = false` y `documents` sigue fuera de `SYNC_STORES`.
