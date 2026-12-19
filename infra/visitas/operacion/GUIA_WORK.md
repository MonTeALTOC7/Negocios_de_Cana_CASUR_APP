# Guía para ChatGPT Work · Limpieza integral y puesta en operación (Zafra 2026/2027) · Revisión 3.1

> **Ejecutada el 19-Dic-2026** (resultados en §0 del plan). Quedan pendientes el paso 11 (primer registro real) y el paso 12 (aceptación definitiva y, con autorización, eliminación del respaldo cifrado). La guía se conserva como referencia y para la recuperación.

El plan, las respuestas a la auditoría y el tratamiento de fallos están en [`docs/VISITAS_PUESTA_OPERACION_ZAFRA_2627.md`](../../../docs/VISITAS_PUESTA_OPERACION_ZAFRA_2627.md).

## Estado de las autorizaciones

| Pasos | Tipo | Estado |
|---|---|---|
| 2 y 3 | Inventario y respaldo, de solo lectura | **Autorizados** |
| 5, 6 y 8 | Destructivos | Requieren una **autorización expresa nueva** del propietario |
| Eliminación del respaldo | Destructivo | Requiere una **autorización expresa nueva** del propietario |
| 7, 9, 10 y 11 | Siguen a los destructivos | Se ejecutan solo después de ellos |

## Prohibido

- Borrar o pausar proyectos, buckets, Workers o cuentas de Auth.
- Intervenir `control-tarjetas-demo` u otros esquemas.
- Tocar el Maestro, el catálogo o el aforo.
- Cambiar CORS o secretos.
- Activar `ACCEPT_DOCUMENTS`.
- Reiniciar `change_seq` u `ops_usage`.
- Crear registros de validación.
- **Borrar objetos huérfanos o ajenos de R2.** Solo se informan.
- Publicar secretos, cadenas de conexión, tokens o correos.

## Requisitos

### Herramientas

- **`psql` 17 o superior**, con la conexión directa del proyecto `fbatjsbdybliradxjhdm` en `VISITAS_QA_DB_URL`.
- **Node 22.**
- **AWS CLI v2** (gratuita). Se usa la API S3 de R2 porque Wrangler no lista objetos ni lee metadatos.

### Token de API de R2

Crealo en el panel de Cloudflare: R2, «Manage R2 API Tokens».

- **Permiso:** «Object Read & Write», **solo** sobre el bucket `casur-visitas-originales-desarrollo`.
- **Duración:** temporal. Se **revoca** en el paso 12 o si el proceso se abandona.
- **Dónde guardarlo:** nunca en el repositorio, en un informe ni en el chat. Solo en variables de la terminal:

```bash
export AWS_ACCESS_KEY_ID=… AWS_SECRET_ACCESS_KEY=… R2_ENDPOINT=https://<id de cuenta>.r2.cloudflarestorage.com
```

### Repositorio y carpetas

- **Repositorio:** rama `claude/visitas-puesta-operacion-zafra`. Ejecutá todo desde la raíz.
- **`$R`:** carpeta de respaldo, fuera del repositorio.
- **`$B`:** `casur-visitas-originales-desarrollo`. La herramienta rechaza cualquier otro bucket.

### Si R2 responde «denegado» (código 3)

La herramienta se detiene en el primer rechazo y no deja copias ni informes a medias.

**Qué permiso necesita cada orden:**

| Órdenes | Permiso del token de API de R2 |
|---|---|
| `inventario`, `respaldar` | Basta **«Object Read only»** |
| `eliminar`, `restaurar` | **«Object Read & Write»** |

En ambos casos el token se limita al bucket de Visitas.

**Causas habituales:**

- **El token es de otro tipo.** Tiene que ser un token de API de R2 (R2, «Manage R2 API Tokens»). Un token de cuenta de Cloudflare o de Wrangler no sirve.
- **El token está limitado a otro bucket.**
- **Las credenciales no son las del token de R2.** `AWS_ACCESS_KEY_ID` y `AWS_SECRET_ACCESS_KEY` deben ser el «Access Key ID» y el «Secret Access Key» que muestra R2 al crear el token, no el «Token value».
- **`R2_ENDPOINT` es de otra cuenta.**
- **Tu rol no puede crear tokens de R2.** Crearlos requiere un rol de cuenta con administración de R2. Si no lo tenés, el propietario crea el token y te lo entrega fuera del repositorio y del chat.

