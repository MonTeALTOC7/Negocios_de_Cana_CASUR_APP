# Visitas de Campo: documento maestro de continuidad

Punto de entrada para cualquier persona o agente que retome el módulo Visitas. **No contiene secretos.** Los tokens y
las claves viven solo en los paneles de Supabase y Cloudflare y en variables de entorno locales; nunca en el
repositorio.

Las reglas de trabajo, los límites y el procedimiento de publicación están en `AGENTS.md`. Este documento dice cómo está el proyecto.

Actualizado: 02-Ene-2027.

## 1. Estado actual

**Publicado: App Maestra 1.34.0 · Maestro V1.14.0 · Cosecha 2.15.0 · Visitas 1.22.1 · datos `2026.12.26-aforo.1103`** (PR #141, `main` `f20fb1a`, 02-Ene-2027).
Liquidación de Montelimar: el resultado de los lotes propios que cosecha Montelimar entra en avance, resultados, evolución, proyección e informes (`docs/COSECHA_2_15.md`). Batería completa del commit autorizado: 66 suites, 2181/2181.
Sitio real: 439 archivos idénticos a main; actualización 1.33.0 → 1.34.0 35/35 (7 bases y 1061 registros sintéticos conservados). No se consultaron los registros del servidor.

Anterior: App Maestra 1.33.0 · Cosecha 2.14.0 (PR #139, `main` `801250d`, 01-Ene-2027).
Estimado comparable, tramos de cosecha, evolución del resultado con simulador, ingresos de báscula por jaula y reportes compactos (`docs/COSECHA_2_14.md`). Batería completa del commit autorizado: 65 suites, 2147/2147.
Sitio real: 438 archivos idénticos a main; actualización 1.32.0 → 1.33.0 35/35 (7 bases y 1061 registros sintéticos conservados). No se consultaron los registros del servidor.

Anterior: App Maestra 1.32.0 · Cosecha 2.13.0 (PR #137, `main` `ee223bb`, 30-Dic-2026).
Refinamiento de la vista ejecutiva de Cosecha e informes generales compactos (`docs/COSECHA_2_13.md`). Batería completa del commit autorizado: 64 suites, 2110/2110 en la segunda corrida; en la primera falló una prueba de
`backend` (§ 6). Sitio real: 432 archivos idénticos a main; actualización 1.31.0 → 1.32.0 35/35 (7 bases y 1061 registros sintéticos conservados).

Anterior: App Maestra 1.31.0 · Cosecha 2.12.0 (PR #135, `main` `5036d18`, 30-Dic-2026).
Vista ejecutiva de Cosecha, proyección de cierre, mapa como último anexo del PDF y una sola barra lateral en computadora (`docs/COSECHA_2_12.md`). Batería completa del commit autorizado: 64 suites, 2107/2107.
Sitio real: 432 archivos idénticos a main; actualización 1.30.1 → 1.31.0 35/35 (7 bases y 1061 registros sintéticos conservados).

Anterior: App Maestra 1.30.1 · Cosecha 2.11.1 (PR #133, `main` `f763b66`, 29-Dic-2026).
Excel de Cosecha con una fila por lote (CodLote, Lote y Bloque) y la hoja «Detalle por bloque». Batería completa del commit autorizado: 63 suites, 2079/2079. Sitio real: 430 archivos idénticos a main; actualización
1.30.0 → 1.30.1 35/35 (7 bases y 1065 registros sintéticos conservados).

Anterior: App Maestra 1.30.0 · Cosecha 2.11.0 (PR #131, `main` `161aa50`, 29-Dic-2026): `docs/COSECHA_2_11.md`.
PDF de Cosecha con texto real, informe del productor con ilustraciones y Boleto/Jaula. Batería completa del commit autorizado: 63 suites, 2078/2078. Sitio real: 430 archivos idénticos a main; actualización 1.29.1 → 1.30.0 35/35
(7 bases y 1065 registros sintéticos conservados); el PDF sale con texto real con y sin conexión.

Anterior: App Maestra 1.29.1 · Cosecha 2.10.1 (PR #129, `main` `6b0b092`, 29-Dic-2026).
«Diferencia TCH» en el resumen de los reportes comparativos. El propietario pidió solo las verificaciones pertinentes y autorizó publicar sin la batería completa: `qa-cosecha` 108/108, unitarias 663/663 y Release Gate aprobado.
Sitio real: 428 archivos idénticos a main; actualización 1.29.0 → 1.29.1 34/35, con los datos conservados (7 bases y 1061 registros sintéticos). La que falló, «antes · produccion abre», es de la 1.29.0, antes de
fusionar: no se completó la descarga de un recurso y la app ofreció «Reintentar». Después de actualizar el Maestro abrió con y sin conexión, y en cuatro equipos nuevos abrió en 4 a 6 s sin errores. No se registró qué recurso falló.

Anterior: App Maestra 1.29.0 · Maestro V1.14.0 · Cosecha 2.10.0 (PR #127, `main` `043e9c3`, 29-Dic-2026): `docs/COSECHA_2_10.md`.
El estimado oficial es el aforo de octubre, con tres ámbitos por zona. Autorizada con la caña de intercambio aparte, sin sumar, y los 62 lotes sin plan dentro del oficial.
Batería completa del commit autorizado: 63 suites, 2076/2076. Sitio real: 428 archivos idénticos a main; actualización 1.28.0 → 1.29.0 35/35 (7 bases y 1061 registros sintéticos conservados); en un equipo nuevo, Maestro y Cosecha dan
los totales de control a 390 y 1280 px. No se consultaron los registros del servidor.

Anterior: App Maestra 1.28.0 · Maestro V1.13.2 · Cosecha 2.9.1 (PR #123, `main` `1ecbd285`, 28-Dic-2026).
Distribución automática habilitada. El servidor fue provisionado por Codex con autorización expresa: migración aditiva, una administración existente, ocho controles positivos y consulta pública HTTP 200 de estado y traer. Se conservó la lista anterior de esquemas expuestos y se agregó solo cosecha_api. La huella de las 32 tablas de public y visitas coincidió antes y después; Riego e Inventario respondieron HTTP 200 y Visitas mantuvo la exigencia de autenticación.
Batería completa del candidato: 63 suites, 2022/2022; actualización y reversión locales 35/35. Sitio real: 427 archivos idénticos a main, actualización 1.27.0 → 1.28.0 35/35 (6 bases, 1063 registros sintéticos conservados). Run de QA 52363085256, PR #124 de prueba cerrada sin fusionar. Al habilitar el servicio no había registros de Cosecha publicados y no se cargaron datos viejos ni de prueba.

**Primera publicación hecha el 28-Dic-2026** por el propietario, desde su computadora principal. La app no la permite sin un respaldo comprobado. El propietario informó que un teléfono mostró las
mismas cifras. No se consultó el servidor para confirmarlo. Desde ahora la computadora principal es el origen oficial y los demás equipos solo consultan.

Anterior: App Maestra 1.27.0 · Cosecha 2.9.0 (PR #121, `ce28496`, 28-Dic-2026): `docs/COSECHA_2_9.md`. 426 archivos idénticos a main, actualización 35/35, batería 2014/2014.

Anterior: App Maestra 1.26.0 · Cosecha 2.8.0 (PR #119, `ae068a2`, 27-Dic-2026): `docs/COSECHA_2_8.md`. Informe para el productor y detalle opcional de
báscula. 35 de 35 en el sitio real.

Anterior: App Maestra 1.25.0 · Cosecha 2.7.0 · Maestro V1.13.1 (PR #117, `aa8b02e`, 27-Dic-2026): `docs/COSECHA_2_7.md`. Un renglón por bloque, ingresos con
hora y fecha exacta del plan en la ficha del lote. 35 de 35 en el sitio real.

Anterior: App Maestra 1.24.0 · Cosecha 2.6.0 (PR #115, `7ffadb2`, 27-Dic-2026): `docs/COSECHA_2_6.md`. Resultado solo de lotes finalizados con área
confirmada, informe de zafra y mapas satelitales. 35 de 35 en el sitio real.

Anterior: App Maestra 1.23.0 · Cosecha 2.5.0 (PR #113, `47ebf4c`, 27-Dic-2026): «Auditoría de báscula» en Datos. 35 de 35 en el sitio real.

Anterior: App Maestra 1.21.0 · Maestro V1.13.0 · Cosecha 2.4.0 (PR #111, `48b34bd`, 27-Dic-2026): `docs/COSECHA_2_4.md`. Un solo informe comparativo y
Maestro de Lotes con el plan oficial por defecto. 35 de 35 en el sitio real.

Anterior: App Maestra 1.20.0 · Cosecha 2.3.0 (PR #109, `e66a903`, 27-Dic-2026): `docs/COSECHA_2_3.md`. Tablero por productor, cierre de lotes con
área y reportes ejecutivos. En su publicación, 34 de 35 comprobaciones en el sitio real; la que falló, «después · produccion abre igual», está en
§ 6 y no se repitió en la 1.21.0.

Anterior: App Maestra 1.19.0 · Cosecha 2.2.0 (PR #107, `a528f58`, 26-Dic-2026): `docs/COSECHA_2_2.md`. El Maestro trae el plan oficial de cosecha
26/27 y el reestimado de diciembre, que no es oficial. Todo reporte sale con el oficial.

En la 1.19.0, verificado sobre el sitio real: los 417 archivos publicados son idénticos a `main`; la actualización desde 1.18.0 espera permiso, conserva los datos del
equipo y abre los módulos con y sin conexión (35 de 35); en un equipo nuevo, Cosecha muestra los totales de control en teléfono y computadora. Los
registros del servidor no se consultaron. La batería completa se aprobó sobre el commit autorizado `25214ad3` (63 grupos, 1927 comprobaciones).

El fallo intermitente de una prueba de actualización (`compat-1.20.0-c`) ya tiene causa: § 6.

Visitas opera en **producción** desde el 19-Dic-2026, Zafra 2026/2027, con un único usuario operativo y registros reales. Lo que
queda fuera de alcance figura en `docs/VISITAS_RUTA_USO_PERSONAL.md`.

La etapa UX05 está publicada, salvo lo que se indica:

| Fase | Contenido | Estado |
|---|---|---|
| F0 a F3 | Base segura, campo confiable, corregir y recuperar, dibujos, etiquetas, evidencia rápida, ficha de atención | Publicadas |
| F4.1 y F4.2 | Subida selectiva de fotografías | Publicadas y **apagadas** |
| F4.3 | Foto sin ningún archivo en la nube | No autorizada; requiere la migración M1 |
| F5 | Informes en PDF y Excel | Publicada |
| F6 | Del plan original: sus informes salieron en F5 y el almacenamiento en F7. El pulido visual pasó a UX06 | Ver UX06 |
| F7 | Panel de almacenamiento, solo consulta | Publicada |
| F7, liberar espacio | Quitar archivos del teléfono o de la nube | No desarrollado ni autorizado |
| UX06 | Visor, etiquetas y mapa; expediente del productor; asunto por foto; copia de 500 KB; tema oscuro | Publicada |

| Aspecto | Estado |
|---------|--------|
| Producción (PWA) | `main` `ee223bb`: App Maestra 1.32.0 · Maestro V1.14.0 · Cosecha 2.13.0 · Visitas 1.22.1, publicada el 30-Dic-2026 |
| Datos en el servidor (24-Dic-2026) | 71 registros y 35 fotografías originales: 419 MB de 8 GB (5,2 %). Detalle en `docs/VISITAS_UX05_1_21.md` |
| Equipos (inventario del 24-Dic-2026) | Equipo 1: Visitas 1.19.0, compatible con F4. Equipo 2: 1.10.0 o anterior, **no compatible**; último envío el 19-Dic-2026 |
| Entorno de datos | **`produccion`** desde el 19-Dic-2026. Lo informan `visitas.settings.environment` y `/health` del Worker. La franja «Entorno de DESARROLLO» ya **no** se muestra, porque la app la oculta solo cuando el servidor informa `produccion`. |
| Supabase | Proyecto compartido `fbatjsbdybliradxjhdm`, esquemas `visitas`, `visitas_api`, `cosecha` y `cosecha_api`. Verificación de puesta en producción de Visitas: 15/15; controles de activación de Cosecha: 8/8. Lo comparten Riego e Inventario. Proyecto prohibido: `control-tarjetas-demo` |
| Worker | **`casur-visitas-14-qa`**: el nombre es histórico, pero **opera en producción** (`ENVIRONMENT=produccion`, `ACCEPT_DOCUMENTS=0`). No se renombra, porque cambiaría la URL configurada en los equipos. |
| R2 | Bucket **`casur-visitas-originales-desarrollo`**: el nombre es histórico, pero es el **bucket de producción**. Los 176 originales de prueba se eliminaron. Se conservan 3 objetos ajenos a Visitas. Base de almacenamiento: 94.297 bytes. |
| Puesta en cero | Hecha el 19-Dic-2026: se retiraron 70 registros de prueba. Los 8 perfiles sintéticos quedaron desactivados (no borrados). Único administrador activo: la cuenta personal del propietario. La PC y el teléfono fueron retirados y no hay registros ficticios posteriores. Se conservaron la auditoría, los contadores mensuales y la secuencia de cambios. |
| Respaldo de la etapa de pruebas | Externo y cifrado; lo conserva el propietario hasta la aceptación definitiva. Las credenciales temporales (token de R2) están revocadas. |
| Preview (solo para revisar candidatas; producción se publica en GitHub Pages desde `main`) | `pr-79.casur-maestro-ux-review.pages.dev`. No se piden previews al propietario. Se publica solo con autorización, desde la rama `preview-deploy/pr-73`: edita `.github/preview-request.json` con `{"sha", "pr": 79}`. Verificación en `__preview.json` |
| Presupuesto | US$0 mensuales. No contratar planes de pago |
| Backend aplicado (verificado por Work antes de la puesta en producción) | Respaldo real y restauración aislada hechos; **r3 aplicada** (no se modifica retroactivamente); propuesta **20261211000100 aplicada** (`record_has_file` verificada); Worker **1.5.5** desplegado (`casur-visitas-14-qa`) y aprobado salvo C12 y la parte de F13 que depende de ella (antes: 1.5.4, versión `c16ab826-df5a-42f8-bb13-190b086f189e`). Huella de respaldo y restauración 31/31. `RECONCILE_DEFAULT_LIMIT=5`. |
| Protección documental (F0-R1, 1.6.1) | **Publicada**: incluida en `main` desde 1.6.6. Cubre evidencia íntegra por instantánea ZIP, retirada con reautenticación y autorización de 5 minutos, época de sesión y cuarentena. Ver `docs/VISITAS_V161_F0R1.md` |
| Soportes documentales sincronizados | **No activos.** `ACCEPT_DOCUMENTS=0` en el Worker de producción; cliente con `DOC_SYNC.enabled = false` y `documents` fuera de `SYNC_STORES`. Ver `docs/VISITAS_V152_HOTFIX_DOCUMENTAL.md` |
| Seguridad de archivos (fotos) | Vulnerabilidad preexistente **cerrada** con la r3 y el Worker 1.5.3, vigentes en producción. Ver `docs/VISITAS_V153_SEGURIDAD_ARCHIVOS.md` |
| CPU de carga (Workers Free) | Work midió 1.5.4 en QA: carga nueva 3 ms P50 / ≤ 5 ms máx (1–5 MB, JPEG y PNG); reintento por `PUT` directo hasta 14 ms a 5 MB; prueba de alterado OK. Worker 1.5.5 en QA: `registro-existente` 6–8 ms (1–5 MB); primer PDF de un aislamiento nuevo 11 ms (resto ≤ 6 ms); deduplicación PNG 5 MB 13 ms. Worker **1.5.6** candidato: cabecera `X-Visitas-Aislamiento` y medición `arranque` para separar frío y primer uso; deduplicación de 5 MB diagnosticada, con alternativa documentada. **Cumplimiento Free no certificado** (P99 no estimable). Ver `docs/VISITAS_V156_CPU_CONCILIACION.md` |

## 2. Roles

- **Claude Code y Codex:** desarrollo. Cualquiera puede retomar desde `main`, cada uno en su rama y su PR.
- **ChatGPT:** asesoría y auditoría.
- **ChatGPT Work:** infraestructura y pruebas reales (Supabase, Cloudflare, dispositivos).
- **El responsable del proyecto** autoriza el merge, la publicación y los cambios de infraestructura.

## 3. Principios no negociables

1. Prioridad: exactitud de datos > funcionalidad > trazabilidad > UX > estética.
2. El seguimiento, la ejecución y la verificación son **opcionales**. Ninguna recomendación se convierte en una
   obligación del técnico.
3. No alterar los datos oficiales, el aforo del 12-Oct-2026 ni las geometrías oficiales. La fecha de actualización
   del Maestro no es la fecha del aforo.
4. No tocar los módulos Riego, Inventario, TCH, SIAGRI ni otros, ni sus diseños.
5. Los cambios de backend son aditivos y reversibles: se desarrollan en aislamiento y Work los aplica con una guía.
6. Offline-first: nunca perder datos locales en una actualización. Las migraciones de IndexedDB solo agregan.
7. GPS: nunca presentar una posición aproximada ni un centroide como punto de toma.

## 4. Mapa del código

- **Cosecha: `modules/cosecha/` y `core/harvest/`**, dentro del Maestro desde 2.0.0. Mapa del código en `docs/COSECHA_2_0.md` § 2.
  - `core/harvest/maestro-source.js`: arma el plan desde la generación vigente del Maestro. No guarda nada.
  - `modules/produccion/js/cosecha-panel.js`: monta Cosecha como vista del Maestro y conecta las fichas en los dos sentidos.
  - `core/harvest/sync.js` y `sync-config.js`: sincronización. Funciona solo en la dirección publicada; en cualquier otra no llama a ningún servidor.
  - `infra/cosecha/`: migración, alta, verificación y reversión para el panel, emulador y pruebas. Estado: § 6.
  - Pruebas: `tools/qa-cosecha-maestro.cjs` (recorrido integral), `tools/qa-cosecha*.cjs`, `tests/cosecha-*.test.mjs`.
- **Cliente: `modules/visitas/`** (PWA en módulos ES, sin dependencias externas)
  - `js/store.js`: IndexedDB `casur-visitas` v5.
    - Almacenes sincronizados: visits, findings, followups y photos.
    - Almacén local: documents.
  - `js/model.js`: creación y revisión con historial; reservas y entregas.
  - `js/rules.js`: reglas puras.
    - Pendientes reales, agenda y alcance.
    - Vínculos, cronología e indicadores.
    - Conceptos, reservas y entregas.
  - `js/label-model.js`, `js/geo-draw.js` y `js/labels.js`: foto etiquetada y minimapa.
  - `js/report-engine.js` y `js/reports.js`: informes y mapa de finca.
    - Informes individuales: evidencia, hallazgo, visita, atención, solicitud y ficha.
    - Filtros en cascada de evidencias (`evidenceCascade`).
  - `js/documents.js` y `js/views-supports.js`: documentos y reservas en la ficha.
    - Estado por documento (`docStatus`): en el equipo, en el ZIP, en la carpeta y sincronización documental (`DOC_SYNC`, deshabilitada).
  - `js/views-requests.js`: solicitudes y atenciones.
  - `js/backup.js`: respaldo ZIP por partes con SHA-256.
  - `js/sync.js`: sincronización.
  - `js/catalog-siagri.js`: generado; no editar a mano.
  - `js/trash.js` y `js/views-trash.js`: papelera. Eliminar oculta; no borra archivos.
  - `js/photo-file.js`: qué archivo de cada foto está en el teléfono y cuál en la nube. **Leerlo antes de tocar fotos.**
  - `js/cloud.js`, `js/views-cloud.js`, `js/formats.js` y `js/f4-activation.js`: subida selectiva (F4) y su control de activación.
  - `js/label-data.js` y `js/photo-tech.js`: qué dato sale en cada estilo de etiqueta y qué queda solo en los detalles técnicos.
  - `js/theme.js`: tema de pantalla, por equipo. `js/views-tidy.js`: ordenar varias fotos.
  - `js/annotations.js` y `js/views-draw.js`: dibujos, guardados como datos aparte del original.
  - `js/ficha.js`, `js/ficha-data.js` y `js/views-share.js`: ficha de atención y constancia de lo comunicado.
  - `js/report-data.js`: selección única de los informes. Pantalla, PDF (`pdf-report.js`) y Excel (`xlsx.js`) salen de ella.
  - `js/storage-data.js` y `js/views-storage.js`: panel de almacenamiento. Solo lectura; una prueba lo exige.
- **Backend: `infra/visitas/`**
  - `supabase/migrations/`: lo aplicado en QA. Las pruebas lo aplican automáticamente.
  - `supabase/propuestas/`: migraciones propuestas con su reversión. **No se aplican automáticamente.**
  - `worker/src/index.js`: autenticación, sincronización, blobs R2 con cuotas y conciliación.
  - `tools/conciliar-lotes.mjs`: conciliación en lotes sucesivos.
  - `tools/perfilar-carga.mjs` (perfil local de CPU en workerd) y `tools/medir-carga-qa.mjs` (medición real en QA).
  - `tests/`: PostgreSQL 16 real (`dev/pg.mjs`) y el Worker en Node.
  - Guías: `ENTREGA_DESPLIEGUE.md`, `DOCUMENTOS_WORK.md` y `CPU_WORKER_WORK.md`.
- **QA: `tools/qa-visitas*.cjs`** (Playwright con datos sintéticos).
  - `tools/bateria-visitas.py`: las corre todas, con la compatibilidad entre versiones, las unitarias y el backend. El catálogo
    `tools/bateria-visitas.json` dice cuántas comprobaciones tiene que ejecutar cada una.
  - `tools/visitas-demo.cjs`: datos ficticios para pruebas y capturas; oculta los nombres del Maestro. `tools/capturas-visitas.cjs`: capturas.
  - `tools/qa-modulos-actualizacion.cjs`: actualización real con todos los módulos, en local o sobre el sitio publicado.
  - `tools/verificar-publicacion.py`: archivos publicados frente a `main`.
  - `tools/activar-f4.mjs` y `tools/f4-inventario.sql`: inventario y activación de F4.

## 5. Cómo verificar

### Requisitos

El clon debe tener el historial completo (sin `--depth`): se compara con versiones publicadas. Una sola vez, en cada clon:

```bash
npm ci --prefix infra/visitas
```

| Requisito | Para qué | Comprobado con |
|---|---|---|
| **Obligatorios para todo** | | |
| Linux, git, bash y tar | Copias de versiones anteriores | Ubuntu 24.04 |
| Node 22 o posterior, con npm | Todas las suites | 22.24 |
| Python 3.9 o posterior | La batería y algunas suites | 3.13 |
| Playwright con su Chromium, visible para Node (global o en la raíz del clon) | Todas, salvo el backend | Playwright 1.63 · Chromium 159 |
| **Obligatorios para algunas suites** | | |
| PostgreSQL 16 en `/usr/lib/postgresql/16`, `psql`, `runuser`, usuario `postgres` y ejecutar como **root** | `backend`, `compat-*`, `qa-visitas-166`, `-remoto`, `-f4` y `-f7` | 16.16 |
| Paquetes de `infra/visitas` (`npm ci`) | Las mismas | |
| `poppler-utils` | `qa-visitas-f3-*` y `-f5-*` | |
| LibreOffice y `openpyxl`, en el `python3` del PATH | `qa-visitas-f5-*` | openpyxl 3.1 |
| `Pillow`, en el `python3` del PATH | `qa-visitas-documentos` | 13.0 |
| **Opcionales** | | |
| Permiso para crear espacios de nombres (`unshare`) | Correr cuatro suites a la vez con puertos y procesos privados. Sin él va de a una y tarda más | util-linux 2.39 |
| PostgreSQL 17 | Solo si se cambia `infra/` | |

Si Chromium está en una ruta no habitual, hay que exportar `PLAYWRIGHT_BROWSERS_PATH`. Este comando dice qué falta, sin correr pruebas:

```bash
python3 tools/bateria-visitas.py --requisitos
```

### Batería

La completa tarda de 8 a 10 minutos. Cada corrida crea una subcarpeta con un registro por suite y `resumen.json`:

```bash
python3 tools/bateria-visitas.py /tmp/qa
```

Solo una parte, mientras se desarrolla:

```bash
python3 tools/bateria-visitas.py /tmp/qa unit 'qa-visitas-f5*'
```

| Estado | Significa |
|---|---|
| **APROBADA** | Terminó bien y ejecutó exactamente las comprobaciones que declara `tools/bateria-visitas.json`, todas correctas |
| **FALLIDA** | Ejecutó comprobaciones, pero algo falló, se omitió, faltó o se interrumpió |
| **NO EJECUTADA** | No hay evidencia de ninguna comprobación: falta un requisito o un archivo, no arrancó o no escribió nada |
| **NO APLICABLE** | Lo dice una regla del catálogo. Hoy: comparar una versión consigo misma |

- **Solo «BATERÍA COMPLETA APROBADA» sirve para pedir una publicación.** «SELECCIÓN APROBADA» es una parte. Al informar, los cuatro
  estados van por separado.
- Código de salida: 0 aprobada; 1 hay fallidas; 2 hay no ejecutadas; 3 uso o catálogo inválido; 130 interrumpida.
- **El total de cada suite es exacto.** Al agregar o quitar pruebas se cambia en `tools/bateria-visitas.json`, en la misma PR. No se
  baja para que una suite pase. Las suites nuevas y los grupos `compat-*` de cada versión publicada también se declaran ahí.
- **Si algo falla y al repetirlo pasa, se informan las dos corridas.** La batería no reintenta sola: un fallo intermitente se investiga.
- No hace falta reservar puertos ni cambiar el sistema. Al terminar o interrumpirse, la batería cierra todo lo que abrió. Si la
  matan con SIGKILL no quedan procesos, pero sí una carpeta `casur-bat-*` en el directorio temporal, que se puede borrar.
- `tests/bateria-visitas.test.mjs` prueba que la herramienta rechaza falsos positivos. Corre también en el Release Gate.
- **El Release Gate no tiene Chromium:** ahí las pruebas unitarias que lo usan se omiten. Que esté aprobado no reemplaza a la batería.

El backend, también en PostgreSQL 17 si se cambia algo de `infra/` (Supabase QA usa 17.11):

```bash
PG_VERSION=17 npm test --prefix infra/visitas
```

Actualización desde la versión publicada, con todos los módulos. Cada carpeta es una copia extraída con `git archive`:

```bash
node tools/qa-modulos-actualizacion.cjs /tmp/qa/modulos CARPETA_ANTERIOR CARPETA_NUEVA
```

Las suites antiguas `qa-pwa-updates`, `qa-pwa-notifications`, `qa-pwa-recovery` y `qa-bundle-update` fallan igual desde 1.18.0 o antes:
quedaron obsoletas y no forman parte de la batería.

```bash
node tools/runtime-assets.mjs --write
```

Ejecútalo tras cualquier cambio en JS o CSS de un módulo.

```bash
bash tools/release-gate-local.sh origin/main
```

## 6. Pendientes

**De la 1.34.0 (Cosecha 2.15.0), publicada:** sin verificar en un teléfono real, en Compartir ni en papel. El propietario carga en Datos la primera liquidación y el plan con la hoja Montelimar. Pendiente para otra
mejora: el módulo de laboratorio; KATM y CORE ya quedan guardados.

**De la 1.33.0 (Cosecha 2.14.0), publicada:** sin verificar en un teléfono real, en Compartir ni en papel. Lo decide el propietario en la app: revisar los cierres con menos superficie que su lote («Por revisar»), empezando por el cierre
parcial por incendio que originó el pedido. Los cierres de las zonas 1, 2 y 3 no se consultaron. Con cientos de cierres, la primera apertura de Evolución es lenta en un teléfono modesto (`docs/COSECHA_2_14.md`, «Límites»).

**De la 1.32.0 (Cosecha 2.13.0), publicada:** la vista ejecutiva y los informes compactos no se probaron en un teléfono real, en Compartir ni en papel.

**Fallo intermitente ABIERTO, causa probable sin confirmar: `backend`, «E, F y permisos: sin lectura no hay atajo…»** (`infra/visitas/tests/reintentos-dedup.test.mjs`, línea 144). El 30-Dic-2026 dio `fetch failed`, una vez en
23 baterías guardadas, con `infra/` y `modules/visitas/` idénticos a main. Es el `PUT` de una foto de 3 MB con el perfil desactivado: el servidor responde 403 sin leer el cuerpo y la conexión puede cortarse a media subida, el
mecanismo que describe `docs/VISITAS_V155_REINTENTOS_DEDUP.md`. No se reprodujo en seis corridas de esa suite ni en la batería siguiente. Si vuelve, hay que anotar `error.cause` antes de repetir.

**De la 1.31.0 (Cosecha 2.12.0), publicada:** la vista ejecutiva no se probó en un teléfono real, en Compartir ni en papel. La diferencia entre el aforo de la aplicación y el Excel de gerencia (San Lucas, lote 03)
espera la validación del propietario: no se tocan los estimados.

**De la 1.30.1 (Cosecha 2.11.1), publicada:** el Excel no se abrió en Microsoft Excel.

**De la 1.30.0 (Cosecha 2.11.0), publicada:** el PDF nativo no se abrió en un teléfono real ni en Adobe Acrobat, y no se probó Compartir ni la impresión.

**De la 1.29.0 (Cosecha 2.10.0), publicada:** la caña de intercambio va aparte y los 62 lotes sin plan siguen en el oficial (`docs/COSECHA_2_10.md` § 3); revisarlo cuando entren los primeros boletos de intercambio, desde el 28-Ene-2027.
Quedan tres lotes con TCH 25/26 en cero en el buscador y en el total de Resumen del Maestro (§ 7 del mismo documento). Sin verificar en un teléfono real, en Compartir, en Microsoft Excel ni en papel.

**De la 1.28.0 (Cosecha 2.9.1), publicada:** API pública real verificada sin sesión; la primera publicación de los datos reales y su recepción en un teléfono las hizo y las confirmó el propietario el 28-Dic-2026, sin registro automático. Falta ver que la próxima báscula se publique sola y llegue a los
demás equipos, y el uso sin conexión en un teléfono real. Sin verificar: Compartir desde el teléfono, Microsoft Excel y papel.

**De la 1.26.0 (Cosecha 2.8.0), publicada:** sin verificar en un teléfono real (Compartir varias imágenes), en Microsoft Excel ni en papel.

**De la 1.25.0 (Cosecha 2.7.0), publicada:** un ingreso real a las 00:00 en punto se muestra sin hora, y si el plan trajera un lote en dos renglones con fechas
distintas se usaría la primera; no hay casos en los datos publicados. Sin verificar en un teléfono real ni en papel.

**De la 1.24.0 (Cosecha 2.6.0), publicada:** sin verificar en Microsoft Excel, en el menú «Compartir» de un teléfono real ni la memoria de un iPhone con
informes muy largos.
Si una corrida de `qa-cosecha-maestro` se corta, queda abierto su PostgreSQL de prueba y la siguiente falla con `users_email_key`: hay que cerrarlo antes.

**Numeración de la App:** C5 de `qa-visitas-compat` suma 1 al último número de la App; si el resultado es la versión de Visitas, la prueba lo reemplaza y falla.
Pasó con la 1.22.0 (Visitas 1.22.1). Hasta corregir la prueba, no usar un número de App que quede uno por debajo del de Visitas.

**De la 1.21.0 (Cosecha 2.4.0 · Maestro V1.13.0), publicada:**

- Los informes se diseñaron sin los Excel de referencia del propietario, que no llegaron a la sesión. Falta su comparación contra esos ejemplos.
- En un lote con área cosechada distinta de la del plan, el renglón muestra el área cosechada junto a las toneladas estimadas del plan completo.
- El Maestro sigue diciendo «Suerte» en los Excel y plantillas del motor original, en la etiqueta del mapa, en los mensajes de importación y en el
  convertidor. Riego, TCH, Insumos, Labores y Visitas no se tocaron.
- En Zonas, los recuadros de indicadores del motor original y el resumen productivo de la ficha de finca siguen con el aforo de octubre.
- Aclarado el 29-Dic-2026: no hay desajuste de códigos. Los 62 lotes de molienda sin plan son de la Zona Norte y el plan de CASUR no los incluye; los 52 del plan fuera del catálogo son 50 de caña de
  intercambio y 2 de Investigación (`docs/COSECHA_2_10.md` § 3).
- `qa-cosecha-maestro` falló dos veces de forma intermitente en «la computadora inicia sesión y carga el plan…», una de ellas sin los cambios de
  esta versión. Sin causa identificada. Si aparece, guardar el registro antes de repetir.
- La imagen satelital se verificó contra el servicio real el 27-Dic-2026, en imagen y PDF. Los términos de Esri para mapas estáticos permiten usarla en
  informes impresos o digitales para colegas y clientes con su atribución, que el mapa lleva; no, revenderla. No se pudo confirmar si exigen una cuenta:
  la app usa el servicio público sin una desde antes de esta versión.

| Pendiente | Qué falta | Autorización |
|---|---|---|
| Respaldo oficial en la proyección técnica | Indicar en pantalla qué lotes de productores usan el dato oficial porque diciembre trae el TCH en blanco. Hoy no hay ninguno; hacerlo antes de cargar un archivo que lo traiga | Sí |
| Fecha del estimado en el Estimador TCH | Su imagen y su comparación dicen «Estimado oficial zafra 26/27» sin fecha. Un control del Release Gate congela ese módulo | Sí, también para el control |
| Seguimiento de la distribución de Cosecha | Activa, con la primera publicación hecha el 28-Dic-2026. Confirmar que la próxima báscula se publique sola. Revisar en el panel de Supabase la transferencia del mes durante la primera semana (la comparten todos los módulos) y cada tanto el tamaño de la base; tope propio de 80 MB de contenido. El plan gratuito no hace respaldos: el propietario guarda los suyos desde Datos | No para mirar el panel; sí para cualquier lectura o cambio en el servidor |
| Prueba de actualización: «después · produccion abre igual» | Causa identificada en la revisión de Cosecha 2.7.0: la prueba visita Cosecha al final y el Maestro puede volver en esa vista después de actualizar, que es lo correcto; se comparaba contra el Resumen. Ahora, si vuelve en Cosecha, exige que Cosecha haya cargado y después compara el Resumen. En la publicación de la 1.25.0 pasó 35 de 35, sin que el Maestro volviera en Cosecha; ese camino se comprobó en local, también impidiendo la carga | No |
| Imagen satelital real en el reporte de lote | Verla una vez publicada: el entorno de pruebas no llega al proveedor de mosaicos (`docs/COSECHA_2_3.md` § 5) | No |
| Lote 277 del plan oficial | Trae 2.90 ha con 1,809.12 t: el área no concuerda. Falta que Programación confirme el dato (`docs/COSECHA_2_2.md` § 3) | Sí, para cambiar el dato |
| Fecha de la estimación en la imagen del Estimador TCH | `docs/COSECHA_1_0.md` § 5: exige actualizar un control del Release Gate que congela ese módulo | Sí |
| De «Suerte» a «Lote» | Inventario y PR propuestas en `docs/LOTE_INVENTARIO_SUERTE.md` | Sí |
| **Activar F4** | Que el Equipo 2 envíe un cambio con Visitas 1.19.0 o posterior, o que el propietario lo declare retirado; la cantidad real de equipos; un inventario nuevo (vence a los 7 días). Pasos en `docs/VISITAS_UX05_1_19.md` § 6; límites en `docs/VISITAS_UX06_1_22.md` § 6 | Sí, para el inventario y para activar |
| Liberar espacio | Decidir si se hace. Alternativas, riesgos y condiciones en `docs/VISITAS_UX05_1_21.md` § 3. Recomendación: no hacerlo por ahora | Sí, específica |
| Fechas de la zafra | Nada que desarrollar: la aplicación las pide al usar «Zafra actual» y las guarda en ese equipo | No |
| Aceptación definitiva de la puesta en producción | Que el propietario la confirme; recién entonces se elimina el respaldo temporal (`infra/visitas/operacion/GUIA_WORK.md`, paso 12) | Sí |

**Causa identificada el 29-Dic-2026: C4b de `qa-visitas-compat` (`compat-1.20.0-c` el 25-Dic-2026 y `compat-1.19.0-c` el 29-Dic-2026).**

- **Qué pasaba:** el aviso de actualización no aparecía en 60 s. La segunda vez el diagnóstico mostró que no había ninguna versión en espera y que la instalada seguía sana.
- **Causa:** al abrir, la app consulta `sw.js`. Si esa consulta sigue en curso cuando se pide otra, el navegador las une: hay un solo pedido, que trae la versión vieja, y nadie ve la recién publicada. Con la
  máquina cargada la prueba caía en esa ventana, porque prepara la versión siguiente mientras el servidor local no puede responder.
- **Cómo se reproduce:** `node tools/qa-aviso-simultaneo.cjs CARPETA_VERSION`. Demora 4 s la respuesta de `sw.js`: el aviso no aparece, y con la consulta siguiente sí.
- **En un teléfono:** la versión instalada sigue funcionando y el aviso sale en la consulta siguiente (cada 5 minutos, al volver a la app o al recuperar la señal). No afecta datos. La app no cambia.
- **Qué se corrigió:** la prueba deja terminar la consulta en curso antes de publicar. La exigencia y el plazo son los mismos.

**Fallo intermitente ABIERTO, causa identificada y sin corregir: `qa-visitas-ux06`, «Un cambio de datos mientras se consulta…».**
Falló una vez (23/24) el 25-Dic-2026 en la batería de Cosecha, que no cambia Visitas ni esa prueba. La prueba toca la pestaña «Suertes» sin
esperar a que termine la navegación anterior al mismo productor; con la máquina cargada, esa navegación termina después y abre «Resumen».
Se reproduce siempre sobre `d170e2d` demorando 400 ms la carga. Con la navegación terminada y la misma demora, la comprobación pasa.
En la app equivale a tocar una pestaña mientras el expediente todavía carga: puede volver a «Resumen». No toca datos. Falta decidir si se
corrige la app, la espera de la prueba o ambas; va en una PR de Visitas.

**Intermitencia ABIERTA, causa no identificada: `qa-visitas-ux06`, «Foto por ordenar: se le asigna finca y suerte desde el lote…».**
Falló una vez (23/24) el 26-Dic-2026 en la batería completa de Cosecha 2.0.0 (`360baddb`), que no cambia Visitas ni `shared/`: el resultado de la
búsqueda de finca (`[data-results] [data-farm]`) no apareció en 15 s. La suite sola pasó 7 de 7 veces seguidas en la misma máquina. No se investigó
la causa ni se cambió la prueba. Si aparece, guardar el `.log` y el `resumen.json` antes de repetir.
Segunda aparición (23/24) el 27-Dic-2026, en la batería de Cosecha 2.7.0 (`19bf36e`); la batería anterior, con la misma aplicación (`77036f7`), había aprobado
completa, y la suite sola pasó 4 de 4 después. Línea: `page.click: Timeout 15000ms exceeded … [data-results] [data-farm="993"]:not([data-pre])`. Sigue abierta: la
investigación va en una PR de Visitas.
Tercera aparición (23/24) el 01-Ene-2027, en una corrida suelta de la suite con la misma app de Visitas; la batería de esa noche la había pasado.

**Corregido en 1.22.1: `qa-visitas-ux05-f2`, «…barra de selección que no tapa la última fila».**
Al tocar «Seleccionar», el espacio al pie de la lista usaba el alto de la barra de la pantalla anterior hasta que el navegador medía la nueva
(`views-trash.js`, `ResizeObserver`). El 26-Dic-2026, en una máquina donde se repetía casi siempre, falló 5 de 6 veces en la versión anterior (`d170e2d`), 6 de 6 en
`cbaa65a` y 5 de 6 en `6c0e3b6`. Ahora el alto se fija al mostrar la barra: 6 de 6 aprobadas, contra 0 de 6 sin el cambio. Una comprobación nueva lo mide
en el mismo instante del toque, sin depender de la velocidad del equipo.

**Corregido en Cosecha 2.9.0: `qa-cosecha`, «[paquete] dañado o ajeno».** Falló 1 vez de 9 el 26-Dic-2026 y otra el 27-Dic-2026, en la batería de `2fd14d59`.
Tras avisar del primer archivo, la pantalla se redibuja; la prueba ponía el segundo en el selector que se estaba reemplazando y nadie lo leía. Ahora espera el selector
nuevo. Una persona no llega a hacerlo: el selector dura milésimas. La app no cambia.

**Límites de la batería:** solo se comprobó en Ubuntu 24.04. Las suites con PostgreSQL necesitan root. La instalación de los requisitos en un
sistema vacío no está automatizada. Las pruebas no salen a internet: no comprueban los servicios reales de Supabase ni de Cloudflare.

**Sin verificar automáticamente:** teléfonos Android reales, aplicaciones de mensajería, memoria con cientos de fotos y Microsoft Excel.

**Fuera del alcance vigente.** Se retoma solo con una nueva autorización:

- F4.3 y sus migraciones;
- sincronización documental (`ACCEPT_DOCUMENTS`, D1–D13);
- mediciones del Worker 1.5.6 (primer PDF, C12, deduplicación ≥ 3 MB);
- revisión de asociaciones históricas (sin objeto tras la puesta en cero).

## 7. Historial de versiones de Visitas

| Versión | Contenido | Documento |
|---------|-----------|-----------|
| 1.22.1 | Fecha del TCH estimado en informes y mapa. Espacio bajo la barra de selección. App 1.16.0, PR #101, `main` `d18f04e` | `docs/COSECHA_1_0.md` § 6 |
| 1.22.0 · UX06 | Productor al frente, visor y etiquetas, asunto por foto. App 1.15.0, PR #100, `main` `d170e2d` | `docs/VISITAS_UX06_1_22.md` |
| 1.21.0 · F7 | Panel de almacenamiento, solo consulta. App 1.14.0, PR #96, `main` `422b000` | `docs/VISITAS_UX05_1_21.md` |
| 1.20.0 · F5 | Informes en PDF y Excel. App 1.13.0, PR #95, `main` `562e56c` | `docs/VISITAS_UX05_1_20.md` |
| 1.19.0 · F4.1 y F4.2 | Subida selectiva, apagada; arranque colgado corregido. App 1.12.0, PR #94, `main` `62b142c` | `docs/VISITAS_UX05_1_19.md` |
| 1.18.0 · F3.3 | Comunicar al productor. App 1.11.0, PR #93, `main` `df984d9` | `docs/VISITAS_UX05_1_18.md` |
| 1.17.0 · F3.2 | Evidencia rápida y «Por ordenar». App 1.10.0, PR #92, `main` `b73b36d` | `docs/VISITAS_UX05_1_17.md` |
| 1.16.0 · F3.1 | Dibujos y etiqueta por datos. App 1.9.0, PR #91, `main` `9590de9` | `docs/VISITAS_UX05_1_16.md` |
| 1.15.0 | Acciones donde aparece cada registro. App 1.8.0, `main` `3e4e0f0` | `docs/VISITAS_UX05_1_15.md` |
| 1.14.1 | Publicó juntas 1.11.0 (F0 y F1), 1.12.0 (F2.1), 1.13.0 (F2.3) y 1.14.0 (F2.2), más los conflictos con eliminados. App 1.7.9, `main` `a1e89c8` | `docs/VISITAS_UX05_PUBLICACION.md` |
| UX05, diseño | Auditoría y decisiones D1 a D9 | `docs/VISITAS_UX05_AUDITORIA.md` |
| 1.1 | Rediseño | `docs/VISITAS_V11_REDISENO.md` |
| 1.2 | Identidad centrada en el productor | `docs/VISITAS_V12_IDENTIDAD.md` |
| 1.3 | Recuperación y modelo v3 | `docs/VISITAS_V13_RECUPERACION.md`, `docs/VISITAS_SINCRONIZACION.md` |
| 1.4 y 1.4.1 | Persistencia remota y cuota de R2 | `docs/VISITAS_V14_PERSISTENCIA_REMOTA.md` |
| 1.5 | Seguimiento opcional, solicitudes y atenciones, etiquetas, informes, soportes | `docs/VISITAS_V15_EVOLUCION.md` |
| 1.5.1 | Consolidación: indicadores documentales, expediente desde Informes, filtros de evidencias, modos de agenda, informes individuales | `docs/VISITAS_V151_CONSOLIDACION.md` |
| 1.5.2 (backend) | Hotfix de integridad documental (contrato de copia y posesión en SQL), validación estructural de PDF en el Worker, respaldo verificable | `docs/VISITAS_V152_HOTFIX_DOCUMENTAL.md` |
| 1.5.3 (backend) | Seguridad de archivos: posesión obligatoria también para fotos, lectura por índice, tratamiento histórico sin borrar, propuesta r3 consolidada | `docs/VISITAS_V153_SEGURIDAD_ARCHIVOS.md` |
| 1.5.4 (Worker) | Carga de imágenes en flujo a R2 con verificación SHA-256 en R2; herramientas de perfil y medición real; sin SQL ni cambios en la app | `docs/VISITAS_V154_CARGA_CPU.md` |
| 1.5.5 (Worker + SQL opcional) | Confirmación sin releer al poseedor y al editor de un registro existente; PDF nuevo verificado por R2; medición reutilizando originales | `docs/VISITAS_V155_REINTENTOS_DEDUP.md` |
| 1.5.6 (Worker, sin SQL) | Diagnóstico del primer PDF (cabecera `X-Visitas-Aislamiento`, modo `arranque`), diagnóstico de la deduplicación de 5 MB con alternativa documentada, C12 determinista con arnés QA aparte, cierre de sesiones sintéticas | `docs/VISITAS_V156_CPU_CONCILIACION.md` |
| 1.6.0 · F0 | Protección y recuperación documental: barrera estricta, cierre de sesión ≠ retirada, propiedad e aislamiento, carpeta por usuario, ZIP esquema 4, indicadores verificados, IndexedDB v5 (rechazada por la validación de Codex) | `docs/VISITAS_V16_DISENO_DOCUMENTAL.md` |
| 1.9.0 · UX03 | Iconografía agronómica (ilustrada y compacta, también en Canvas), catálogo equilibrado, mapa con contorno de hacienda y evidencias GPS agrupadas, etiquetas con finca completa, galerías por etapa, selector de suertes. Publicada (PR #82, `main` `0370956`, Pages 49441245134) | `docs/VISITAS_UX03_ICONOGRAFIA_GIS.md` |
| Operación · 19-Dic-2026 | Puesta en producción Zafra 2026/2027 sin cambio de versión: limpieza integral de los datos de prueba, `ENVIRONMENT=produccion`, perfiles sintéticos desactivados (PR #84) | `docs/VISITAS_PUESTA_OPERACION_ZAFRA_2627.md` |
| 1.10.0 · UX04 | Expediente técnico (indicadores agronómicos ponderados del Maestro, gestión por período con detalle, situación agronómica, cronología integral, pestaña Solicitudes), catálogo con situación de gestión, centro de informes por propósito, gestión del período filtrable, integridad histórica en la visita, impresión carta. Publicada (PR #83, `main` `92211c8`, 16-Dic-2026) | `docs/VISITAS_UX04_EXPEDIENTE_INFORMES.md` |
| 1.8.0 · UX02 | Formularios y operaciones de campo. Publicada: PR #81, `main` `8f2b7a1`, App Maestra 1.7.2 | `docs/VISITAS_UX02_OPERACIONES.md` |
| 1.6.6 | Protección explícita de las ediciones no guardadas de Configuración (borrador en memoria de la pestaña, independiente del DOM, por identidad y sesión) y corrección de la causa de la pérdida intermitente de 1.6.5 | `docs/VISITAS_V166_EDICIONES_NO_GUARDADAS.md` |
| 1.6.5 | Datos absorbe los cambios ordinarios de otra pestaña sin reconstruirse: no se pierde lo que se escribe (valor, foco, cursor); sesión, identidad y bloqueo siguen reconstruyendo | `docs/VISITAS_V165_EDICION_PESTANAS.md` |
| 1.6.4 | Recuperación automática de fotos tras una carga incompleta (SQL de reservas; Worker 1.5.6 sin cambios) y aviso de retirada en vivo | `docs/VISITAS_V164_CIERRE.md` |
| 1.6.3 | Correcciones operativas: instantánea formato 2 (Pansaco), fechas de Managua, saldos con unidad, Datos en vivo, mapa y solicitud móvil | `docs/VISITAS_V163_CORRECCIONES.md` |
| 1.6.2 | Uso personal: «Recuperar todos», adopción de la sesión anterior al actualizar, ruta 1.5.1 → 1.6.2 probada | `docs/VISITAS_RUTA_USO_PERSONAL.md` |
| 1.6.1 · F0-R1 | Cierre de protección documental: evidencia íntegra por instantánea, retirada autorizada (5 min, un uso, reautenticación), época de sesión y pestañas, cuarentena con recuperación por evidencia, estado de respaldo derivado | `docs/VISITAS_V161_F0R1.md` |

## 8. Reglas de Git

- Una rama por entrega, nacida de `main`, con commits por etapa.
- Sin push a `main`, sin reescribir ramas de otros y sin merge sin autorización.
- No incluir archivos de QA generados (ZIP, PDF de prueba) fuera de `docs/evidencias-*`.
- El control de artefactos del Release Gate rechaza archivos `.xlsx` en `docs/`.
