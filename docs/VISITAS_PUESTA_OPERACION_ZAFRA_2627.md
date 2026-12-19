# Visitas · Puesta en operación oficial Zafra 2026/2027 · Limpieza integral

**Revisión 2 (19-Dic-2026).** Aplica la decisión definitiva del propietario: *todo lo existente hasta la congelación es de prueba*.

- Esta revisión reemplaza el plan anterior, que preveía una fecha de corte y un archivo permanente en Supabase.
- Producción sigue en App Maestra **1.7.4** · Visitas **1.10.0**. La PWA no cambia.
- **Estado: listo para ejecutar con prioridad.** Todavía no se ejecutó ninguna operación destructiva.
- Guía exacta para ChatGPT Work: [`infra/visitas/operacion/GUIA_WORK.md`](../infra/visitas/operacion/GUIA_WORK.md).

## 1. Decisiones del propietario y cómo se cumplen

| Decisión | Cómo se cumple |
|---|---|
| Retirar el 100 % de los registros de prueba | `03_limpieza.sql` retira **todos** los registros, activos y eliminados lógicamente. No hay fecha de corte. |
| Eliminar las fotos de prueba de R2, comprobando que son de Visitas | `r2-lote.mjs` toca solo las claves `originales/<2>/<sha256>` que escribe el Worker de Visitas y que figuran en la exportación (originales registrados y reservas). Antes de eliminar cada objeto exige que su copia local esté verificada por SHA-256. Los objetos ajenos al manifiesto no se tocan. |
| Limpiar los documentos y archivos locales de prueba | En cada equipo, con «Retirar datos del equipo». Eso borra registros, fotos, miniaturas, documentos, respaldos locales, cola, confirmaciones, sesión y cursor. |
| Desactivar los perfiles sintéticos y mantener activa la cuenta personal | `active = false`: los perfiles no se borran y Auth no se toca. La limpieza **exige** que al final quede activo solo el perfil personal. |
| Formalizar producción y quitar la advertencia legítimamente | `visitas.settings.environment = 'produccion'` y la variable `ENVIRONMENT` del Worker. La app oculta la franja solo cuando el servidor informa `produccion`. No se cambia código. |
| Conservar la infraestructura y US$0 | No se crean ni se borran proyectos, buckets, Workers ni servicios. |
| Respaldo externo temporal, íntegro, verificado y recuperable | Paso 3 (ver §3). Se elimina **solo** tras la aceptación definitiva y con autorización. |

## 2. Qué se limpia y qué se preserva

| Ámbito | Se limpia | Se preserva |
|---|---|---|
| Supabase · `visitas` | Todo `records` (incluidas las eliminaciones lógicas), `blob_grants`, `blobs` y `quota_reservations`. Los perfiles sintéticos pasan a inactivos. | La estructura (esquemas, funciones, RLS) y `catalog_*` (Maestro). El perfil personal y sus asignaciones. `settings` (secreto y topes). **`ops_usage`**, que son los contadores reales de operaciones R2 del mes. **`audit`**, con una constancia añadida. **`change_seq`**, que no se reinicia. |
| Supabase · Auth | — | Todo, incluidas la cuenta personal y las cuentas de otras aplicaciones del proyecto compartido |
| R2 | Los objetos del manifiesto: originales de fotos y copias de prueba | El bucket y cualquier objeto fuera del manifiesto |
| Worker | — | Código, secretos, CORS (`ALLOWED_ORIGINS`) y `ACCEPT_DOCUMENTS` desactivado. Solo cambia `ENVIRONMENT`. |
| Cada equipo · IndexedDB `casur-visitas` | Registros, fotos, miniaturas, documentos, respaldos locales, cola, conflictos, confirmaciones, sesión, cursor y bloqueo | `deviceId` y las preferencias (mapa, GPS, favoritos) |
| Cada equipo · fuera de Visitas | — | Los datos de los demás módulos, el Maestro, los catálogos, las geometrías, el aforo, los históricos y el Service Worker, que mantiene el funcionamiento offline |

