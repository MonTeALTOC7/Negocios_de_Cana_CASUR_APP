# Visitas · Puesta en operación Zafra 2026/2027

Fecha: 19-Dic-2026. Producción: App Maestra **1.7.4** · Visitas **1.10.0** (sin cambios: este plan no toca la PWA).
Estado: **PLAN para autorizar. No se ejecutó ninguna eliminación ni cambio en Supabase, R2, Worker ni equipos.**
Guía operativa para ChatGPT Work: [`infra/visitas/operacion/GUIA_WORK.md`](../infra/visitas/operacion/GUIA_WORK.md).

## 1. Diagnóstico

Hoy hay **un solo backend**, el de QA, que ya funciona para el propietario:

- **Supabase:** el proyecto compartido `fbatjsbdybliradxjhdm`, con los esquemas `visitas` y `visitas_api`. Además tiene aplicadas la propuesta documental r3 y la 20261211.
- **Worker:** `casur-visitas-14-qa`. ChatGPT Work ya corrigió el CORS para el origen de producción.
- **Bucket R2:** `casur-visitas-originales-desarrollo`, privado.

Ese backend está configurado como entorno **«desarrollo»**. Por eso la app muestra la franja «Entorno de DESARROLLO · registros de prueba, no operativos».

La app ya tiene los mecanismos de separación que se necesitan. **No hace falta cambiar código:**

| Mecanismo existente | Qué garantiza |
|---|---|
| `visitas.settings.environment` y la columna `environment` de cada registro (la sella el servidor) | Separa lo de prueba de lo operativo. `visitas_api.push` **rechaza** cambios que vengan de otro entorno. |
| Identidad del equipo = usuario + entorno + servidor | Un equipo con datos de «desarrollo» no puede mezclarlos con una sesión de «producción». Devuelve OTHER_OWNER. |
| «Retirar datos del equipo» (F0-R1) | Limpia el equipo solo si todo está confirmado en el servidor o cubierto por un ZIP comprobado. No existe borrado forzado. |
| Respaldo ZIP v4 y huella más `pg_dump` (DOCUMENTOS_WORK §2) | Permiten respaldos verificables en el equipo y en el servidor. |
| Franja de entorno (`app.js`) | Se oculta **solo** cuando el servidor informa `produccion`. Ocultarla no requiere tocar código. |

**Lo que falta resolver:**

1. **`pull` no filtra por entorno.** Un equipo que entra de nuevo descarga todo lo que esté en `visitas.records`. Por eso los registros de prueba deben salir de la tabla viva; basta con cambiar el entorno para que no vuelvan a subir, pero no para que dejen de bajar.
2. **Los datos de prueba siguen en cada equipo.** Están en IndexedDB y en la cola. Cada equipo debe retirarlos con el flujo existente.
3. **El orden es obligatorio.**
   - Los equipos se retiran **antes** de cambiar el entorno del servidor.
   - Después del cambio, la reautenticación con la identidad «desarrollo» ya no es posible, y un equipo que no se retiró queda bloqueado.

## 2. Inventario

Cifras de referencia de Work al 15-Dic: 11 registros, 24 archivos y 4 perfiles. **Deben actualizarse** con el paso 1 de la guía de Work. No las inventé ni las verifiqué hoy: no tengo acceso a QA.

### 2.1 Servidor (Supabase, esquema `visitas`)

| Objeto | Contenido | Clase | Destino en la transición |
|---|---|---|---|
| `records` (visits, findings, followups, photos) | Registros. Incluye las **eliminaciones lógicas** (`deleted = true`). | Prueba u operativo, según el corte | Los de prueba se **mueven** a `visitas_archivo.records` (copia íntegra con MD5). Los operativos se quedan y se reclasifican. |
| `change_seq` | Número de cambio; los cursores de los equipos dependen de él | Configuración | **No se reinicia** |
| `blobs`, `blob_grants`, `quota_reservations`, `ops_usage` | Originales registrados, posesiones, reservas y uso mensual | Configuración y cuota | **No se tocan.** Así se mantiene veraz la cuota de R2 y la reversión es posible. |
| `audit` | Bitácora | Trazabilidad | Se conserva y se agrega la constancia de la transición |
| `settings` | `environment`, `blob_secret`, `r2_baseline_bytes`, topes | Configuración | Solo cambia `environment` de `desarrollo` a `produccion` |
| `profiles`, `assignments` | Perfil personal (admin) y perfiles sintéticos | Configuración | Personal: intacto. Sintéticos: **se desactivan** (`active = false`), no se borran. |
| `catalog_haciendas`, `catalog_suertes` | Catálogo del Maestro | Oficial | **No se tocan** |
| `auth.users` (proyecto compartido) | Cuentas | Cuenta personal y otras apps | **No se tocan** |

