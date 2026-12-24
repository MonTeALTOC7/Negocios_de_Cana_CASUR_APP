# Visitas de Campo: documento maestro de continuidad

Punto de entrada para cualquier persona o agente que retome el módulo Visitas. **No contiene secretos.** Los tokens y
las claves viven solo en los paneles de Supabase y Cloudflare y en variables de entorno locales; nunca en el
repositorio.

> **Candidata en revisión (22-Dic-2026):** App Maestra 1.7.5 · Visitas **1.11.0** (UX05 F0–F1, base segura y campo
> confiable). Sin publicar ni merge; producción sigue en 1.7.4 · 1.10.0. Ver `docs/VISITAS_UX05_F0_F1.md` (incluye
> cómo revertir y cómo controlar equipos antiguos antes de escribir formatos nuevos) y la auditoría
> `docs/VISITAS_UX05_AUDITORIA.md`. Dictamen: `docs/VISITAS_UX05_DICTAMEN.md`. Prueba en Android:
> `docs/VISITAS_UX05_VALIDACION_ANDROID.md`. Siguiente etapa: `docs/VISITAS_UX05_F2_PLAN.md`.
>
> **Sobre ella (22-Dic-2026):** App 1.7.6 · Visitas **1.12.0** (UX05 F2.1, corregir registros existentes), en una rama
> independiente basada en `aff6254`. Sin publicar ni merge. Ver `docs/VISITAS_UX05_F2_1.md`.
>
> **Sobre F2.1:** App 1.7.7 · Visitas **1.13.0** (UX05 F2.3, eliminar y recuperar, fotos incluidas), rama
> `claude/visitas-ux05-f2-3-eliminar`. Sin publicar ni merge. Ver `docs/VISITAS_UX05_F2_3.md`.
>
> **Sobre F2.3:** App 1.7.8 · Visitas **1.14.0** (UX05 F2.2, vincular desde los dos extremos), rama
> `claude/visitas-ux05-f2-2-vincular`. Sin publicar ni merge. Ver `docs/VISITAS_UX05_F2_2.md`.
>
> **Publicación autorizada (22-Dic-2026):** App 1.7.9 · Visitas **1.14.1**, que reúne las cuatro entregas anteriores y la
> corrección de los conflictos con registros eliminados. Condiciones, pruebas, riesgos y reversión:
> `docs/VISITAS_UX05_PUBLICACION.md`.
>
> **Siguiente entrega (23-Dic-2026):** App 1.8.0 · Visitas **1.15.0**, acciones donde aparece cada registro y visitas sin
> hallazgos: `docs/VISITAS_UX05_1_15.md`.
>
> **F3.1 (23-Dic-2026):** App 1.9.0 · Visitas **1.16.0**, dibujos y etiqueta por datos, bajo las diez condiciones de
> publicación: `docs/VISITAS_UX05_1_16.md`.
>
> **F3.3 (23-Dic-2026):** App 1.11.0 · Visitas **1.18.0**, comunicar al productor: `docs/VISITAS_UX05_1_18.md`. F3 completa.
> **F4.1 y F4.2 (23-Dic-2026):** App 1.12.0 · Visitas **1.19.0**, subida selectiva de fotos. **Publicada apagada** (PR #94,
> `main` `62b142c`): `docs/VISITAS_UX05_1_19.md`. F4.3 no está autorizada.
> **F5 (23-Dic-2026):** App 1.13.0 · Visitas **1.20.0**, informes en PDF y Excel. Publicada (PR #95,
> `main` `562e56c`): `docs/VISITAS_UX05_1_20.md`.
> **F7 (24-Dic-2026):** App 1.14.0 · Visitas **1.21.0**, panel de almacenamiento, solo consulta. En PR, sin publicar:
> `docs/VISITAS_UX05_1_21.md`.
>
> **F3.2 (23-Dic-2026):** App 1.10.0 · Visitas **1.17.0**, evidencia rápida y «Por ordenar»: `docs/VISITAS_UX05_1_17.md`.
>
> **Aceptación e integración (22-Dic-2026), solo documentos y pruebas:** guía única de Android
> `docs/VISITAS_UX05_ACEPTACION_ANDROID.md`; cómo integrar las cuatro PR `docs/VISITAS_UX05_INTEGRACION.md`; permisos para
> eliminar y equipos antiguos `docs/VISITAS_UX05_PERMISOS_Y_EQUIPOS.md`; diseño de F3 `docs/VISITAS_UX05_F3_DISENO.md`.

