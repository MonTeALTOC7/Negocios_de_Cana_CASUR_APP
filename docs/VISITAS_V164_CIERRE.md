# Visitas 1.6.4 — Cierre de dos defectos operativos

Fecha: 14-Dic-2026. Rama `claude/maestro-central-visitas` sobre 1.6.3 (`98eb210`). Preview: PR #79.
Componentes: **PWA Visitas 1.6.4** y **migración SQL `20261215000100_visitas_reserva_tamano.sql`**.
El **Worker 1.5.6 no cambia**, así que no hay Worker 1.5.7.

No se modificó directamente ningún backend real. No se tocaron Pansaco, las fechas, las solicitudes, las entregas, los mapas
ni los comprobantes de 1.6.3.

## P1. Recuperación automática de fotografías tras una carga incompleta

### Causa raíz

1. La PWA sube el original con `PUT /v1/blobs/<sha>`. El Worker 1.5.6 reserva la cuota **antes** de escribir en R2
   (`reserve_upload` → `visitas.reserve_original`), con el tamaño que declara `Content-Length`.
2. Si la carga es incompleta y declara un tamaño menor, R2 verifica el SHA-256, rechaza el contenido (422 `SHA`) y no queda
   ningún objeto. Ese rechazo es correcto. Pero la reserva queda con el **tamaño equivocado**: desde 1.4.1 las reservas no se
   liberan, porque el original pudo llegar a escribirse.
3. El reintento con el original completo declara el tamaño real. `reserve_original` comparaba tamaños **antes** de mirar el
   vencimiento y lanzaba «Tamaño distinto del reservado» (22023). El Worker lo informa como 503 `QUOTA_UNVERIFIABLE`; la app
   muestra «El servidor no pudo verificar el almacenamiento de originales» y reintenta indefinidamente. El vencimiento no
   cambia nada, y solo la conciliación administrativa (HEAD en R2: ausente → libera) desbloqueaba la foto.

La causa está en la base, no en el Worker: el Worker no puede corregir ni liberar una reserva, porque eso solo lo permiten
funciones de administrador. Por eso la corrección mínima es **SQL**.

Reproducción: `qa-visitas-remoto` 6 y 10 fallan sin la migración (15/17) y pasan con ella (17/17), con la misma pila,
el mismo Worker y la misma PWA.

### Corrección mínima

`supabase/migrations/20261215000100_visitas_reserva_tamano.sql` reemplaza solo dos funciones, con las mismas firmas y
permisos. No cambia tablas ni datos.

- **`visitas.reserve_original`:** si ya hay una reserva del mismo SHA con **otro** tamaño, no rechaza el reintento:
  - la reserva queda con el **mayor** de los dos tamaños, así que nunca cuenta de menos;
  - contra el bloqueo de 8 GB se cobra solo la diferencia, y se bloquea si no entra;
  - suma un intento, renueva el plazo y cobra la operación A del intento, como antes;
  - deja constancia en la auditoría (`quota_reservation_resized`).
- **`visitas.consume_reservation`:** el registro firmado por el Worker, con el SHA-256 y el tamaño que confirmó R2, consume la
  reserva aunque su tamaño difiera. `visitas.blobs` guarda el **tamaño real** y la auditoría registra
  `quota_reservation_size_corrected`.

**Se conserva:**

| Requisito | Cómo |
|---|---|
| SHA-256 del original | R2 sigue verificando cada escritura (opción `sha256`); el Worker no cambia |
| Integridad | Un contenido incompleto nunca se guarda ni se registra; un SHA solo corresponde a un contenido y a un tamaño |
| Cuotas | Mientras está pendiente cuenta el mayor tamaño declarado; al registrar, el tamaño real y una sola vez |
| Original local | La PWA conserva el original hasta que el servidor lo confirma (sin cambios) |
| Idempotencia y duplicados | Misma clave R2, `on conflict do nothing` en `blobs` y reserva única por SHA (sin cambios) |
| Desconexiones normales | Reserva con el tamaño correcto: se reutiliza como en 1.4.1 (pruebas sin cambios) |
| Sin borrados indiscriminados | No se elimina ninguna reserva, objeto ni registro; la conciliación del administrador sigue igual |