### 2.2 Cloudflare

| Objeto | Clase | Destino |
|---|---|---|
| Objetos de R2 (`originales/xx/sha256`), incluidos los de prueba de conectividad | Prueba y operativos | **No se borra ningún objeto ni el bucket.** Los de prueba quedan como archivo, sin registro vivo que los use. |
| Worker: código, secretos, `ALLOWED_ORIGINS` (CORS), `ACCEPT_DOCUMENTS` (desactivado) | Configuración | Sin cambios |
| Variable `ENVIRONMENT` del Worker | Configuración | Pasa a `produccion`, para que `/health` y los metadatos de R2 coincidan con la base |

### 2.3 Cada equipo (teléfono y PC)

| Ubicación | Contenido | Destino |
|---|---|---|
| IndexedDB `casur-visitas`: visits, findings, followups, photos | Registros y fotos de prueba | Respaldo ZIP y después **Retirar datos del equipo** |
| documents, backups | Soportes documentales (solo locales) y respaldos | Los propios se retiran si un ZIP comprobado los cubre. Los de cuarentena se **conservan** y bloquean el nuevo ingreso, así que antes se usa «Recuperar todos». |
| outbox, syncState | Cola de envío y confirmaciones | Debe quedar en 0 pendientes. La retirada la vacía. |
| settings: sesión y cursor `since`, `deviceOwner`, `docReplay`, `localLock`, `lastSync*` | Identidad y cursores | Los borra la retirada |
| settings: `deviceId` y preferencias (mapa, GPS, favoritos) | Configuración del equipo | Se conservan |
| localStorage `casur-visitas-pendiente:*` | Formularios sin guardar | Deben quedar en 0: bloquean la retirada |
| Fuera de la app: ZIP exportados y carpeta de documentos | Archivos del propietario | No se tocan; son el respaldo |
| Datos de otros módulos, Maestro Central y catálogos | Oficiales | No se tocan |

## 3. Estrategia recomendada

**Opción A (recomendada): formalizar el mismo backend como entorno operativo personal.**

- Cuesta US$0, sin servicios nuevos.
- Conserva la autenticación, la cuenta personal, el CORS, el catálogo y toda la configuración que ya funciona.
- Los datos de prueba se **archivan**: no se destruyen.

| Opción | Ventaja | Por qué no se recomienda |
|---|---|---|
| B. Proyecto Supabase, bucket y Worker nuevos | Separación física total | Hay que repetir migraciones, propuestas, secretos, CORS y catálogo. El plan Free limita la cantidad de proyectos, y el nuevo se pausa por inactividad igual que el actual. Hay más puntos de falla el día del corte. |
| C. Solo filtrar por entorno en el SQL de `pull` | No mueve datos | Cambia el código del servidor y deja los datos de prueba vivos. Una edición de un id antiguo devolvería datos de prueba como «conflicto». |

**Corte:** es el instante desde el que todo lo registrado es operativo. La propuesta es **19-Dic-2026 00:00 de Managua = `2026-12-19T06:00:00Z`**, a confirmar.

- La «fecha efectiva» de un registro es la más antigua entre su llegada al servidor y su creación en el equipo.
- Lo capturado sin conexión antes del corte es de prueba, aunque se haya enviado después.
- El inventario lista todo, registro por registro, para que el propietario confirme. Los casos puntuales se corrigen con `conservar` y `archivar`.

**Si hoy se registran operaciones reales antes de terminar la transición:** se registran con normalidad, después del corte, y se sincronizan.

- Quedan clasificadas como operativas y no se archivan.
- Tras la retirada y el nuevo ingreso, el equipo las vuelve a descargar con sus fotos.
- La única regla: **no hacer pruebas después del corte.**

## 4. Procedimiento de transición

Cada fase termina en un punto de control.

