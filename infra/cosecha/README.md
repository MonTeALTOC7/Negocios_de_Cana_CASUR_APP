# Cosecha · distribución de datos oficiales (propuesta, sin activar)

**Nada de esta carpeta está aplicado en producción.** Cada paso de la puesta en marcha necesita autorización expresa del propietario. Presupuesto: US$0.

## Cómo funciona

- **Una computadora administra; todos los demás consultan.** Quien consulta no crea cuenta, no inicia sesión y no toca nada: abre la app.
- Al guardar una báscula, un cierre, un área o un bloque, la computadora publica ese registro sola. No hay JSON que generar, commit, PR ni versión nueva.
- Cada equipo pregunta si hay algo nuevo al abrir la app, al entrar a Cosecha, al volver la conexión, al volver a la app y cada cinco minutos. La
  pregunta pesa unos bytes; si hay algo, descarga solo lo que falta. Con la app cerrada no se actualiza: lo hace al abrirla.
- **Todo o nada:** cada registro está encadenado con el anterior (SHA-256). El equipo rehace la cadena antes de guardar. Si algo falta, está dañado o es anterior,
  no aplica nada y sigue con lo último válido, también sin conexión. Una publicación grande viaja en tandas y los demás la ven recién cuando está completa.
- Se distribuyen los registros, no los resultados: cada equipo calcula con el mismo motor y da los mismos informes. El plan y diciembre siguen llegando con el Maestro;
  si alguien cargó esos archivos en la computadora, también se publican.
- **Lectura pública**, por decisión del propietario: incluye nombres de productores, haciendas, contratistas, guías, jaulas y toneladas. No incluye operadores, correos ni quién publicó.
- **Escritura** solo con una cuenta dada de alta; lo comprueba el servidor. Sirve la cuenta que ya se usa en Visitas, también desde el teléfono propio.

Por qué así: reutiliza la propuesta anterior y el Supabase que ya se usa. Un JSON único obligaría a descargar toda la zafra en cada cambio y no guardaría la historia
que necesita la auditoría. El mecanismo de Riego comparte una contraseña y reemplaza el maestro entero: acá cada persona tiene su cuenta y solo se agrega.

## Contenido

| Ruta | Para qué |
|---|---|
| `supabase/propuestas/20261226000100_cosecha_sync.sql` | Migración aditiva: esquemas `cosecha` y `cosecha_api` |
| `supabase/propuestas/20261226000100_cosecha_sync.rollback.sql` | Reversión: elimina solo esos dos esquemas |
| `supabase/provision/01_miembro.sql` | Alta de quien administra |
| `supabase/provision/02_verificacion.sql` | Controles de solo lectura después de aplicar |
| `dev/emulador.mjs` | PostgreSQL local y una API equivalente, para pruebas |
| `tests/` | 62 comprobaciones: migración, permisos y distribución |

## Pruebas locales

Usan las dependencias de Visitas (`npm ci --prefix infra/visitas`), PostgreSQL 16 y root.

```bash
cd infra/visitas && node --test ../cosecha/tests/*.test.mjs
```

En la batería: `python3 tools/bateria-visitas.py /tmp/qa backend-cosecha qa-cosecha-maestro`.

## Puesta en marcha (cuando se autorice)

Qué se autoriza: **A** los pasos 2 a 5, sobre el Supabase compartido; **B** la PR del paso 6. Los datos los publica el propietario en el paso 7.

1. **Respaldo de la computadora.** Cosecha → Datos → «Guardar respaldo en este equipo». Guardar el archivo también fuera de la computadora. La app lo vuelve a leer y lo compara
   con lo guardado antes de darlo por bueno. Para ensayar la recuperación: abrir la app en otro navegador, Datos → «Elegir el paquete», y comparar las cifras de Avance.
2. **Migración.** En Supabase → SQL Editor, pegar entero `20261226000100_cosecha_sync.sql` y ejecutarlo. Se detiene sin cambios si `cosecha` o `cosecha_api` ya existen. No toca otros esquemas.
   Con psql: `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/propuestas/20261226000100_cosecha_sync.sql`.
3. **API.** Settings → API → Exposed schemas: **agregar** `cosecha_api` y conservar los que ya están. `cosecha` no se expone. Comprobar que Visitas, Riego e Inventario siguen respondiendo.
4. **Administración.** Con la cuenta que ya existe, en el SQL Editor (sin guardar la consulta, para no dejar el correo escrito):

   ```sql
   insert into cosecha.miembros (user_id, nombre, rol)
   select id, 'Administración', 'administrador' from auth.users where lower(email) = lower('EL_CORREO');
   ```

   Con psql: `01_miembro.sql`. Solo hace falta para quien administra.
5. **Verificación.** Ejecutar `02_verificacion.sql`: los siete controles en `true` y una persona que administra.
6. **Aplicación.** PR que completa `core/harvest/sync-config.js` con la dirección del proyecto y su clave **pública** (nunca una de servicio), ajusta la prueba que hoy exige que esté vacía
   (`tests/cosecha-integracion.test.mjs`), sube la versión y se publica con el procedimiento de `AGENTS.md`.
7. **Primera publicación.** En la computadora principal, y antes que en ningún otro equipo: aceptar la actualización → Cosecha → Datos → «Administrar desde este equipo» → entrar.
   La app muestra qué va a publicar (cargas, boletos, toneladas, cierres, áreas, bloques), exige el respaldo y recién entonces deja publicar.
8. **Comprobar** en un teléfono sin cuenta que Avance muestra las mismas toneladas, el mismo corte y los mismos finalizados.

Hasta el paso 7 cada equipo sigue trabajando con lo suyo. Desde ahí, los que no administran usan lo oficial; si tenían datos propios, quedan guardados aparte.

## Reversión

- **Apagar sin tocar el servidor:** publicar `sync-config.js` vacío. Cada equipo sigue con todo lo que tiene guardado y vuelve a poder editar.
- **Retirar del servidor:** exportar los registros si se quieren conservar y después
  `psql "$DATABASE_URL" -v confirmar=si -f supabase/propuestas/20261226000100_cosecha_sync.rollback.sql`. Sin `confirmar=si` se niega si hay datos.
  Quitar `cosecha_api` de los esquemas expuestos, conservando los demás.
- **Volver a crear el servicio desde cero:** cambiar `epoch` en `sync-config.js`. Sin eso los equipos rechazan la publicación nueva por ser anterior a la que ya tienen.

## Límites

- No se probó contra el servicio real. El emulador reproduce la autenticación, los roles, los esquemas y las tres funciones sobre PostgreSQL.
- Tope propio de 80 MB de los 500 MB del plan gratuito, y 3 MB por registro. Medido con una báscula real: 1,146 boletos ocupan 292 KB; una zafra de 20,000, unos 5.0 MB.
- La lectura es pública: cualquiera con la dirección puede pedir los datos. El plan gratuito limita la transferencia mensual (5 GB); un equipo nuevo descarga la zafra una vez y después solo lo nuevo.
- Los registros no se borran por diseño. Si hubiera que retirar uno, es una operación manual sobre la base, con autorización específica.
- Quitar el permiso a una persona es `activo = false` en `cosecha.miembros`.
