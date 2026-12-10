# Visitas de Campo: documento maestro de continuidad

Punto de entrada para cualquier persona o agente que retome el módulo Visitas. **No contiene secretos.** Los tokens y
las claves viven solo en los paneles de Supabase y Cloudflare y en variables de entorno locales; nunca en el
repositorio.

Actualizado: 10-Dic-2026 · Visitas 1.5.1 (frontend) + backend 1.5.3 (seguridad de archivos; incluye el hotfix 1.5.2) · App Maestra 1.7.0 (candidata, sin publicar).

## 1. Estado actual

| Aspecto | Estado |
|---------|--------|
| Rama de trabajo | `claude/maestro-central-visitas` (PR #79). Sin merge, sin producción |
| Base de producción | `main`, sin cambios de Visitas 1.x publicados |
| Supabase / Worker / R2 | En QA, operados por Work. Proyecto prohibido: `control-tarjetas-demo` |
| Worker QA | `casur-visitas-14-qa` (URL en el cuerpo del PR #79) |
| Preview | `pr-79.casur-maestro-ux-review.pages.dev`. Se publica solo con autorización, desde la rama `preview-deploy/pr-73`: edita `.github/preview-request.json` con `{"sha", "pr": 79}`. Verificación en `__preview.json` |
| Presupuesto | US$0 mensuales. No contratar planes de pago |
| Soportes documentales sincronizados | **No activos.** Propuesta SQL **r3** y Worker 1.5.3 probados solo en aislamiento (PostgreSQL 16.15 y 17.11). Sin aplicar en Supabase ni desplegar. Cliente con `DOC_SYNC.enabled = false` y `documents` fuera de `SYNC_STORES`. Ver `docs/VISITAS_V152_HOTFIX_DOCUMENTAL.md` |
| Seguridad de archivos (fotos) | Vulnerabilidad preexistente (conocer el SHA de una foto ajena permitía leerla) **cerrada en la propuesta r3**, que aún no está aplicada: **en QA sigue abierta** hasta que Work aplique r3 y despliegue el Worker 1.5.3. Ver `docs/VISITAS_V153_SEGURIDAD_ARCHIVOS.md` |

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
| Medir la CPU real del Worker (lotes de 5 y 3; rutas frecuentes; fotos de 1, 3 y 5 MB; PDF; autorización de archivos) | Work | `infra/visitas/CPU_WORKER_WORK.md` §3.3–3.6 |
| Respaldo y restauración verificados de QA (huella + `verificar-respaldo.mjs`) | Work | `infra/visitas/DOCUMENTOS_WORK.md` §2 |
| Procedimiento único: respaldo real de QA, aplicar la propuesta **r3** (no la r2), desplegar el Worker 1.5.3, pruebas reales F1–F14 (fotos) y D1–D13 (documentos con `ACCEPT_DOCUMENTS=1`) | Work, con autorización | `infra/visitas/DOCUMENTOS_WORK.md` §3–5 |
| Revisar las asociaciones históricas no verificables (`admin_unverified_files`) sin borrar nada | Work y responsable | `infra/visitas/DOCUMENTOS_WORK.md` §1.2 |
| Activar la sincronización documental en el cliente (tras todo lo anterior) | Claude | `infra/visitas/DOCUMENTOS_WORK.md` §7 |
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

## 8. Reglas de Git

- Trabajar solo en la rama de trabajo, con commits por etapa.
- Sin push a `main`, sin force push y sin merge sin autorización.
- No incluir archivos de QA generados (ZIP, PDF de prueba) fuera de `docs/evidencias-*`.
- El control de artefactos del Release Gate rechaza archivos `.xlsx` en `docs/`.