| Fase | Quién | Qué | Reversible |
|---|---|---|---|
| **0. Autorización** | Propietario | Confirma el corte, la lista de equipos, los perfiles sintéticos que se desactivan y si algún documento local de prueba debe conservarse. Autoriza las fases 4 y 5. | — |
| **1. Inventario** | Work (servidor), propietario (equipos) | `01_inventario.sql`, de solo lectura. En cada equipo, en «Datos»: anotar registros, fotos, documentos, cuarentena, respaldos, cola y formularios. El propietario revisa la lista F y confirma `a_archivar`. | No cambia nada |
| **2. Respaldo** | Work y propietario | Servidor: `pg_dump` de `visitas` y `visitas_api`, huella y restauración aislada verificada (`verificar-respaldo.mjs`); conteo de objetos y bytes de R2. Equipos: «Exportar todo» y comprobar el ZIP. Guardar copias en dos lugares. | No cambia nada |
| **3. Congelamiento** | Propietario | No registrar nada desde aquí hasta la fase 6 (alrededor de 1 hora). | — |
| **4. Retiro en equipos** | Propietario | En cada equipo: «Sincronizar ahora» hasta 0 pendientes, 0 errores y 0 conflictos; «Recuperar todos» en la cuarentena; ZIP comprobado; **Retirar datos del equipo**. | Sí: con el ZIP («Restaurar respaldo») o volviendo a entrar en «desarrollo» antes de la fase 5 |
| **5. Transición del servidor** | Work | `02_transicion.sql` en **una transacción**. Se detiene sin cambiar nada si el conteo no coincide con el inventario. Después, variable `ENVIRONMENT=produccion` del Worker. | Sí: `03_reversion.sql` |
| **6. Verificación** | Work y propietario | `04_verificacion.sql` (todo `ok = true`) y `/health` con `produccion`. En cada equipo: iniciar sesión, la app arranca **vacía** y **sin franja**. Luego el primer registro real con foto, sin conexión y después con conexión; aparece en la PC; Work confirma `environment = produccion`. | — |
| **7. Operación** | Propietario | Se inicia el registro real de la zafra. Respaldo semanal (§6). | — |

## 5. Mecanismo de reversión

| Momento | Cómo se revierte |
|---|---|
| Antes de la fase 5 | El servidor no cambió. En el equipo: volver a iniciar sesión (descarga lo del servidor) o «Restaurar respaldo» con el ZIP. |
| Después de la fase 5 | `03_reversion.sql`. Devuelve los registros archivados **idénticos**, con un número de cambio nuevo para que los equipos los reciban; reactiva los perfiles y, con `restaurar_entorno=si`, vuelve a `desarrollo`. Work también restaura `ENVIRONMENT`. El archivo se conserva. Los equipos que ya entraron en «producción» deben retirarse antes de volver a «desarrollo». |
| Pérdida grave de la base | Restaurar el `pg_dump` (DOCUMENTOS_WORK §2). Pisa lo registrado después, así que requiere una autorización específica. |

El ensayo en aislamiento es `infra/visitas/tests/operacion-zafra.test.mjs`. Corre `psql` real sobre PostgreSQL 16 y 17, con migraciones y propuestas, y pasa 6/6. Cubre:

- el inventario no cambia nada;
- con un conteo distinto, la transición se detiene sin cambios;
- la transición archiva incluidas las eliminaciones lógicas, sin tocar originales, posesiones ni catálogo, y no reinicia la secuencia;
- `me()` informa `produccion`;
- un cambio sellado «desarrollo» se **rechaza**;
- un equipo nuevo descarga solo lo operativo;
- los perfiles sintéticos quedan sin acceso y el archivo es inaccesible por la API;
- no se puede aplicar dos veces;
- la reversión devuelve los 6 registros idénticos.

## 6. Riesgos residuales y recomendaciones

- **Equipo olvidado con sesión «desarrollo»:**
  - no puede volver a subir datos de prueba, porque el servidor los rechaza;
  - pero sí descarga los operativos y seguirá mostrando la franja de desarrollo.
  - Hay que retirarlo. Si ya no puede, por haberse hecho fuera de orden, el único recurso es que el propietario borre los datos del sitio en el navegador, después de exportar el ZIP. No hay botón de borrado forzado.
  - Opcional, con autorización: Work cierra todas las sesiones de la cuenta personal en Auth.
- **Clasificación por fecha:** un reloj de equipo mal ajustado puede clasificar mal un registro. Por eso existe la revisión de la lista F.
- **Supabase Free:**
  - no ofrece respaldos descargables automáticos;
  - pausa el proyecto tras una semana sin actividad.
  - Recomendación: un `pg_dump` semanal (Work) y un ZIP semanal desde el teléfono.
- **Nombres heredados:** `casur-visitas-14-qa` y `…-originales-desarrollo` quedan como están. Es solo estético: el entorno lo define `visitas.settings`.
- **Sin sincronización documental remota:** los soportes siguen siendo solo locales y pasan entre PC y teléfono por ZIP.

## 7. Confirmaciones que necesito del propietario

1. **Corte:** ¿el 19-Dic-2026 00:00 de Managua? ¿Ya registró algo real hoy?
2. **Equipos:** ¿cuáles usaron la app? (teléfono, PC, otros navegadores)
3. **Sintéticos:** ¿desactivar todos los perfiles sintéticos y dejar activo solo el personal?
4. **Documentos locales:** ¿alguno de prueba debe conservarse? Si es así, se guarda en el ZIP y se vuelve a adjuntar después.
5. **Autorizaciones:** fase 4 (retiro en equipos) y fase 5 (transición del servidor).
