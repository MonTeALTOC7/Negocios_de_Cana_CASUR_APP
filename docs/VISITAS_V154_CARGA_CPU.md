# Visitas 1.5.4 · Optimización de la carga de archivos para Workers Free

Fecha: 10-Dic-2026 · Rama `claude/maestro-central-visitas` (PR #79) · Base 1.5.3 (`1ea9c58`).

**Alcance:**

- Solo cambian el Worker (`PUT /v1/blobs/:sha`), las pruebas, las herramientas y la documentación.
- **No hay SQL nuevo.** La propuesta r3, ya aplicada en QA, no se modifica.
- El frontend servido sigue siendo el de 1.5.1 (`387e964`), sin cambios: no hay cambio de versión de la app ni
  republicación de la preview.
- No se desplegó nada en Cloudflare ni se intervino Supabase.

**Resultado honesto:** la optimización baja entre 31 y 58 % el CPU local de las cargas de imágenes de 1 a 10 MB.
**No se declara el cumplimiento del plan Free**: falta la medición real de Work con el protocolo de
`infra/visitas/CPU_WORKER_WORK.md` § 3.7.

## 1. Situación de partida (medición real de Work, Worker 1.5.3 en QA)

| Ruta | CPU |
|---|---|
| PUT 1 MB / 3 MB / 5 MB | 11 / 19 / 35 ms |
| Reintento idempotente de 1 MB | 7 ms |
| HEAD / GET / push / pull / enlace | 1 / 1–2 / 1 / 2 / 1 ms |
| Conciliación de 5 / de 3 | 6 / 4 ms |

Una muestra por caso, en PNG. El `PUT` es la única ruta por encima del límite nominal de 10 ms y crece unos 6 ms por
MB.

## 2. Causa raíz

En 1.5.3 los bytes del archivo pasaban por JavaScript tres veces. Las tres operaciones son proporcionales al tamaño.

1. `readCapped`: bucle de lectura trozo a trozo con copia a un búfer.
2. `crypto.subtle.digest` del archivo completo dentro del aislamiento.
3. Copia del búfer a la subpetición `PHOTOS.put`.

El perfil local en workerd dio una pendiente de ~7 ms/MB, coherente con los ~6 ms/MB reales. La validación de PDF,
el sniff, la cuota, `register_blob`, `claim_blob` y la firma HMAC son de costo fijo y pequeño (§ 3.5–3.6 de la guía
de CPU).

## 3. Alternativas

| Alternativa | Veredicto |
|---|---|
| A1: `arrayBuffer()` en lugar del bucle | mejora la lectura; el SHA en el Worker queda (~2 ms/MB). Se usa en la ruta en memoria |
| A2: `crypto.DigestStream` | más lenta (el flujo atraviesa JS): 7,8 ms a 1 MB y 27,5 ms a 5 MB en local. Descartada |
| **A3: flujo directo a R2 con verificación SHA-256 en R2** | **elegida**: el cuerpo de una imagen nueva no entra a JS |
| B: carga directa a R2 con URL prefirmada | más superficie (credenciales S3 en secretos del Worker, CORS del bucket, estado nuevo en SQL, cambio de cliente). Reservada por si A no alcanza en QA real. Descrita en la guía de CPU, § 3.7 |

## 4. Solución (A3)

Ruta **en flujo**: imagen nueva con `Content-Length`, que es lo que envía la app con su `Blob`.

1. Se comprueba la autenticación, el perfil, el tipo y la longitud declarada. Si supera el máximo, 413 antes de
   reservar.
2. Se leen solo los primeros 16 bytes para el tipo real. Si no coinciden, 415 sin reservar.
3. Se reserva la cuota.
4. El cuerpo va a R2 por un `FixedLengthStream` del tamaño declarado, con `sha256`: R2 calcula el SHA-256 de lo recibido
   y rechaza si no coincide (422 `SHA`). Un cuerpo incompleto aborta la escritura.
5. Se exige que el objeto devuelto tenga el tamaño exacto y declare ese SHA. Si no, se falla cerrado con 502 y la carga
   queda pendiente.
6. Solo entonces se firma y se registra (`register_blob`). La posesión `carga` se emite **después** de la verificación.

La 1.5.3 ya pedía a R2 la verificación `sha256`. La 1.5.4 quita la verificación **duplicada** en el Worker para las
cargas nuevas. Nunca se acepta un SHA del cliente sin comprobar los bytes.

Ruta **en memoria**: PDF, cuerpo sin `Content-Length` y deduplicación. Igual que 1.5.3, con `arrayBuffer()` en lugar
del bucle de lectura cuando hay longitud. La deduplicación sigue verificando los bytes antes de `claim_blob`, sin
escribir en R2.

La cabecera `X-Visitas-Carga` (`flujo`, `flujo-existente`, `memoria`, `memoria-existente`) identifica la ruta. El cliente
no cambia.

## 5. Mediciones locales comparativas

Las condiciones de medición están en la guía de CPU, § 3.7: perfilador V8 de workerd, 9 × 2 repeticiones, R2 externo
fuera del hilo. Las cifras son mediana de CPU en ms, carga nueva.

| | 250 KB | 1 MB | 3 MB | 5 MB | 10 MB |
|---|---|---|---|---|---|
| JPEG 1.5.3 | 13,1 | 18,7 | 32,1 | 46,8 | 81,4 |
| JPEG 1.5.4 | 12,2 | 12,9 | 17,8 | 21,8 | 37,0 |
| PNG 1.5.3 | 13,5 | 17,2 | 33,7 | 44,0 | 76,1 |
| PNG 1.5.4 | 11,4 | 11,9 | 16,8 | 20,6 | 32,3 |

Otros resultados:

- **Duplicados:** entre 15 y 45 % menos. JPEG 5 MB baja de 31,3 a 20,5 ms.
- **PDF:** entre 6 y 17 % menos. 2,5 MiB baja de 27,3 a 24,0 ms (nuevo) y de 18,2 a 12,6 ms (duplicado).

El piso local es de ~11 ms frente a ~1–3 ms en Cloudflare, así que los valores absolutos no se trasladan. La pendiente
de 1.5.3 sí coincide con la real.

**Proyección orientativa para Cloudflare:**

| Carga nueva | Proyección |
|---|---|
| 1 MB | ~4–6 ms |
| 3 MB | ~6–11 ms |
| 5 MB | ~9–16 ms |

Herramientas:

- `infra/visitas/tools/perfilar-carga.mjs`: perfil local.
- `infra/visitas/tools/medir-carga-qa.mjs`: medición real, con resumen del `wrangler tail`.

## 6. Integridad y seguridad (pruebas)

- `tests/carga-flujo.test.mjs` (12 pruebas, workerd real con un simulador R2 que verifica `sha256` como el R2 real):
  - Cargas nuevas de 250 KB a 10 MB en JPEG y PNG: original idéntico en R2, cuota exacta y reenvío idempotente.
  - Deduplicación: sin grant con bytes alterados o incompletos; sin segunda escritura con los bytes completos.
  - Rechazos: sniff 415 sin reservar; contenido alterado 422 sin objeto y reintento contado una vez.
  - `Content-Length` falso: es el riesgo residual documentado, y se verifica que se recupera con la conciliación.
  - Sin `Content-Length`: ruta en memoria con tope 413.
  - Corte de conexión: sin objeto y reintento 201.
  - Concurrencia ×3: un objeto, contado una vez.
  - Fallos de R2 (error, sin suma, tamaño distinto): 502 pendiente, sin registro ni posesión; el reintento sano da 201.
- `tests/medir-carga-qa.test.mjs`: la guarda de host QA, el resumen del tail, y el modo `cargar` de punta a punta,
  incluida la prueba de alterado y que no escribe tokens.
- Los dobles de R2 de las suites existentes verifican ahora `sha256` (`dev/r2-fiel.mjs`) en lugar de aceptarlo todo.
- Se siguen ejecutando las suites r3, integridad, Worker, PDF, cuotas, conciliación, respaldo y restauración,
  sincronización y Visitas en PostgreSQL 16 y 17, y el Release Gate. Los resultados están en el PR #79.

## 7. Riesgos residuales

1. **Reserva antes de verificar.** En la ruta en flujo, la reserva y la operación A se cobran antes de que R2
   verifique. Un contenido alterado deja una reserva pendiente: hay un máximo de 20 por usuario y la conciliación la
   libera.
2. **`Content-Length` falso con el SHA de una foto ajena no subida.** Bloquea esa carga (503) hasta la caducidad de 15
   minutos y la conciliación. Requiere conocer de antemano el SHA; no se pierden datos.
3. **Clientes sin `Content-Length`.** Van por la ruta en memoria. Se detecta con `X-Visitas-Carga`.
4. **SHA en el Worker.** La deduplicación y los PDF lo siguen calculando: es inherente a probar la posesión y a validar
   el PDF.
5. **Costo nativo no medible en local.** El costo de bombear el cuerpo a R2 en Cloudflare solo se conoce en QA real.
   5 MB o más podrían superar 10 ms.

## 8. Despliegue, medición y reversión

- **Despliegue:** `infra/visitas/DOCUMENTOS_WORK.md` § 4.2 (solo el Worker, sin variables nuevas, sin
  `ACCEPT_DOCUMENTS`).
- **Medición real:** guía de CPU, § 3.7. Primero la prueba de alterado; después 30 repeticiones de 1, 3 y 5 MB en
  JPEG y PNG, con arranque en frío y en caliente.
- **Aceptación:** máximo < 10 ms; P99 < 8 ms si es estimable; 0 `exceededCpu`; 0 pérdidas; sin duplicación.
- **Reversión:** volver a desplegar el Worker 1.5.3 (`1ea9c58`). No hay SQL que revertir y los objetos son compatibles.
- **Frontend:** no requiere publicación nueva. El cliente ya envía `Blob` con longitud conocida.