Informá el mensaje «R2 denegó «…»» **sin** credenciales.

### Vencimiento JWT

Anotá el **vencimiento JWT** del proyecto, en segundos: Supabase, Authentication, Sessions o JWT expiry. Por defecto es 3600. Es `jwt_exp_segundos`.

## Paso 2 · Inventario (autorizado; después de la congelación y con 0 pendientes en los equipos)

```bash
psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -f infra/visitas/operacion/01_inventario.sql > "$R/inventario.txt"
```

Qué revisar:

- **Sección B:** `admin_id` (el perfil personal), los **demás** perfiles (`sinteticos`) y la columna `sesiones_auth`. Confirmá la lista con el propietario.
- **Sección G:** las huellas SHA-256, que son solo informativas en este paso.

## Paso 3 · Respaldo externo temporal (autorizado; solo lectura)

1. **Volcado.** Hacé el `pg_dump` y su huella según `infra/visitas/DOCUMENTOS_WORK.md` §2. Verificalo con:
   ```bash
   PG_VERSION=17 node infra/visitas/tools/verificar-respaldo.mjs
   ```
   Debe responder «Restauración verificada». El volcado es **secreto**.
2. **Exportación con huellas.**
   ```bash
   psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -v salida="$R/exportacion.json" -f infra/visitas/operacion/02_exportar.sql
   ```
   ```bash
   node infra/visitas/operacion/r2-lote.mjs parametros "$R/exportacion.json" > "$R/parametros.txt"
   ```
   `parametros.txt` contiene los `-v huellas=… -v seq_congelacion=…` del paso 6 y el SHA-256 de `exportacion.json`.
3. **Inventario de R2 «antes».** Cubre todo el bucket y clasifica manifiesto, huérfanos y ajenos.
   ```bash
   node infra/visitas/operacion/r2-lote.mjs inventario "$R/exportacion.json" "$R" --bucket "$B" --nombre antes
   ```
4. **Objetos y metadatos.**
   ```bash
   node infra/visitas/operacion/r2-lote.mjs respaldar "$R/exportacion.json" "$R" --bucket "$B"
   ```
   ```bash
   node infra/visitas/operacion/r2-lote.mjs verificar "$R/exportacion.json" "$R"
   ```
   - Las dos órdenes deben terminar con código 0.
   - Una reserva `ausente-en-r2` es normal: corresponde a una carga que no terminó.
   - Si algo falla, repetí `respaldar`. Es idempotente.
5. **Copia.** Copiá `$R` completo al almacenamiento del propietario.

Informá los huérfanos que aparezcan en `inventario-r2-antes.json`. **No los borres.**

Con el inventario actual (176 originales registrados, 0 reservas, 179 objetos) se esperan:

- **176 del manifiesto.**
- **3 objetos de más**, como `huerfano-visitas` o `ajeno`.

Si `respaldar` marca algún original `ausente-en-r2`, informalo antes de seguir.

## Paso 5 · Cierre de sesiones (requiere autorización; después del paso 4 en todos los equipos)

**Antes de ejecutarlo, el propietario confirma:**

- **Cuentas afectadas.** Cuáles de las 9 cuentas con perfil en Visitas usan también **Riego** o **Inventario**, que comparten el proyecto Supabase.
- **Cola de Inventario.** Esas cuentas tienen la cola de Inventario en **0 pendientes**.
- **Aviso a los usuarios.** Sus usuarios saben que deberán volver a iniciar sesión.

Control de Tarjetas está en otro proyecto y no se afecta.

```bash
psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -f infra/visitas/operacion/03_cerrar_sesiones.sql
```

- Cierra las sesiones de todos los usuarios de Visitas, incluida la cuenta personal. La cuenta no cambia.
- Esas cuentas también quedan desconectadas en otras aplicaciones del mismo proyecto.
- **Esperá `jwt_exp_segundos` + 120 s** antes del paso 6. La limpieza lo comprueba y, si es antes, responde cuánto falta.
- Durante la espera, nadie inicia sesión en Visitas.

## Paso 6 · Limpieza de Supabase (requiere autorización)

```bash
psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 <los -v de parametros.txt> -v admin_id='<uuid personal>' -v sinteticos='<uuid>,<uuid>,…' -v jwt_exp_segundos=<N> -f infra/visitas/operacion/04_limpieza.sql
```

