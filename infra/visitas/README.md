# infra/visitas — backend de Visitas de Campo (Supabase propio + Cloudflare Worker + R2 privado)

Este código de servidor **no se publica en la PWA**: `tools/runtime-assets.mjs` excluye `infra/`. No contiene secretos.
La arquitectura, la seguridad, los costos y el estado están en `docs/VISITAS_V14_PERSISTENCIA_REMOTA.md`.

## Desarrollo local (sin nube)

Requisitos:
- Node 22.
- PostgreSQL 16 en `/usr/lib/postgresql/16/bin` (por defecto). Con `PG_VERSION=17` se usa `/usr/lib/postgresql/17/bin`
  (17.x, la versión de Supabase QA verificada por Work: 17.11). La suite debe pasar en las dos.
- Ejecución como root, porque la pila usa `runuser -u postgres`.

Comandos:

```bash
npm install --prefix infra/visitas
```

```bash
npm test --prefix infra/visitas
```

```bash
node infra/visitas/dev/stack.mjs
```

- `npm test` corre la matriz RLS, las pruebas del Worker (HS256 y ES256), la propuesta documental (contrato r2,
  `documentos-integridad`), la validación PDF del Worker (`worker-documentos`) y el ensayo de respaldo y restauración
  (`respaldo`). `PG_VERSION=17 npm test --prefix infra/visitas` repite todo en PostgreSQL 17.
- PDF de prueba: `tests/fixtures/pdf/` (sintéticos, versionados). Se regeneran con
  `node tools/generar-fixtures-pdf.mjs` (requiere Playwright y `qpdf`, solo herramientas de desarrollo).
- Costo de la validación por tamaño: `node tools/medir-validacion-pdf.mjs` (ver `CPU_WORKER_WORK.md` § 3.5).
- `node dev/stack.mjs` levanta la pila e imprime las URL y las contraseñas efímeras de los usuarios sintéticos.

QA de punta a punta en navegador. Primero, con la PWA servida en el puerto 4590:

```bash
node tools/serve-maestro-preview.mjs --port 4590 --module-data
```

```bash
node tools/qa-visitas-remoto.cjs http://127.0.0.1:4590/Negocios_de_Cana_CASUR_APP/ /tmp/qa-remoto
```

Si una ejecución anterior se interrumpió y dejó un PostgreSQL vivo:

```bash
pkill -u postgres postgres; rm -rf /tmp/casur-visitas-pg-*
```

## Entrega para el proyecto Supabase compartido (desarrollo)

La guía vigente, con el orden de aplicación, la verificación, la reversión y los riesgos residuales, es
[`ENTREGA_DESPLIEGUE.md`](ENTREGA_DESPLIEGUE.md). Las migraciones son **dos** (`…schema.sql` y `…cuotas.sql`), la reversión está en
`supabase/rollback/`, las plantillas de configuración en `supabase/provision/` y el catálogo del Maestro se genera con
`node infra/visitas/tools/generar-catalogo.mjs`. La guía de abajo describe un proyecto Supabase propio y exclusivo.

## Aprovisionamiento del entorno de DESARROLLO

> **Despliegue vigente (19-Dic-2026):** Visitas opera en **producción** sobre el Supabase compartido `fbatjsbdybliradxjhdm`, el Worker `casur-visitas-14-qa` y el bucket `casur-visitas-originales-desarrollo`. Los nombres son históricos. Esta sección solo sirve para montar un entorno de desarrollo **nuevo y aislado**. Estado y continuidad: `docs/VISITAS_CONTINUIDAD.md`.

Requiere las autorizaciones 1 a 5 de la documentación. **Nunca** se usa el Supabase de Riego e Inventario.

### 1. Supabase

Crear el proyecto `casur-visitas-desarrollo`. Después:

1. Aplicar `supabase/migrations/20261202000100_visitas_schema.sql` y después `20261208000100_visitas_cuotas.sql`, con la CLI (`supabase db push`) o con el editor SQL.
2. En el editor SQL, cargar la configuración. El secreto se genera en el momento y se guarda solo en Supabase y en el
   Worker:
   ```sql
   insert into visitas.settings (key, value) values ('environment', 'desarrollo'), ('blob_secret', encode(extensions.gen_random_bytes(32), 'hex'));
   ```
3. En **API settings → Exposed schemas**, agregar solo `visitas_api`. `visitas` queda privado.
4. En **Auth**, fijar el vencimiento del JWT en 900 s y desactivar el registro abierto (los usuarios los crea un
   administrador).
5. Crear los usuarios en Auth. Después, como administrador, asignarles perfil y alcance:
   ```sql
   select visitas_api.admin_set_profile('<uuid del usuario>', 'Nombre', 'tecnico', true);
   select visitas_api.admin_set_assignments('<uuid del usuario>', '[{"scope":"productor","value":"993"}]');
   ```
   El primer administrador se inserta directamente en `visitas.profiles` con el editor SQL.

### 2. Cloudflare

1. Habilitar R2 y crear el bucket **privado** `casur-visitas-originales-desarrollo`, sin dominio público.
2. Copiar `worker/wrangler.toml.example` como `wrangler.toml` y completar `SUPABASE_URL` (proyecto de Visitas) y
   `ALLOWED_ORIGINS` (origen HTTPS de la preview o de la PWA).
3. Cargar los secretos:
   ```bash
   wrangler secret put SUPABASE_PUBLISHABLE_KEY
   ```
   ```bash
   wrangler secret put BLOB_SIGNING_SECRET
   ```
   ```bash
   wrangler secret put FILE_URL_SECRET
   ```
   - `BLOB_SIGNING_SECRET` es el mismo valor que `visitas.settings.blob_secret`.
   - `FILE_URL_SECRET` es un valor aleatorio nuevo.
   - Si el proyecto firma con HS256, cargar también `SUPABASE_JWT_SECRET`. Con claves asimétricas no hace falta: se usa
     el JWKS.
4. Desplegar:
   ```bash
   wrangler deploy
   ```
   Comprobar que `GET /health` devuelve `{ok: true, environment: "desarrollo"}`.

### 3. PWA

En «Datos → Sincronización», ingresar la URL HTTPS del Worker e iniciar sesión con el usuario del técnico.

La franja «Entorno de DESARROLLO» confirma que los registros quedan separados de los operativos.
