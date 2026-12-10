# Visitas 1.5.2 · Hotfix de integridad documental y validación de backend

> **Superado por 1.5.3** (`docs/VISITAS_V153_SEGURIDAD_ARCHIVOS.md`): la propuesta r2 se consolidó en la **r3**, que
> además cierra el riesgo de fotos del § 7. Work aplica solo la r3; este documento queda como historial.

Fecha: 10-Dic-2026 · Rama `claude/maestro-central-visitas` (PR #79) · Base 1.5.1 (`387e964`).
Alcance: **solo backend y pruebas** (propuesta SQL, Worker, contrato, guías). El frontend servido es el de 1.5.1, sin
cambios: no hay cambio de versión de la app ni republicación de la preview. No se aplicó nada en Supabase ni en
Cloudflare. **Ninguna prueba real está aprobada:** todo lo de abajo se ejecutó en aislamiento.

## 1. Causa raíz

**Fallo A (propuesta SQL r1).** `records_guard` validaba la copia de un documento solo `if copySha256 <> ''`. Un
documento sin SHA se trataba igual que uno «solo en carpeta local», sin mirar su modalidad: un documento `app` (copia
obligatoria) entraba sin copia. Además la verificación solo comprobaba que el blob existiera, no quién lo había cargado:
con un SHA conocido se podía asociar —y, vía `blobs_read`, leer— el archivo de otro usuario. Reproducido en PostgreSQL
17.11 contra la r1: 10 de 14 pruebas de integridad fallaban (documento `app` sin SHA → `ok`; blob ajeno → `ok`).

**Fallo B (Worker).** `sniffsAs('application/pdf')` comprobaba solo los 5 primeros bytes (`%PDF-`). Un PDF truncado, o
cinco bytes `%PDF-` seguidos de cualquier cosa, pasaban, se reservaba cuota y se escribían en R2.

## 2. Correcciones

- **SQL r2** (`infra/visitas/supabase/propuestas/20261210000100_visitas_documentos.sql`):
  - modalidad explícita y obligatoria;
  - copia obligatoria en `app`/`hibrido` (excepción única y documentada `pdf-grande`);
  - SHA, MIME y tamaño validados; blob registrado con el mismo tamaño y tipo;
  - posesión del archivo en `visitas.blob_grants`, alimentada por `register_blob` (`carga`), `admin_resolve_upload`
    (`conciliacion`) y `visitas_api.claim_blob` (`duplicado`, deduplicación legítima con firma del Worker);
  - registro asociado visible por RLS y del mismo productor; rutas de carpeta solo relativas.
  - Las inyecciones en funciones vigentes usan reemplazos que exigen una coincidencia exacta y única.
  - Se niega a aplicarse dos veces.
- **Reversión r2:** se niega con datos documentales; sin datos restituye todo idéntico (instantánea comparada).
- **Worker:**
  - `worker/src/pdf.js` hace la validación estructural acotada, sin dependencias; se ejecuta antes del SHA-256, de la
    reserva y de R2 (422 `PDF_INVALID`);
  - `MAX_DOCUMENT_BYTES` (2,5 MiB por defecto);
  - mensajes 415 claros;
  - `claim_blob` al reenviar un contenido existente con documentos activados;
  - originales servidos con CSP `sandbox` y los PDF como `attachment`.
- **Contrato** `infra/visitas/contracts/documentos.mjs`: módulo puro con modalidades, estados de copia, validación,
  conversión de documentos locales 1.5.x y plan de sincronización (copia → verificación → metadatos).
- **Cliente:** sin cambios. `DOC_SYNC.enabled = false` y `documents` fuera de `SYNC_STORES`, vigilado por
  `tests/visitas-documentos-sync-gate.test.mjs`, que también prueba la paridad cliente ↔ contrato.
- **Respaldo:**
  - `tools/huella-visitas.sql` toma una huella sin secretos;
  - `tools/verificar-respaldo.mjs` hace la restauración aislada;
  - `tools/normalizar-permisos-restauracion.sql`: **hallazgo nuevo** — restaurar un `pg_dump` en Supabase amplía los
    permisos de `anon`/`authenticated` por los privilegios predeterminados del destino; el procedimiento lo corrige y
    la prueba lo detecta.

## 3. Contrato final de modalidades

Ver `infra/visitas/DOCUMENTOS_WORK.md` § 1 (tabla completa). Resumen:

- `app` y `hibrido` exigen copia verificada y poseída.
- `carpeta` lleva solo metadatos.
- `hibrido` + `pdf-grande` (PDF > 2,5 MiB) lleva solo metadatos.
- Cualquier otra modalidad se rechaza.

## 4. Validación PDF: estrategia y límites

Ver `DOCUMENTOS_WORK.md` § 4.1. Se comprueba:

- cabecera, `%%EOF` final y `startxref`;
- la tabla o el flujo XRef (FlateDecode + predictor PNG) y la cadena `/Prev` y `/XRefStm` sin ciclos;
- `/Root` como catálogo;
- una muestra de objetos en sus offsets.

Todo acotado: 32 secciones, 200 000 entradas, 4 MiB descomprimidos y 12 objetos muestreados. No interpreta el
contenido de las páginas ni es un antivirus.

## 5. Resultados (aislamiento)

| Suite | PostgreSQL 16.15 | PostgreSQL 17.11 (`17.11-1.pgdg24.04+2`) |
|---|---|---|
| `infra/visitas` completa | 135/135 | 135/135 |
| · `documentos-integridad` (fallo A, 14) | 14/14 | 14/14 |
| · `worker-documentos` (fallo B, 39) | 39/39 | 39/39 |
| · `respaldo` (volcado → restauración → huella) | 1/1 | 1/1 |
| Reproducción del fallo A contra la r1 | — | 10/14 fallan (esperado) |

PDF de prueba: 7 sintéticos (digital, escaneado, multipágina, xref comprimida, incremental, incremental comprimido,
linealizado), todos `qpdf --check` correctos. Negativos (18): vacío, `%PDF-` solo, cabecera con relleno, truncados al
10/50/95 %, sin `%%EOF`, comprimido truncado, `startxref` falso o fuera del archivo, offsets falsos, sin `/Root`,
`/Root` no catálogo, `/Prev` circular, datos tras `%%EOF`, flujo XRef alterado, JPEG como PDF y versión no admitida.
Más 200 entradas aleatorias: ninguna excepción. En workerd (Miniflare) los PDF comprimidos se validan con
`DecompressionStream` y el truncado no llega a R2.

## 6. Riesgos de CPU

Ver `infra/visitas/CPU_WORKER_WORK.md` § 3.5. En local, `validatePdf` cuesta 0,03–0,7 ms (p50) y no crece con el
tamaño. El SHA-256 que ya existía cuesta 0,8–3,3 ms para 1–5 MB y sigue siendo el costo dominante de `PUT`. El
riesgo real es una foto grande (5 MB) cerca del límite de 10 ms de Workers Free. Lo mide Work, sin plan de pago. La
conciliación sigue con lotes de 5 (o 3).

## 7. Riesgos y pendientes

- **Preexistente, fotos:** con el SHA de una foto ajena se puede crear un registro `photos` propio y leer el
  original. No se cambia en 1.5.2, porque alteraría el flujo vigente de fotos; se propone extender `blob_grants` a
  fotos en una entrega posterior.
- Restaurar un respaldo exige el paso de normalización de permisos (§ 2).
- Activación del cliente: pendiente de las precondiciones de `DOCUMENTOS_WORK.md` § 7.

## 8. Próxima intervención de Work

1. Respaldo y huella de QA; restauración verificada con `tools/verificar-respaldo.mjs` (§ 2 de la guía).
2. Aplicar la propuesta r2 en QA (PostgreSQL 17.11) y ejecutar las consultas de verificación (§ 3).
3. Desplegar el Worker candidato en QA, primero sin `ACCEPT_DOCUMENTS` (fotos iguales) y después con
   `ACCEPT_DOCUMENTS=1` (§ 4).
4. Pruebas reales 1–13 (§ 5) y medición de CPU (`CPU_WORKER_WORK.md` § 3.3–3.5: lotes 5 y 3, fotos de 1/3/5 MB, PDF).
5. Informar los resultados con evidencia y sin tokens. Ante cualquier fallo, revertir según el § 6 de la guía: nunca
   borrar datos para forzar la reversión.