Es una sola transacción. Si responde con un error, **no cambió nada**:

| Error | Qué hacer |
|---|---|
| «El contenido difiere de la exportación aprobada» o «congelación rota» | Volvé al paso 2: nuevo inventario y nueva exportación |
| «Esperar a que venzan los tokens: faltan N s» | Esperá el tiempo indicado y repetí |
| «Hay N sesiones abiertas…» | Alguien inició sesión. Repetí el paso 5 y la espera. |
| «Quedaría activo un perfil distinto del personal» | Completá `sinteticos` con el propietario |

Guardá el bloque «Resultado».

## Paso 7 · Worker

En el panel de Cloudflare: Workers, `casur-visitas-14-qa`, Settings, Variables.

- Cambiá `ENVIRONMENT` a `produccion`. Nada más.
- Comprobá que `GET /health` responde `"environment":"produccion"`.

## Paso 8 · Eliminación en R2 (requiere autorización)

```bash
node infra/visitas/operacion/r2-lote.mjs eliminar "$R/exportacion.json" "$R" --bucket "$B" --autorizado
```

- Elimina solo los objetos con copia y metadatos verificados, y después comprueba que ya no existen.
- Termina con el inventario `inventario-r2-despues-de-eliminar.json`.
- Si informa pendientes, repetí la orden. Es idempotente.
- Los huérfanos y los ajenos **se informan, no se borran**.

## Paso 9 · Base de bytes definitiva

Usá `bytes_restantes` del inventario posterior y contrastalo con el panel de R2:

```bash
psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -v bytes_bucket=<bytes_restantes> -f infra/visitas/operacion/05_base_r2.sql
```

## Paso 10 · Verificación (solo lectura)

```bash
psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -v admin_id='<uuid personal>' -f infra/visitas/operacion/06_verificacion.sql
```

```bash
node infra/visitas/operacion/r2-lote.mjs inventario "$R/exportacion.json" "$R" --bucket "$B" --nombre control
```

Qué esperar:

- **Verificación:** todas las filas en `t`, con las huellas en cero.
- **Inventario de control:** 0 objetos del manifiesto. Cualquier huérfano nuevo se informa.
- **No crees registros.**

Después del **primer registro operativo** del propietario, confirmá:

```sql
select store, environment, count(*) from visitas.records group by 1, 2;
```

Todo debe estar en `produccion`. Para un inventario de control posterior, exportá los originales vigentes y pasalos con `--vigentes`:

```bash
psql "$VISITAS_QA_DB_URL" -X -At -c "select coalesce(json_agg(sha256), '[]') from visitas.blobs" > "$R/vigentes.json"
```

## Recuperación (solo con autorización, y solo si todavía no hay registros operativos)

```bash
node infra/visitas/operacion/r2-lote.mjs restaurar "$R/exportacion.json" "$R" --bucket "$B"
```

```bash
psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -v entrada="$R/exportacion.json" -v admin_id='<uuid personal>' -v restaurar_entorno=si -f infra/visitas/operacion/07_recuperacion.sql
```

- `restaurar` verifica cada objeto descargándolo y comparando el SHA-256 y los metadatos.
- La recuperación exige huellas idénticas a las de la exportación.
- Después, volvé `ENVIRONMENT` a `desarrollo` en el Worker.
- Último recurso: el `pg_dump`.

## Informe para el propietario

Sin secretos, tokens, cadenas de conexión ni correos.

- `inventario.txt`
- La verificación del volcado
- `parametros.txt`, con las huellas y el SHA-256 de la exportación
- `inventario-r2-antes.json`
- Los informes de `respaldar` y `verificar`
- La salida del cierre de sesiones y la hora en que se ejecutó
- El «Resultado» de la limpieza
- El `/health`
- El informe de eliminación y `inventario-r2-despues-de-eliminar.json`
- El estado de los bytes
- La verificación final
- `inventario-r2-control.json`
- La lista de huérfanos, si los hay

## Paso 12 · Cierre

Solo tras la aceptación definitiva y con autorización expresa:

1. Borrá `$R` de tu equipo.
2. **Revocá el token de API de R2.**
3. Confirmá ambas cosas al propietario.

El propietario borra su copia y los ZIP de sus equipos.