**Riesgo residual.** Una reserva agrandada por un tamaño falso **mayor**, cuyo original real quedó escrito sin registrar y que
nadie reintenta, la conciliación la marca «mismatch» y la deja pendiente, contando de más. Basta con que la app reintente:
el reintento la registra. Requiere tres fallos encadenados.

## P2. Aviso de retirada desactualizado

`views-more.js` repintaba los indicadores de Datos en vivo (1.6.3), pero el aviso de retirada y el botón «Retirar datos del
equipo» quedaban con el estado del momento en que se abrió la pantalla.

**Corrección (solo la PWA):**

- El aviso se genera en `removalNoticeHtml()` y vive en `[data-removal-live]`.
- `liveSync`, con los mismos eventos de 1.6.3 (ciclo de sincronización, cambios locales, otra pestaña y conexión), recalcula
  `removalCheck()` y `removalAvailability()`. Ambos leen solo IndexedDB y la configuración local, sin red.
- Reemplaza el aviso **solo si cambió** y ajusta el botón: oculto sin sesión o sin conexión, y `aria-disabled` si hay pendientes.
- No repinta formularios; un campo en edición conserva su valor.
- La retirada se sigue comprobando completa al pulsar el botón, en el flujo con reautenticación y dentro de la transacción
  que borra (sin cambios).

## Pruebas

| Prueba | Resultado |
|---|---|
| `node --test tests/*.test.mjs` (raíz) | **280/280** |
| `infra/visitas`: `node --test tests/*.test.mjs` (PostgreSQL 16 real, Worker real, workerd y R2 local) | **186/186** |
| `qa-visitas-remoto` (pila local completa) | **17/17**, incluidas **6** (carga interrumpida) y **10** (reinstalación); sin la migración, 15/17 |
| `qa-visitas-163` con la comprobación 1.6.4 del aviso de retirada (PC y móvil) | **12/12**, 0 errores JS |
| `qa-visitas-f0` (retirada, cierre de sesión, respaldos) / `qa-visitas-sync` | **17/17** / **10/10** |
| Release Gate local | **OK** |

**Pruebas nuevas o ajustadas** (en `infra/visitas/tests`):

- **`carga-flujo`:**
  - la prueba «tamaño falso (riesgo residual documentado)» exigía conciliar; ahora verifica la recuperación automática;
  - con la reserva vigente o vencida, y con un tamaño falso menor o mayor, el original queda íntegro (SHA), cuenta el tamaño
    real una vez y no queda nada que conciliar.
- **`pendientes`:**
  - otro tamaño ya no bloquea: cuenta el mayor y un tamaño menor no descuenta;
  - el registro con otro tamaño consume la reserva y queda constancia;
  - la diferencia cuenta contra el bloqueo de 8 GB.
- **`cuotas`:** retirada la aserción del rechazo por tamaño (comportamiento anterior).
- **`migracion`:** la reversión 1.6.4 restaura la definición de 1.4.1.

Evidencia: `docs/evidencias-visitas-v164/` contiene las capturas del aviso de retirada y la salida de `qa-visitas-remoto`.

## Instrucciones para Work (backend QA real)

### A. Aplicar la migración

1. **Antes de aplicar:** exportar el estado de las reservas pendientes, para comparar después:
   ```sql
   select sha256, size, attempts, expires_at <= now() as vencida from visitas.quota_reservations
    where not exists (select 1 from visitas.blobs b where b.sha256 = quota_reservations.sha256) order by created_at;
   select visitas_api.quota_status();   -- con un usuario administrador, o select visitas.quota_snapshot() como propietario
   ```
