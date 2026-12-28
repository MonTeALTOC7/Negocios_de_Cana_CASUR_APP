# Cosecha · distribución de datos oficiales

Qué está aplicado y qué falta: `docs/VISITAS_CONTINUIDAD.md` § 1 y § 6. Cada paso de la puesta en marcha necesita autorización expresa del propietario. Presupuesto: US$0.

## Cómo funciona

- **Una computadora administra; todos los demás consultan.** Quien consulta no crea cuenta, no inicia sesión y no toca nada: abre la app.
- Al guardar una báscula, un cierre, un área o un bloque, la computadora publica ese registro sola. No hay JSON que generar, commit, PR ni versión nueva.
- Cada equipo pregunta si hay algo nuevo al abrir la app, al entrar a Cosecha, al volver la conexión, al volver a la app y cada cinco minutos. La
  pregunta pesa unos bytes; si hay algo, descarga solo lo que falta. Con la app cerrada no se actualiza: lo hace al abrirla.
- **Todo o nada:** cada registro está encadenado con el anterior (SHA-256). El equipo rehace la cadena antes de guardar. Si algo falta, está dañado o es anterior,
  no aplica nada y sigue con lo último válido, también sin conexión. Una publicación grande viaja en tandas y los demás la ven recién cuando está completa.
- Se distribuyen los registros, no los resultados: cada equipo calcula con el mismo motor y da los mismos informes. El plan y diciembre siguen llegando con el Maestro;
  si alguien cargó esos archivos en la computadora, también se publican.
- **Lectura pública**, por decisión del propietario: incluye productores, haciendas, contratistas, guías, jaulas, equipos de transporte y toneladas, y también los nombres de los archivos cargados, de los bloques y de los
  equipos, y los motivos que se escriben al corregir un área. No incluye operadores, correos ni quién publicó. Como los registros no se borran, no conviene escribir datos personales en esos textos.
- **Escritura** solo con una cuenta dada de alta; lo comprueba el servidor. Sirve la cuenta que ya se usa en Visitas, también desde el teléfono propio.

Por qué así: reutiliza la propuesta anterior y el Supabase que ya se usa. Un JSON único obligaría a descargar toda la zafra en cada cambio y no guardaría la historia
que necesita la auditoría. El mecanismo de Riego comparte una contraseña y reemplaza el maestro entero: acá cada persona tiene su cuenta y solo se agrega.

## Contenido

| Ruta | Para qué |
|---|---|
| `supabase/propuestas/20261226000100_cosecha_sync.sql` | Migración aditiva: esquemas `cosecha` y `cosecha_api` |
| `supabase/propuestas/20261226000100_cosecha_sync.rollback.sql` | Reversión para el SQL Editor: elimina solo esos dos esquemas |
| `supabase/provision/01_miembro.sql` | Alta de quien administra, para el SQL Editor |
| `supabase/provision/02_verificacion.sql` | Controles de solo lectura después de aplicar |
| `dev/emulador.mjs` | PostgreSQL local y una API equivalente, para pruebas |
| `tests/` | 66 comprobaciones: migración, permisos y distribución |

## Pruebas locales

Usan las dependencias de Visitas (`npm ci --prefix infra/visitas`), PostgreSQL 16 y root.

```bash
cd infra/visitas && node --test ../cosecha/tests/*.test.mjs
```

En la batería: `python3 tools/bateria-visitas.py /tmp/qa backend-cosecha qa-cosecha-maestro`.

## Puesta en marcha

Qué se autoriza: **A** los pasos 2 a 6, sobre el Supabase compartido; **B** la PR del paso 7. Los datos los publica el propietario en el paso 8. **El orden importa:** `cosecha_api` se expone
cuando ya existe y la verificación aprobó. Un esquema expuesto que no existe deja sin API a **todo** el proyecto, con Visitas, Riego e Inventario (503 `PGRST002`).

1. **Respaldo de la computadora.** Cosecha → Datos → «Guardar respaldo en este equipo». Guardar el archivo también fuera de la computadora. La app lo vuelve a leer y lo compara
   con lo guardado antes de darlo por bueno.
2. **Migración.** Supabase → SQL Editor → consulta nueva y vacía. Pegar **entero** `20261226000100_cosecha_sync.sql`, sin dejar texto seleccionado, y «Run». Resultado: «Success. No rows returned».
   Se aplica completa o no deja nada, y se detiene si `cosecha` o `cosecha_api` ya existen. No debe aparecer «Potential issue detected»: si aparece, «Cancel» y revisar.
3. **Administración.** Pegar `01_miembro.sql` con el correo de la cuenta que ya se usa en Visitas. Resultado: «Alta correcta», 1. Si el correo no coincide, avisa y no agrega a nadie.
   Después, borrar esa consulta del editor: tiene el correo escrito. Solo hace falta para quien administra.
4. **Verificación.** Pegar `02_verificacion.sql`: los ocho controles en `true` y una persona que administra. Con algún `false`, no seguir:
   comprobar que `cosecha_api` no esté expuesto, pegar la reversión con `api_retirada` en `si` (todavía no hay registros) y volver al paso 2.