Actualizado: 19-Dic-2026 · **Visitas en PRODUCCIÓN** (Zafra 2026/2027) · App Maestra **1.7.4** · Visitas **1.10.0** publicadas (UX04, PR #83, `main` `92211c8`). La transición a producción fue una operación de datos e infraestructura, sin cambio de código ni de versión: PR #84, revisión 3.1, commit `8a00471`; ver `docs/VISITAS_PUESTA_OPERACION_ZAFRA_2627.md`.

<details><summary>Historial de este encabezado</summary>

Actualizado: 15-Dic-2026 · Visitas **1.10.0** candidata (UX04: expediente técnico e informes gerenciales, lectura e informes sin cambio de modelo; rama `claude/visitas-ux04-expediente-informes`, ver `docs/VISITAS_UX04_EXPEDIENTE_INFORMES.md`) · App Maestra 1.7.4 (candidata, sin publicar) · Visitas 1.9.0 publicada (UX03, PR #82, `main` `0370956f47d2f9610e1d671f226ccf81872764a5`, Pages 49441245134, App Maestra 1.7.3) · Anterior: 15-Dic-2026 · Visitas **1.9.0** candidata (UX03: iconografía agronómica, mapas y evidencias, solo presentación; rama `claude/visitas-ux03-iconografia-gis`, ver `docs/VISITAS_UX03_ICONOGRAFIA_GIS.md`) · App Maestra 1.7.3 (candidata, sin publicar) · Visitas 1.8.0 publicada (UX02, PR #81, `main` `8f2b7a1`, App Maestra 1.7.2) · Anterior: 14-Dic-2026 · Visitas **1.8.0** candidata (UX02: formularios y operaciones de campo, solo presentación y organización; rama `claude/visitas-ux02-operaciones`, ver `docs/VISITAS_UX02_OPERACIONES.md`) · Visitas 1.7.0 publicada (UX01, `main` `8f8e856`, PR #80, App Maestra 1.7.1) · App Maestra 1.7.2 (candidata, sin publicar) · Anterior: Visitas **1.7.0** candidata (UX01: rediseño visual empresarial de Inicio, Gestión y navegación, solo presentación; rama `claude/visitas-ux01-dashboard`, ver `docs/VISITAS_UX01_REDISENO.md`; en `main`: 1.6.6) · Visitas 1.6.6 (integrada en `main` `cfe8f4e`; 1.6.6: borrador protegido del formulario Configuración de Datos y sesión mostrada registrada en cada pintado; 1.6.5 rechazada por Work (pérdida intermitente); 1.6.4: migración SQL `20261215000100` aplicada por Work en QA, P1 cerrado; 1.6.3: correcciones operativas sobre 1.6.2 `df8f4ac`; incluye 1.6.1 F0-R1 `16241bf`: cierre de protección documental tras la validación de Codex que rechazó 1.6.0; IndexedDB v5) + backend 1.5.6 (Worker candidato: diagnóstico del primer PDF y arnés QA aparte para C12; sin SQL nueva; incluye 1.5.2–1.5.5) · App Maestra 1.7.0 (candidata, sin publicar).

</details>

## 1. Estado actual

> **Estado operativo vigente (19-Dic-2026):** Visitas opera en **producción** para la Zafra 2026/2027, con un único
> usuario operativo, la cuenta personal del propietario. Lo que queda fuera de alcance figura en
> `docs/VISITAS_RUTA_USO_PERSONAL.md`.
>
> **Único pendiente:** la aceptación funcional del **primer registro real** y su sincronización (§6).

| Aspecto | Estado |
|---------|--------|
| Producción (PWA) | `main` `92211c8`: App Maestra 1.7.4 · Visitas 1.10.0, publicada el 16-Dic-2026 |
| Entorno de datos | **`produccion`** desde el 19-Dic-2026. Lo informan `visitas.settings.environment` y `/health` del Worker. La franja «Entorno de DESARROLLO» ya **no** se muestra, porque la app la oculta solo cuando el servidor informa `produccion`. |
| Supabase | Proyecto compartido `fbatjsbdybliradxjhdm`, esquemas `visitas` y `visitas_api`. Verificación de puesta en producción: 15/15. Lo comparten Riego e Inventario. Proyecto prohibido: `control-tarjetas-demo` |
| Worker | **`casur-visitas-14-qa`**: el nombre es histórico, pero **opera en producción** (`ENVIRONMENT=produccion`, `ACCEPT_DOCUMENTS=0`). No se renombra, porque cambiaría la URL configurada en los equipos. |
| R2 | Bucket **`casur-visitas-originales-desarrollo`**: el nombre es histórico, pero es el **bucket de producción**. Los 176 originales de prueba se eliminaron. Se conservan 3 objetos ajenos a Visitas. Base de almacenamiento: 94.297 bytes. |
| Datos | Puesta en cero el 19-Dic-2026: se retiraron 70 registros de prueba. Los 8 perfiles sintéticos quedaron desactivados (no borrados). Único administrador activo: la cuenta personal del propietario. La PC y el teléfono fueron retirados y no hay registros ficticios posteriores. Se conservaron la auditoría, los contadores mensuales y la secuencia de cambios. |
| Respaldo de la etapa de pruebas | Externo y cifrado; lo conserva el propietario hasta la aceptación definitiva. Las credenciales temporales (token de R2) están revocadas. |
| Preview (solo para revisar candidatas; producción se publica en GitHub Pages desde `main`) | `pr-79.casur-maestro-ux-review.pages.dev`. Se publica solo con autorización, desde la rama `preview-deploy/pr-73`: edita `.github/preview-request.json` con `{"sha", "pr": 79}`. Verificación en `__preview.json` |
| Presupuesto | US$0 mensuales. No contratar planes de pago |
| Backend aplicado (verificado por Work antes de la puesta en producción) | Respaldo real y restauración aislada hechos; **r3 aplicada** (no se modifica retroactivamente); propuesta **20261211000100 aplicada** (`record_has_file` verificada); Worker **1.5.5** desplegado (`casur-visitas-14-qa`) y aprobado salvo C12 y la parte de F13 que depende de ella (antes: 1.5.4, versión `c16ab826-df5a-42f8-bb13-190b086f189e`). Huella de respaldo y restauración 31/31. `RECONCILE_DEFAULT_LIMIT=5`. |
| Protección documental (F0-R1, 1.6.1) | **Publicada**: incluida en `main` desde 1.6.6. Cubre evidencia íntegra por instantánea ZIP, retirada con reautenticación y autorización de 5 minutos, época de sesión y cuarentena. Ver `docs/VISITAS_V161_F0R1.md` |
| Soportes documentales sincronizados | **No activos.** `ACCEPT_DOCUMENTS=0` en el Worker de producción; cliente con `DOC_SYNC.enabled = false` y `documents` fuera de `SYNC_STORES`. Ver `docs/VISITAS_V152_HOTFIX_DOCUMENTAL.md` |
| Seguridad de archivos (fotos) | Vulnerabilidad preexistente **cerrada** con la r3 y el Worker 1.5.3, vigentes en producción. Ver `docs/VISITAS_V153_SEGURIDAD_ARCHIVOS.md` |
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

## 6. Pendientes

**Único pendiente vigente:** la aceptación funcional del primer registro real y su sincronización.

| Pendiente | Responsable | Criterio de aceptación |
|-----------|-------------|------------------------|
| **Primer registro operativo real**: un hallazgo con foto, capturado sin conexión y sincronizado al recuperarla | Propietario | El registro aparece en la PC y el teléfono con su foto. En Supabase queda con `environment = produccion`. No hay franja de desarrollo. |
| Aceptación definitiva | Propietario | Tras la aceptación, y con autorización, se elimina el respaldo temporal de la etapa de pruebas (`infra/visitas/operacion/GUIA_WORK.md`, paso 12) |

**Fuera del alcance vigente.** No son pendientes; se retoman solo con una nueva autorización:

- sincronización documental (`ACCEPT_DOCUMENTS`, D1–D13);
- mediciones del Worker 1.5.6 (primer PDF, C12, deduplicación ≥ 3 MB);
- revisión de asociaciones históricas (sin objeto tras la puesta en cero);
- UX05.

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

- Trabajar solo en la rama de trabajo, con commits por etapa.
- Sin push a `main`, sin force push y sin merge sin autorización.
- No incluir archivos de QA generados (ZIP, PDF de prueba) fuera de `docs/evidencias-*`.
- El control de artefactos del Release Gate rechaza archivos `.xlsx` en `docs/`.
