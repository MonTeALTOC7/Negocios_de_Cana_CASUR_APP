# Guía para ChatGPT Work · Puesta en operación Zafra 2026/2027

Contexto, inventario y razones: [`docs/VISITAS_PUESTA_OPERACION_ZAFRA_2627.md`](../../../docs/VISITAS_PUESTA_OPERACION_ZAFRA_2627.md).

**Ejecutá cada paso solo con la autorización expresa del propietario para ese paso.** Los pasos 1, 2 y 4 son de solo lectura.

## Prohibido

- Borrar o pausar proyectos Supabase, borrar buckets u objetos R2, o borrar cuentas de Auth.
- Intervenir `control-tarjetas-demo` u otros esquemas.
- Tocar el aforo, el Maestro Central o el catálogo.
- Activar `ACCEPT_DOCUMENTS`.
- Cambiar `ALLOWED_ORIGINS` (CORS) o los secretos.
- Reiniciar `visitas.change_seq`.
- Publicar en los informes secretos, cadenas de conexión o correos.

## Requisitos

- **`psql` 17 o superior.** Usá la conexión directa del proyecto `fbatjsbdybliradxjhdm`, la misma del respaldo previo, en la variable `VISITAS_QA_DB_URL`. No uses el SQL editor: los scripts usan variables de `psql`.
- **Repositorio.** Trabajá en la rama `claude/visitas-puesta-operacion-zafra`. Los scripts están en `infra/visitas/operacion/`; ejecutalos desde la raíz del repositorio, porque `_clasificacion.sql` se incluye con `\ir`.

## Paso 1 · Inventario (solo lectura)

```bash
psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -v corte='2026-12-19T06:00:00Z' -v archivar='' -v conservar='' -f infra/visitas/operacion/01_inventario.sql > inventario-20261219.txt
```

Entregá al propietario el archivo `inventario-20261219.txt`. No contiene correos ni secretos.

- **Sección D:** anotá el valor de `a_archivar`; en el paso 3 se usa como `esperados`.
- **Sección G:** debe estar vacía.
- **Sección B:** identificá el `user_id` del perfil personal (`admin_id`) y los de los perfiles sintéticos.
- **Si el propietario corrige casos puntuales:** repetí el paso 1 con `-v conservar='almacen:id,...'` o `-v archivar='...'`, y usá exactamente los mismos valores en el paso 3.

## Paso 2 · Respaldo (antes de cualquier cambio)

1. **Volcado y huella.** Seguí `infra/visitas/DOCUMENTOS_WORK.md` §2: `pg_dump` de `visitas` y `visitas_api` (el volcado es secreto, porque incluye `blob_secret`), huella con `tools/huella-visitas.sql` y verificación con `PG_VERSION=17 node infra/visitas/tools/verificar-respaldo.mjs`. Debe responder «Restauración verificada».
2. **Inventario de R2.** En el panel de R2, anotá la cantidad de objetos y los bytes del bucket. No copies ni borres nada.
3. **Informe.** Informá la huella (cantidades y MD5) y el resultado de la verificación.

## Paso 3 · Transición del servidor (con autorización, después del retiro en TODOS los equipos)

Antes de empezar, confirmá con el propietario que cada equipo completó «Retirar datos del equipo».

1. **Transición:**
   ```bash
   psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -v corte='2026-12-19T06:00:00Z' -v archivar='' -v conservar='' -v esperados=<a_archivar> -v lote='zafra-2026-27' -v admin_id='<uuid personal>' -v sinteticos='<uuid>,<uuid>' -f infra/visitas/operacion/02_transicion.sql
   ```
   - Es una sola transacción.
   - Si una comprobación falla (por ejemplo, «Se esperaban N…»), no se cambió nada. Volvé al paso 1 y avisá.
2. **Worker:** en el panel de Cloudflare, en Workers, `casur-visitas-14-qa`, Settings, Variables, cambiá `ENVIRONMENT` a `produccion`. No toques nada más. Comprobá que `GET /health` responde `"environment":"produccion"`.

## Paso 4 · Verificación (solo lectura)

```bash
psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -v lote='zafra-2026-27' -f infra/visitas/operacion/04_verificacion.sql
```

- Todas las filas deben decir `ok = t`.
- Repetí la huella. `blobs`, `blobs_md5`, `posesiones_md5`, `catalogo` y `profiles` deben coincidir con la del paso 2; `profiles_md5` cambia solo por los perfiles desactivados.
- Después de que el propietario registre el primer dato real, confirmá que aparece con `environment = 'produccion'`:
  ```sql
  select store, environment, count(*) from visitas.records group by 1, 2;
  ```

## Reversión (solo con autorización)

```bash
psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -v lote='zafra-2026-27' -v admin_id='<uuid personal>' -v restaurar_entorno=si -f infra/visitas/operacion/03_reversion.sql
```

Después, volvé `ENVIRONMENT` a `desarrollo` en el Worker. El archivo `visitas_archivo` se conserva.

## Informe que debe devolver Work

1. **Inventario:** el archivo del paso 1.
2. **Respaldo:** la huella previa, la verificación de restauración y el conteo de R2.
3. **Transición:** la salida de `02_transicion.sql`, sección «Resultado».
4. **Verificación:** la salida de `04_verificacion.sql`, `/health` y la huella posterior.

En ningún punto incluyas secretos, cadenas de conexión ni correos.