2. **Probar en un PostgreSQL 17 aislado:** aplicar las migraciones del repositorio en orden y comprobar que
   `20261215000100_visitas_reserva_tamano.sql` corre sin errores.
3. **Aplicar en el proyecto QA**, en el SQL Editor y en una sola ejecución, el contenido de
   `infra/visitas/supabase/migrations/20261215000100_visitas_reserva_tamano.sql`. Es idempotente
   (`create or replace`) y no toca otros esquemas.
4. **Verificar:**
   ```sql
   select pg_get_functiondef('visitas.reserve_original(text,bigint,text)'::regprocedure) like '%quota_reservation_resized%' as reserva_164,
          pg_get_functiondef('visitas.consume_reservation(text,bigint)'::regprocedure) like '%quota_reservation_size_corrected%' as consumo_164;
   -- ambas: true. Repetir la consulta del paso 1: reservas y total sin cambios (la migración no toca datos).
   ```
5. **Worker:** ninguna acción. Sigue el 1.5.6 desplegado.
6. **PWA:** la preview del PR #79 sirve Visitas 1.6.4.

### B. Validar P1 (sin intervención administrativa)

1. En un equipo con la PWA 1.6.4 y sesión de técnico en QA, tomar una foto nueva sin conexión, o usar el arnés C12 o
   `tools/qa-visitas-remoto.cjs`.
2. Provocar una carga incompleta con un `Content-Length` menor, como en el informe 1.6.3: el servidor responde 422 `SHA`.
   En la base, `visitas.quota_reservations` tiene esa reserva con el tamaño parcial.
3. Sin conciliar ni esperar el vencimiento, dejar que la app reintente (o pulsar «Sincronizar ahora»). **Esperado:**
   - la foto queda «Sincronizado», sin «El servidor no pudo verificar el almacenamiento de originales»;
   - `visitas.blobs` tiene el SHA con el **tamaño real**; la reserva ya no existe;
   - `quota_status().bytes`: `stored` sube el tamaño real **una vez** y `reserved` vuelve a su valor previo;
   - la auditoría tiene `quota_reservation_resized` (y `quota_reservation_size_corrected` solo si el tamaño falso era mayor);
   - en R2 hay **un** objeto `originales/<sha[0:2]>/<sha>`, y su descarga en otro equipo verifica el SHA-256.
4. **Repetir con la reserva vencida** (`expires_at` en el pasado, o esperar 15 minutos): mismo resultado.
5. **Desconexión normal:** cortar la red a mitad de una subida y reconectar. Sube sin conciliación, como en 1.6.3.
6. **Fotos que siguen bloqueadas desde antes:** tras aplicar la migración se recuperan solas en el siguiente ciclo de la app;
   no hace falta conciliarlas.

### C. Validar P2

1. Abrir **Datos** con sesión activa y todo sincronizado: el aviso dice «Registros y fotos confirmados por el servidor…» y el
   botón «Retirar datos del equipo» está disponible.
2. Escribir algo en «Nombre del técnico» sin guardar.
3. Sin salir de Datos, cortar la conexión y crear un registro desde otra pestaña, o desde Registrar en otra ventana. Sin
   recargar:
   - el aviso pasa a «No se pueden retirar los datos todavía: 1 registro sin confirmación verificable…»;
   - el botón se oculta, porque sin conexión no se puede retirar;
   - «Nombre del técnico» conserva lo escrito.
4. Reconectar y sincronizar: el aviso vuelve a «confirmados» y el botón reaparece. En la pestaña de red del navegador, el
   repintado del aviso no genera peticiones.

### D. Reversión

`infra/visitas/supabase/rollback/20261215000100_visitas_reserva_tamano_down.sql` restaura las dos funciones de 1.4.1.
Vuelve el defecto P1. Las reservas que 1.6.4 agrandó siguen contando con ese tamaño hasta que se registren o se concilien.