**Cálculo del almacenamiento, sin falsear el consumo:**

1. **Durante la transición.** Mientras los objetos sigan en R2 (entre los pasos 5 y 7), la base de bytes los incluye, porque siguen ocupando espacio.
2. **Al terminar.** Una vez eliminados, `04_base_r2.sql` fija la base en lo que **mide el panel de R2**, descontando los originales operativos si ya hubiera alguno.
3. **Contadores mensuales.** Los de operaciones (`ops_usage`) no se tocan.

## 3. Respaldo externo temporal

Se guarda **fuera** de Supabase y R2: en el equipo de Work y, en una copia, en el almacenamiento personal del propietario.

| Pieza | Herramienta | Verificación |
|---|---|---|
| Volcado completo de `visitas` y `visitas_api` | `pg_dump` (DOCUMENTOS_WORK §2) | Restauración aislada con huella idéntica (`verificar-respaldo.mjs`). Es **secreto**, porque incluye `blob_secret`. |
| Exportación dirigida | `02_exportar.sql` produce `exportacion.json` con registros, originales, posesiones, reservas, perfiles, base de bytes y huella MD5 | La limpieza exige que el estado coincida exactamente con ella (conteos, MD5 y última secuencia) |
| Objetos de R2 | `r2-lote.mjs respaldar` y `verificar` | Cada archivo se verifica por SHA-256 y tamaño, y se guarda un informe JSON |
| Cada equipo | «Exportar todo» en la app, más «Comprobar» | Instantánea ZIP v4 verificada; la retirada la exige |

## 4. Orden de ejecución (obligatorio)

| Paso | Quién | Acción | Si falla |
|---|---|---|---|
| 0 | Propietario | Autoriza. **Congelación:** desde aquí no se registra nada. | — |
| 1 | Propietario | En cada equipo: «Sincronizar ahora» hasta tener 0 pendientes, 0 errores y 0 conflictos; descartar formularios abiertos; «Recuperar todos» en la cuarentena. | No seguir. El servidor no cambió nada. |
| 2 | Work | `01_inventario.sql`, de solo lectura. Elegir `admin_id` y los perfiles sintéticos. | — |
| 3 | Work y propietario | Respaldo (§3). En los equipos, el ZIP comprobado. | Sin respaldo verificado no se continúa. |
| 4 | Propietario | En cada equipo: **Retirar datos del equipo**. | Si un equipo no puede retirarse, ver §5. **No pasar al paso 5.** |
| 5 | Work | `03_limpieza.sql`: una transacción que se detiene sin cambios si algo difiere de la exportación. | Nada cambió. Repetir desde el paso 2 si la congelación se rompió. |
| 6 | Work | `ENVIRONMENT=produccion` en el Worker y comprobar `/health`. | Sin riesgo para los datos: la app toma el entorno de la base. Reintentar. |
| 7 | Work | `r2-lote.mjs eliminar --autorizado`. | Fallo parcial: repetir la orden, que es idempotente. Los objetos huérfanos no los usa ningún registro y siguen contados en la base transitoria. |
| 8 | Work | `04_base_r2.sql` con los bytes que muestra el panel de R2. | Repetir con la medición corregida. |
| 9 | Work y propietario | `05_verificacion.sql` (todo en `t`), `/health`, huella y panel de R2. En cada equipo: iniciar sesión; la app arranca **vacía** y **sin franja**. | Informar. No crear registros de validación. |
| 10 | Propietario | **Primer registro operativo personal.** Validación real: un hallazgo con foto sin conexión, luego con conexión; aparece en la PC; Work confirma `environment = produccion`. | — |
| 11 | Propietario | Aceptación definitiva. Con autorización, Work elimina el respaldo temporal y el propietario borra sus ZIP. | — |

## 5. Fallos parciales entre Supabase, R2 y equipos

