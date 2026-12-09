# Visitas 1.5 · Soportes documentales — guía para ChatGPT Work

> Estado: **propuesta desarrollada y probada solo en aislamiento** (PostgreSQL 16 local + módulo del Worker).
> No se aplicó en Supabase ni en Cloudflare. Ninguna instrucción de este documento debe ejecutarse en
> producción sin autorización expresa. No contiene secretos.

## 1. Qué ya funciona sin tocar la infraestructura

| Función | Dónde vive | Sincroniza |
|---|---|---|
| Reservas SIAGRI (varias por solicitud) y entregas parciales | campo `reservations` del registro de la solicitud (`followups`) | **Sí**, con el registro existente (no requiere cambios de backend) |
| Documentos adjuntos (copia optimizada 150–500 KB/página, PDF ≤ 2,5 MB) | almacén local IndexedDB `documents` (versión 4 de la base, aditiva) | **No** (solo en el teléfono y en el respaldo ZIP) |
| Original en carpeta local (File System Access API) | carpeta elegida por el usuario → `Visitas_CASUR_documentos/` | No aplica (queda en el dispositivo) |

No hay integración automática con SIAGRI: los números de reserva y las entregas se registran a mano.

## 2. Qué cambia la propuesta (aditiva y reversible)

Archivo: `supabase/propuestas/20261210000100_visitas_documentos.sql` (fuera de `supabase/migrations/` a propósito).

1. Almacén sincronizado nuevo `documents` en `visitas.records` (constraint `records_store_check`).
2. `visitas_api.push`: admite `documents`. La definición vigente se toma con `pg_get_functiondef` y se reemplaza
   **solo** la lista de almacenes; el bloque falla si el texto no aparece exactamente una vez.
3. `visitas.records_guard`: un documento con `copySha256` exige que la copia esté registrada (igual que una foto
   exige su original). Un documento sin copia (original solo en carpeta local) sincroniza solo metadatos.
4. Blobs: `application/pdf` además de imágenes (`blobs`, `quota_reservations`, `reserve_upload`). Cuotas, firma HMAC
   y conciliación siguen siendo las mismas.
5. Política `blobs_read`: también los blobs referidos por documentos visibles (mismas reglas de alcance).
6. Worker: firma `%PDF-` reconocida; **PDF aceptado solo si `ACCEPT_DOCUMENTS = '1'`**. Sin esa variable el Worker
   se comporta exactamente como 1.4.1.

Reversión: `supabase/propuestas/20261210000100_visitas_documentos.rollback.sql`. Se **niega** si ya existen
documentos sincronizados o PDF registrados (no borra datos). Sin datos, restituye funciones y constraints idénticos
(verificado comparando `pg_get_functiondef` antes y después).

## 3. Pruebas en aislamiento (ya ejecutadas por Claude)

```bash
cd infra/visitas && npm test
```

- `tests/documentos-propuesta.test.mjs`: estado vigente intacto sin la propuesta; propuesta aplicada (metadatos,
  copia exigida, asignaciones, aislamiento, lectura del supervisor); fotos sin regresión; doble aplicación rechazada;
  reversión con y sin datos; Worker con y sin `ACCEPT_DOCUMENTS`.
- Suite completa de infra: 80/80 (Worker, RLS, cuotas, pendientes, migración).

Estas pruebas **no** sustituyen la prueba real en QA.

## 4. Procedimiento sugerido para Work (solo QA, con autorización)

1. Respaldo lógico del esquema `visitas` del proyecto QA (nunca `control-tarjetas-demo`).
2. Ejecutar la propuesta en el SQL editor de QA. Verificar: `select value from visitas.settings where key = 'proposal_documents'`.
3. Worker QA: agregar la variable no secreta `ACCEPT_DOCUMENTS = 1` y volver a desplegar el Worker de QA.
4. Pruebas reales: subir un PDF chico (firma `%PDF-`), registrar un documento con y sin copia, comprobar visibilidad
   técnico/supervisor/administrador y que una foto sin original siga rechazada.
5. Medir CPU del Worker en el PUT de un PDF (mismo procedimiento que `CPU_WORKER_WORK.md`).
6. Si algo falla: quitar `ACCEPT_DOCUMENTS` y ejecutar la reversión (solo si aún no hay documentos sincronizados).

## 5. Pendiente del lado de la app (después de la prueba en QA)

La sincronización de `documents` en el cliente **no está activada**. Se activará en una entrega posterior, cuando
Work confirme la propuesta en QA: agregar `documents` a `SYNC_STORES` y subir la copia por el mismo camino de
originales (PUT al Worker con el SHA-256 de la copia). Hasta entonces los documentos quedan en el teléfono, en la
carpeta local (si se eligió) y en el respaldo ZIP.
