# Guía para ChatGPT Work · Limpieza integral y puesta en operación (Zafra 2026/2027)

Plan, decisiones y tratamiento de fallos: [`docs/VISITAS_PUESTA_OPERACION_ZAFRA_2627.md`](../../../docs/VISITAS_PUESTA_OPERACION_ZAFRA_2627.md).

**Cada paso destructivo (5, 7 y la eliminación del respaldo) requiere la autorización expresa del propietario.** Los pasos 2, 3 y 9 son de solo lectura.

## Prohibido

- Borrar o pausar proyectos, buckets, Workers o cuentas de Auth.
- Intervenir `control-tarjetas-demo` u otros esquemas.
- Tocar el Maestro, el catálogo o el aforo.
- Cambiar CORS o secretos.
- Activar `ACCEPT_DOCUMENTS`.
- Reiniciar `change_seq` u `ops_usage`.
- Crear registros de validación.
- Publicar secretos, cadenas de conexión o correos.

## Requisitos

- **`psql` 17 o superior**, con la conexión directa del proyecto `fbatjsbdybliradxjhdm` en la variable `VISITAS_QA_DB_URL`.
- **Node 22.**
- **Wrangler** autenticado en la cuenta de Cloudflare de Visitas.
- **Repositorio:** rama `claude/visitas-puesta-operacion-zafra`; ejecutá todo desde la raíz.
- **Carpeta de respaldo `$R`.** Debe estar fuera del repositorio, en tu equipo. Después se copia al almacenamiento del propietario.
- **Bucket `$B`:** `casur-visitas-originales-desarrollo`. La herramienta rechaza cualquier otro.

## Paso 2 · Inventario (después de que el propietario confirme la congelación y 0 pendientes en todos sus equipos)

```bash
psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -f infra/visitas/operacion/01_inventario.sql > "$R/inventario.txt"
```

- Entregá `inventario.txt` al propietario. No contiene correos ni secretos.
- **Sección B:** anotá el `user_id` del perfil personal (`admin_id`) y la lista de **todos** los demás perfiles activos o inactivos (`sinteticos`). Confirmá la lista con el propietario.

## Paso 3 · Respaldo externo temporal (solo lectura)

1. **Volcado:** `pg_dump` y huella según `infra/visitas/DOCUMENTOS_WORK.md` §2. Verificá con `PG_VERSION=17 node infra/visitas/tools/verificar-respaldo.mjs`, que debe responder «Restauración verificada». El volcado es **secreto**.
2. **Exportación dirigida:**
   ```bash
   psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -v salida="$R/exportacion.json" -f infra/visitas/operacion/02_exportar.sql
   ```
   ```bash
   node infra/visitas/operacion/r2-lote.mjs parametros "$R/exportacion.json"
   ```
   La segunda orden imprime los parámetros `-v …` del paso 5 y el tamaño del manifiesto.
3. **Objetos de R2:**
   ```bash
   node infra/visitas/operacion/r2-lote.mjs respaldar "$R/exportacion.json" "$R" --bucket "$B"
   ```
   ```bash
   node infra/visitas/operacion/r2-lote.mjs verificar "$R/exportacion.json" "$R"
   ```
   - Las dos deben terminar con código 0, sin «con problema».
   - Una reserva `ausente-en-r2` es normal: corresponde a una carga incompleta.
   - Si algo falla, repetí `respaldar`: solo vuelve a descargar lo que falte.
4. **Panel de R2:** anotá la cantidad de objetos y los bytes del bucket (medición «antes»).
5. **Copia:** copiá `$R` (volcado, `exportacion.json`, `objetos/` e informes) al almacenamiento del propietario.

## Paso 5 · Limpieza de Supabase

Antes de empezar, el propietario confirma que **todos** sus equipos completaron «Retirar datos del equipo».

```bash
psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 <parámetros impresos en el paso 3> -v admin_id='<uuid personal>' -v sinteticos='<uuid>,<uuid>,…' -f infra/visitas/operacion/03_limpieza.sql
```

- Es una sola transacción.
- Si responde «congelación rota», «Quedaría activo un perfil…» u otro error, **no cambió nada**. Avisá y volvé al paso 2.

## Paso 6 · Worker

En el panel de Cloudflare, en Workers, `casur-visitas-14-qa`, Settings, Variables:

- Cambiá `ENVIRONMENT` a `produccion`.
- No toques nada más.
- Comprobá que `GET /health` responde `"environment":"produccion"`.

## Paso 7 · Eliminación en R2

```bash
node infra/visitas/operacion/r2-lote.mjs eliminar "$R/exportacion.json" "$R" --bucket "$B" --autorizado
```

- **Cómo trabaja la herramienta:**
  - elimina solo lo que tiene una copia verificada;
  - después de cada eliminación comprueba que el objeto ya no existe;
  - escribe `informe-eliminacion.json`.
- **Si informa pendientes:** repetí la orden; es idempotente.
- **Medición «después»:** anotá en el panel de R2 los objetos y bytes restantes; deben ser solo los ajenos al manifiesto. Si quedan objetos `originales/…` que no están en el manifiesto, **no los borres**: informalos.

## Paso 8 · Base de bytes definitiva

```bash
psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -v bytes_bucket=<bytes del panel después> -f infra/visitas/operacion/04_base_r2.sql
```

## Paso 9 · Verificación (solo lectura)

```bash
psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -v admin_id='<uuid personal>' -f infra/visitas/operacion/05_verificacion.sql
```

- Todas las filas deben decir `t`.
- Repetí la huella: `records` debe ser null, `blobs` 0, y `catalogo` igual a la anterior.
- No crees registros.

Después del **primer registro operativo del propietario**, confirmá:

```sql
select store, environment, count(*) from visitas.records group by 1, 2;
```

Todo debe estar en `produccion`.

## Recuperación (solo con autorización, y solo si todavía no hay registros operativos)

```bash
node infra/visitas/operacion/r2-lote.mjs restaurar "$R/exportacion.json" "$R" --bucket "$B"
```

```bash
psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -v entrada="$R/exportacion.json" -v admin_id='<uuid personal>' -v restaurar_entorno=si -f infra/visitas/operacion/06_recuperacion.sql
```

Después, volvé `ENVIRONMENT` a `desarrollo` en el Worker. El último recurso es restaurar el `pg_dump`.

## Informe para el propietario

Entregá, por paso:

- el inventario;
- la huella y la verificación del volcado;
- la salida de `parametros`;
- los informes de `respaldar`, `verificar` y `eliminar`;
- las mediciones de R2 antes y después;
- el «Resultado» de la limpieza;
- el estado de los bytes;
- la verificación final;
- el `/health`.

Sin secretos, cadenas de conexión ni correos.

## Eliminación del respaldo temporal

Solo tras la aceptación definitiva del propietario y con su autorización expresa: borrá `$R` de tu equipo y confirmá. El propietario borra su copia y los ZIP de sus equipos.