| Situación | Efecto | Tratamiento |
|---|---|---|
| Un equipo no llega a 0 pendientes o no se retira | Ninguno en el servidor | Resolver los conflictos («usar la del servidor») y repetir. No limpiar Supabase mientras quede un equipo sin retirar. |
| Un equipo tiene documentos de otra identidad (una cuenta sintética usada en ese equipo) | Esos documentos impiden el nuevo ingreso | Detectarlo en el paso 1. Antes de desactivar ese perfil, se entra con esa identidad y se retira. Si no es posible, ver la fila siguiente. |
| Aparece después un equipo olvidado con datos viejos | No puede subirlos: el servidor rechaza el entorno anterior, su perfil sintético está inactivo y su identidad ya no coincide (OTHER_OWNER). Sus datos quedan solo en ese equipo. | Exportar el ZIP y, con autorización del propietario, borrar los datos del sitio en ese navegador. Ojo: eso borra también los datos locales de otros módulos de ese navegador. Opcional, con autorización: Work cierra todas las sesiones de la cuenta personal. |
| La limpieza de Supabase falla | Transacción revertida: nada cambió | Corregir y repetir desde el paso 2 |
| Supabase quedó limpio pero R2 a medias | Objetos huérfanos sin registros; la cuota sigue siendo correcta | Repetir `eliminar` |
| Se eliminó en R2 algo que hacía falta | — | `r2-lote.mjs restaurar` desde el respaldo verificado |
| Hay que deshacer todo | — | 1) `r2-lote.mjs restaurar`. 2) `06_recuperacion.sql` (registros idénticos, con un número de cambio nuevo). 3) `ENVIRONMENT=desarrollo`. 4) Los equipos vuelven a entrar. Se detiene si ya hay registros operativos. Último recurso: el `pg_dump`. |

## 6. Pruebas automatizadas

El archivo es `infra/visitas/tests/operacion-zafra.test.mjs`. Ejecuta `psql` real sobre PostgreSQL 16 y 17, con migraciones y propuestas como en QA, y un R2 simulado. Resultado: **8/8 en las dos versiones**.

1. El inventario y la exportación no cambian nada, y la exportación no contiene secretos ni correos.
2. El respaldo de R2 se verifica por SHA-256, es idempotente, detecta y repara una copia dañada, y solo acepta el bucket de Visitas.
3. La limpieza se detiene sin cambios si la congelación se rompe, si quedaría otro perfil activo o si se marca el perfil personal como sintético.
4. Tras la limpieza:
   - todo queda en cero, incluidas posesiones y reservas;
   - los contadores mensuales y la auditoría (más la constancia) se conservan;
   - la secuencia no se reinicia y los perfiles no se borran;
   - `me()` informa `produccion` y la base de bytes transitoria es honesta;
   - un cambio con el entorno anterior se **rechaza**;
   - un perfil sintético ya no puede escribir;
   - un equipo nuevo no recibe nada;
   - la limpieza no puede repetirse.
5. R2:
   - la eliminación exige `--autorizado`;
   - un fallo parcial se resuelve con un reintento;
   - el objeto ajeno queda intacto.
6. La base de bytes definitiva queda bien calculada y la verificación final da todo en `t`.
7. La recuperación:
   - se niega si ya hay registros operativos;
   - restaura R2 y Supabase de forma idéntica: perfiles, reservas y entorno incluidos;
   - los equipos vuelven a recibir los registros.

## 7. Riesgos residuales

- **Ejecución real.** Las pruebas no certifican Supabase y Cloudflare reales; las órdenes de Wrangler (`r2 object get|delete|put --remote`) se ensayaron contra un simulador. Por eso el respaldo se verifica antes de eliminar, cada eliminación se comprueba después y todo es repetible.
- **Supabase Free.** No ofrece respaldos descargables automáticos y pausa el proyecto tras una semana sin uso. Recomendación: un `pg_dump` semanal y un ZIP semanal.
- **Nombres heredados.** `casur-visitas-14-qa` y `…-originales-desarrollo` quedan como están. Es solo estético.
- **Soportes documentales.** Siguen siendo solo locales. La sincronización documental remota sigue desactivada.
