# Visitas de Campo: documento maestro de continuidad

Punto de entrada para cualquier persona o agente que retome el módulo Visitas. **No contiene secretos.** Los tokens y
las claves viven solo en los paneles de Supabase y Cloudflare y en variables de entorno locales; nunca en el
repositorio.

Actualizado: 15-Dic-2026 · Visitas **1.10.0** candidata (UX04: expediente técnico e informes gerenciales, lectura e informes sin cambio de modelo; rama `claude/visitas-ux04-expediente-informes`, ver `docs/VISITAS_UX04_EXPEDIENTE_INFORMES.md`) · App Maestra 1.7.4 (candidata, sin publicar) · Visitas 1.9.0 publicada (UX03, PR #82, `main` `0370956f47d2f9610e1d671f226ccf81872764a5`, Pages 49441245134, App Maestra 1.7.3) · Anterior: 15-Dic-2026 · Visitas **1.9.0** candidata (UX03: iconografía agronómica, mapas y evidencias, solo presentación; rama `claude/visitas-ux03-iconografia-gis`, ver `docs/VISITAS_UX03_ICONOGRAFIA_GIS.md`) · App Maestra 1.7.3 (candidata, sin publicar) · Visitas 1.8.0 publicada (UX02, PR #81, `main` `8f2b7a1`, App Maestra 1.7.2) · Anterior: 14-Dic-2026 · Visitas **1.8.0** candidata (UX02: formularios y operaciones de campo, solo presentación y organización; rama `claude/visitas-ux02-operaciones`, ver `docs/VISITAS_UX02_OPERACIONES.md`) · Visitas 1.7.0 publicada (UX01, `main` `8f8e856`, PR #80, App Maestra 1.7.1) · App Maestra 1.7.2 (candidata, sin publicar) · Anterior: Visitas **1.7.0** candidata (UX01: rediseño visual empresarial de Inicio, Gestión y navegación, solo presentación; rama `claude/visitas-ux01-dashboard`, ver `docs/VISITAS_UX01_REDISENO.md`; en `main`: 1.6.6) · Visitas 1.6.6 (integrada en `main` `cfe8f4e`; 1.6.6: borrador protegido del formulario Configuración de Datos y sesión mostrada registrada en cada pintado; 1.6.5 rechazada por Work (pérdida intermitente); 1.6.4: migración SQL `20261215000100` aplicada por Work en QA, P1 cerrado; 1.6.3: correcciones operativas sobre 1.6.2 `df8f4ac`; incluye 1.6.1 F0-R1 `16241bf`: cierre de protección documental tras la validación de Codex que rechazó 1.6.0; IndexedDB v5) + backend 1.5.6 (Worker candidato: diagnóstico del primer PDF y arnés QA aparte para C12; sin SQL nueva; incluye 1.5.2–1.5.5) · App Maestra 1.7.0 (candidata, sin publicar).

## 1. Estado actual

> **Alcance vigente (13-Dic-2026):** uso personal de un solo usuario operativo; ruta a la preview y lo que queda fuera
> de alcance en `docs/VISITAS_RUTA_USO_PERSONAL.md`.

| Aspecto | Estado |
|---------|--------|
| Rama de trabajo | `claude/maestro-central-visitas` (PR #79). Sin merge, sin producción |
| Base de producción | `main`, sin cambios de Visitas 1.x publicados |
| Supabase / Worker / R2 | En QA, operados por Work. Proyecto prohibido: `control-tarjetas-demo` |
| Worker QA | `casur-visitas-14-qa` (URL en el cuerpo del PR #79) |
| Preview | `pr-79.casur-maestro-ux-review.pages.dev`. Se publica solo con autorización, desde la rama `preview-deploy/pr-73`: edita `.github/preview-request.json` con `{"sha", "pr": 79}`. Verificación en `__preview.json` |
| Presupuesto | US$0 mensuales. No contratar planes de pago |
| QA (según Work) | Respaldo real y restauración aislada hechos; **r3 aplicada** (no se modifica retroactivamente); propuesta **20261211000100 aplicada** (`record_has_file` verificada); Worker **1.5.5** desplegado (`casur-visitas-14-qa`) y aprobado salvo C12 y la parte de F13 que depende de ella (antes: 1.5.4, versión `c16ab826-df5a-42f8-bb13-190b086f189e`). Huella de respaldo y restauración 31/31. `RECONCILE_DEFAULT_LIMIT=5`. Conservados: 11 registros, 24 archivos, 4 perfiles; 0 asociaciones no verificables |
| Protección documental (F0-R1, 1.6.1) | Candidata **sin desplegar** (ni en preview) hasta una nueva auditoría independiente. 1.6.0 (`4444fc3`) fue rechazada por Codex; 1.6.1 corrige V-P1-01…V-P2-01: evidencia íntegra por instantánea ZIP, retirada con reautenticación y autorización de 5 minutos, época de sesión, cuarentena. Ver `docs/VISITAS_V161_F0R1.md`. Retorno compatible: 1.6.0 (v5); nunca 1.5.x |
| Soportes documentales sincronizados | **No activos.** `ACCEPT_DOCUMENTS` sin activar en QA; cliente con `DOC_SYNC.enabled = false` y `documents` fuera de `SYNC_STORES`. Ver `docs/VISITAS_V152_HOTFIX_DOCUMENTAL.md` |
| Seguridad de archivos (fotos) | Vulnerabilidad preexistente **cerrada en QA** con la r3 y el Worker 1.5.3. Ver `docs/VISITAS_V153_SEGURIDAD_ARCHIVOS.md` |
| CPU de carga (Workers Free) | Work midió 1.5.4 en QA: carga nueva 3 ms P50 / ≤ 5 ms máx (1–5 MB, JPEG y PNG); reintento por `PUT` directo hasta 14 ms a 5 MB; prueba de alterado OK. Worker 1.5.5 en QA: `registro-existente` 6–8 ms (1–5 MB); primer PDF de un aislamiento nuevo 11 ms (resto ≤ 6 ms); deduplicación PNG 5 MB 13 ms. Worker **1.5.6** candidato: cabecera `X-Visitas-Aislamiento` y medición `arranque` para separar frío y primer uso; deduplicación de 5 MB diagnosticada, con alternativa documentada. **Cumplimiento Free no certificado** (P99 no estimable). Ver `docs/VISITAS_V156_CPU_CONCILIACION.md` |

## 2. Roles

- **Claude:** desarrollador exclusivo.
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

- **Cliente: `modules/visitas/`** (PWA en módulos ES, sin dependencias externas)
  - `js/store.js`: IndexedDB `casur-visitas` v4.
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
- **Backend: `infra/visitas/`**
  - `supabase/migrations/`: lo aplicado en QA. Las pruebas lo aplican automáticamente.
  - `supabase/propuestas/`: migraciones propuestas con su reversión. **No se aplican automáticamente.**
  - `worker/src/index.js`: autenticación, sincronización, blobs R2 con cuotas y conciliación.
  - `tools/conciliar-lotes.mjs`: conciliación en lotes sucesivos.
  - `tools/perfilar-carga.mjs` (perfil local de CPU en workerd) y `tools/medir-carga-qa.mjs` (medición real en QA).
  - `tests/`: PostgreSQL 16 real (`dev/pg.mjs`) y el Worker en Node.
  - Guías: `ENTREGA_DESPLIEGUE.md`, `DOCUMENTOS_WORK.md` y `CPU_WORKER_WORK.md`.
- **QA: `tools/qa-visitas*.cjs`** (Playwright con datos sintéticos).

## 5. Cómo verificar

Desde la raíz del repositorio:

```bash
node --test tests/*.test.mjs
```

```bash
(cd infra/visitas && npm test)
```

```bash
(cd infra/visitas && PG_VERSION=17 npm test)
```

El backend debe pasar en PostgreSQL 16 y 17 (Supabase QA usa 17.11).

```bash
python3 -m http.server 4590 --bind 127.0.0.1
```

Con el servidor en marcha, en otra terminal:

```bash
NODE_PATH=$(npm root -g) node tools/qa-visitas.cjs http://127.0.0.1:4590/ /tmp/qa
```

Las demás suites se ejecutan igual: `qa-visitas-evidencias`, `-solicitudes`, `-etiquetas`, `-informes`, `-documentos`,
`-migracion`, `-remoto`, `-sync` y `-consolidacion`. La excepción es `qa-visitas-update.cjs`, que recibe solo el directorio de salida.

```bash
node tools/runtime-assets.mjs --write
```

Ejecútalo tras cualquier cambio en JS o CSS de un módulo.

```bash
bash tools/release-gate-local.sh origin/main
```

## 6. Pendientes que dependen de terceros

| Pendiente | Responsable | Guía |
|-----------|-------------|------|
| Desplegar el Worker 1.5.6 en QA y medir el primer PDF con el protocolo progresivo (`medir-carga-qa.mjs arranque`, dos ventanas) | Work, con autorización | `infra/visitas/DOCUMENTOS_WORK.md` §4.4, `infra/visitas/CPU_WORKER_WORK.md` §3.9 |
| C12 determinista con el arnés QA aparte (`lote3`, `lote5`, `mixto`, `suma`, `tamano`) y completar F13; retirar el arnés al terminar | Work, con autorización | `infra/visitas/CPU_WORKER_WORK.md` §3.10 |
| Frecuencia de la deduplicación ≥ 3 MB (`flujo-existente`) y decisión sobre la verificación delegada en R2 | Work mide; responsable decide, con Claude | `infra/visitas/CPU_WORKER_WORK.md` §3.11 |
| Cerrar las sesiones de las cuentas sintéticas (nunca la cuenta personal) | Work | `infra/visitas/CPU_WORKER_WORK.md` §3.12 |
| Pruebas reales F1–F14 (fotos), C1–C6 (carga) y D1–D13 (documentos con `ACCEPT_DOCUMENTS=1`, solo cuando se autorice) | Work, con autorización | `infra/visitas/DOCUMENTOS_WORK.md` §4.2–5 |
| Revisar las asociaciones históricas no verificables (`admin_unverified_files`) sin borrar nada | Work y responsable | `infra/visitas/DOCUMENTOS_WORK.md` §1.2 |
| Puertas documentales: backend (D1–D13 en ventana acotada), rendimiento PDF, cliente y liberación, por separado | Work / responsable / Claude | `infra/visitas/DOCUMENTOS_WORK.md` §7 |
| Pruebas en teléfonos reales: cámara, GPS, carpeta local e impresión | Work y técnicos | `docs/VISITAS_V15_EVOLUCION.md` §15 |
| Actualizar el preview del PR #79 | Claude, con autorización | Rama `preview-deploy/**` |
| Merge y publicación | Responsable del proyecto | Release Gate en CI |

## 7. Historial de versiones de Visitas

| Versión | Contenido | Documento |
|---------|-----------|-----------|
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
| 1.10.0 · UX04 | Expediente técnico (indicadores agronómicos ponderados del Maestro, gestión por período con detalle, situación agronómica, cronología integral, pestaña Solicitudes), catálogo con situación de gestión, centro de informes por propósito, gestión del período filtrable, integridad histórica en la visita, impresión carta. Candidata | `docs/VISITAS_UX04_EXPEDIENTE_INFORMES.md` |
| 1.8.0 · UX02 | Formularios y operaciones de campo. Publicada: PR #81, `main` `8f2b7a1`, App Maestra 1.7.2 | `docs/VISITAS_UX02_OPERACIONES.md` |
| 1.6.6 | Protección explícita de las ediciones no guardadas de Configuración (borrador en memoria de la pestaña, independiente del DOM, por identidad y sesión) y corrección de la causa de la pérdida intermitente de 1.6.5 | `docs/VISITAS_V166_EDICIONES_NO_GUARDADAS.md` |
| 1.6.5 | Datos absorbe los cambios ordinarios de otra pestaña sin reconstruirse: no se pierde lo que se escribe (valor, foco, cursor); sesión, identidad y bloqueo siguen reconstruyendo | `docs/VISITAS_V165_EDICION_PESTANAS.md` |
| 1.6.4 | Recuperación automática de fotos tras una carga incompleta (SQL de reservas; Worker 1.5.6 sin cambios) y aviso de retirada en vivo | `docs/VISITAS_V164_CIERRE.md` |
| 1.6.3 | Correcciones operativas: instantánea formato 2 (Pansaco), fechas de Managua, saldos con unidad, Datos en vivo, mapa y solicitud móvil | `docs/VISITAS_V163_CORRECCIONES.md` |
| 1.6.2 | Uso personal: «Recuperar todos», adopción de la sesión anterior al actualizar, ruta 1.5.1 → 1.6.2 probada | `docs/VISITAS_RUTA_USO_PERSONAL.md` |
| 1.6.1 · F0-R1 | Cierre de protección documental: evidencia íntegra por instantánea, retirada autorizada (5 min, un uso, reautenticación), época de sesión y pestañas, cuarentena con recuperación por evidencia, estado de respaldo derivado | `docs/VISITAS_V161_F0R1.md` |

## 8. Reglas de Git

- Trabajar solo en la rama de trabajo, con commits por etapa.
- Sin push a `main`, sin force push y sin merge sin autorización.
- No incluir archivos de QA generados (ZIP, PDF de prueba) fuera de `docs/evidencias-*`.
- El control de artefactos del Release Gate rechaza archivos `.xlsx` en `docs/`.
