# Cosecha · servicio de sincronización (propuesta)

**Nada de esta carpeta está aplicado en producción.** Cada paso necesita autorización expresa del propietario. Presupuesto: US$0.
Descripción funcional y riesgos: `docs/COSECHA_2_0.md` § 4.

## Contenido

| Ruta | Para qué |
|---|---|
| `supabase/propuestas/20261226000100_cosecha_sync.sql` | Migración aditiva: esquemas `cosecha` y `cosecha_api` |
| `supabase/propuestas/20261226000100_cosecha_sync.rollback.sql` | Reversión: elimina solo esos dos esquemas |
| `supabase/provision/01_miembro.sql` | Alta o cambio de rol de una persona |
| `supabase/provision/02_verificacion.sql` | Controles de solo lectura después de aplicar |
| `dev/emulador.mjs` | PostgreSQL local y una API equivalente, para pruebas |
| `tests/` | 50 comprobaciones: migración, permisos y sincronización |

## Pruebas locales

Usan las dependencias de Visitas (`npm ci --prefix infra/visitas`), PostgreSQL 16 y root.

```bash
cd infra/visitas && node --test ../cosecha/tests/*.test.mjs
```

En la batería: `python3 tools/bateria-visitas.py /tmp/qa backend-cosecha qa-cosecha-maestro`.

## Puesta en marcha (cuando se autorice)

1. **Respaldo.** Tener el respaldo vigente del proyecto. La migración no toca otros esquemas, pero el proyecto es compartido.
2. **Migración.** `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/propuestas/20261226000100_cosecha_sync.sql`.
   Se detiene sin cambios si `cosecha` o `cosecha_api` ya existen.
3. **API.** En Settings → API → Exposed schemas, **agregar** `cosecha_api` y conservar los que ya están. `cosecha` no se expone.
   Comprobar después que Visitas, Riego e Inventario siguen respondiendo.
4. **Personas.** Por cada una, con su cuenta ya creada:
   `psql "$DATABASE_URL" -v correo='…' -v nombre='…' -v rol='administrador|operador|consulta' -f supabase/provision/01_miembro.sql`.
   El correo y el nombre no se guardan en el repositorio.
5. **Verificación.** `psql "$DATABASE_URL" -f supabase/provision/02_verificacion.sql`: todos los controles en `t`.
6. **Aplicación.** Completar `core/harvest/sync-config.js` con la dirección del proyecto y su clave pública (nunca una clave de servicio),
   subir la versión y publicar con el procedimiento de `AGENTS.md`.
7. **Primera carga.** Quien administra carga una vez las tres fuentes en un equipo. Los demás las reciben al iniciar sesión.

## Reversión

- **Apagar sin tocar el servidor:** publicar `sync-config.js` vacío. Los equipos siguen con sus datos locales y con el respaldo por archivo.
- **Retirar del servidor:** exportar los registros si se quieren conservar y después
  `psql "$DATABASE_URL" -v confirmar=si -f supabase/propuestas/20261226000100_cosecha_sync.rollback.sql`. Sin `confirmar=si` se niega si hay datos.
  Quitar `cosecha_api` de los esquemas expuestos, conservando los demás.

## Límites

- No se probó contra el servicio real. El emulador reproduce la autenticación por contraseña, los encabezados de esquema y las tres funciones.
- Quitar el acceso a una persona es `activo = false` en `cosecha.miembros`; lo que ya recibió queda en su equipo.
- Los registros no se borran por diseño. Si hubiera que retirar uno, es una operación manual sobre la base, con autorización específica.