5. **API.** Settings → Integrations → Data API → Settings → **Exposed schemas**: tocar solo `cosecha_api` y «Save». Los que ya tienen tilde se conservan; `cosecha` no se expone. Si se destilda
   otro por error, «Cancel». No tocar «Exposed tables» ni «Exposed functions»: las funciones de Cosecha salen ahí con una advertencia y es lo esperado. Si `cosecha_api` no figura en la
   lista, la migración no se aplicó.
6. **Comprobar los otros módulos.** Visitas, Riego e Inventario abren y sincronizan. **Si alguno deja de responder: quitar `cosecha_api` de esa lista y «Save».**
7. **Aplicación.** Publicar la PR que completa `core/harvest/sync-config.js` con la dirección del proyecto y su clave **pública** (nunca una de servicio). Funciona solo en la dirección publicada:
   una copia local, de prueba o de otro sitio trabaja sin servicio.
8. **Primera publicación.** En la computadora principal, y antes que en ningún otro equipo: aceptar la actualización → Cosecha → Datos → «Administrar desde este equipo» → entrar.
   La app muestra qué va a publicar (cargas, boletos, toneladas, cierres, áreas, bloques), exige el respaldo y recién entonces deja publicar.
9. **Comprobar** en un teléfono sin cuenta que Avance muestra las mismas toneladas, el mismo corte y los mismos finalizados.

Hasta el paso 8 cada equipo sigue trabajando con lo suyo. Desde ahí, los que no administran usan lo oficial; si tenían datos propios, quedan guardados aparte.

Si la app publicada dice todo el tiempo «El servicio no respondió», revisar el paso 5. El Security Advisor de Supabase marca como advertencia las funciones de `cosecha_api`: es el diseño elegido
(lectura pública, escritura comprobada por el servidor); aplicar la corrección que sugiere cortaría la lectura.

## Reversión

- **Apagar sin tocar el servidor (primera medida):** publicar `sync-config.js` con `PUBLISHED = {url: '', key: ''}`. Cada equipo conserva todo lo que tiene guardado y vuelve a poder editar.
  Las pruebas aceptan ese estado sin cambios. También sirve `node tools/preparar-reversion.mjs aa78acb CARPETA 1.29.0 1.22.2`. **Un equipo que tenía datos propios vuelve a sumarlos**, así que puede mostrar cifras distintas: mientras dure, vale lo
  que muestre la computadora principal. Para cortar el servicio sin cambiar cifras, quitar `cosecha_api` de Exposed schemas: cada equipo sigue con lo último oficial y dice «Actualización pendiente».
- **Retirar del servidor, en este orden:** 0) publicar la app con el servicio apagado; 1) para conservar los registros, en la computadora que administra: Cosecha → Datos → «Guardar respaldo en este
  equipo» (con el servicio activo está en «Respaldo y paso manual entre equipos»); 2) quitar `cosecha_api` de Exposed schemas, conservando los demás, y «Save»; 3) comprobar que los otros
  módulos responden; 4) pegar `20261226000100_cosecha_sync.rollback.sql` en el SQL Editor, con las dos confirmaciones que pide. Se niega si `cosecha_api` no se retiró o si hay registros sin
  confirmar. Ahí sí aparece el aviso de operación destructiva. Borrar los esquemas con `cosecha_api` todavía expuesto deja sin API a todos los módulos.
- **Volver a crear el servicio desde cero:** cambiar `epoch` en `sync-config.js`. Sin eso los equipos rechazan la publicación nueva por ser anterior a la que ya tienen.

## Límites

- El 28-Dic-2026 se verificó la lectura pública real de estado y traer tras la provisión autorizada; ese día el propietario hizo la primera publicación de los datos reales y confirmó su recepción en un teléfono. Antes se probó con PostgREST auténtico (13.0.7 y 14.12), el programa que usa Supabase para su API, y con PostgreSQL 15, 16 y 17 con un rol sin privilegios de administrador
  total, como el del panel. El emulador de las pruebas usa los mismos códigos de respuesta.
- Tope propio de 80 MB **de contenido** y 3 MB por registro, sobre los 500 MB del plan gratuito. En disco ocupa más: 2.6 veces con decisiones cortas. Conviene mirar el tamaño de la base cada tanto. Medido con una báscula real: 1,146 boletos ocupan 292 KB; una zafra de 20,000, unos 5.0 MB.
- La lectura es pública: cualquiera con la dirección puede pedir los datos. Un equipo nuevo descarga la zafra una vez y después solo lo nuevo.
- **La transferencia mensual (5 GB en el plan gratuito) la comparten todos los módulos.** Alguien que descargue los datos públicos muchas veces a propósito podría agotarla (unas 1,250 descargas de 4 MB) y
  Supabase podría restringir también Visitas, Riego e Inventario. Conviene revisar el consumo en el panel la primera semana. Ante un abuso, quitar `cosecha_api` de los expuestos: cada equipo sigue con lo que tiene.
- Los registros no se borran por diseño. Si hubiera que retirar uno, es una operación manual sobre la base, con autorización específica.
- Quitar el permiso a una persona es `activo = false` en `cosecha.miembros`.
