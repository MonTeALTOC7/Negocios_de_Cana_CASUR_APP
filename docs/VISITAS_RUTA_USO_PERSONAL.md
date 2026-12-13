# Visitas: ruta corta a una preview de uso personal

Fecha: 13-Dic-2026 · Alcance definido por el propietario funcional: **un solo usuario operativo** (Carlos); la jefatura
consulta resultados por reportería. No se desarrolla una plataforma multiusuario.

Candidata: Visitas **1.6.1 F0-R1** (código `16241bf`, docs `cac94c7`, rama `claude/maestro-central-visitas`, PR #79).
CI y Release Gate en verde. Se conserva todo; no hay reestructuración.

## 1. Estado por prioridad

| # | Función | Estado en 1.6.1 |
|---|---|---|
| 1 | Visitas y atenciones | Lista |
| 2 | Hallazgos y recomendaciones | Lista |
| 3 | Fotos georreferenciadas | Lista (EXIF + GPS; falta probar en el teléfono real) |
| 4 | Solicitudes de insumos y labores | Lista |
| 5 | Reservas SIAGRI | Lista |
| 6 | Entregas parciales | Lista |
| 7 | Documentos y comprobantes | Lista **en el equipo** (copia, carpeta local, respaldo ZIP). No viajan entre PC y teléfono salvo por ZIP |
| 8 | Expediente productor / finca / suerte | Listo |
| 9 | Reportería técnica y gerencial | Lista (informes, agenda, impresión/PDF) |
| 10 | Sincronización PC ↔ teléfono | Lista para registros y fotos (Worker QA). Documentos: no (ver § 3) |
| 11 | Offline | Listo (PWA, IndexedDB, cola) |
| 12 | Facilidad de uso | Aceptable; un punto a mejorar (§ 2, acción 2) |

Se conservan sin ampliarlos: inicio de sesión simple, protección contra pérdida (cerrar sesión no borra; retirar datos
exige respaldo), control de cuota gratuita (avisos de almacenamiento y operaciones), sin escritura anónima.

## 2. Acciones para tener la app utilizable

| Orden | Acción | Motivo | Quién | Esfuerzo |
|---|---|---|---|---|
| 1 | **Actualizar la preview del PR #79 a 1.6.1** (`preview-deploy/pr-73`, `{"sha": "cac94c7…", "pr": 79}`) | La preview actual corre **1.5.1**: su «cerrar sesión» borra documentos no respaldados. Es el único riesgo de pérdida de datos vigente | Claude, con tu autorización | Minutos |
| 2 | Botón **«Recuperar todos»** en Datos → cuarentena | Al pasar de 1.5 a 1.6.1, tus documentos anteriores quedan en cuarentena; hoy se recuperan de a uno. Con un único usuario es fricción pura | Claude | Pequeño (UI + 1 prueba) |
| 3 | Prueba real en tu teléfono y tu PC: foto con GPS, solicitud → reserva → entrega parcial, documento, informe, sincronizar, trabajar sin conexión | Validar el uso diario, no escenarios hipotéticos | Carlos | 1 jornada de campo |
| 4 | Corregir solo lo que la prueba 3 muestre que impide trabajar | — | Claude | Según resultado |
| 5 | Decidir el entorno de datos (§ 4) y el merge | Usar la app con datos reales | Carlos | Decisión |

Antes de la acción 1, en cada equipo que tenga datos: **Datos → Exportar todo** y guardar el ZIP fuera del equipo.

## 3. Documentos entre PC y teléfono

Ruta mínima sin infraestructura nueva: el documento se captura donde se usa; para llevarlo al otro equipo, **Exportar
todo** → copiar el ZIP → **Restaurar** (mismo usuario, se fusiona sin duplicar). Suficiente para un usuario.

La sincronización documental automática (F1–F3) queda **fuera de alcance** mientras este método sea práctico. Si no
lo es, la siguiente etapa es solo F2 mínima (subir y bajar comprobantes), que requiere activar `ACCEPT_DOCUMENTS` en el
Worker QA (Work) y `DOC_SYNC.enabled` en el cliente, con sus pruebas D1–D13.

## 4. Decisiones que te corresponden

1. **Autorizar la acción 1** (preview 1.6.1).
2. **Entorno:** el Worker y Supabase QA (US$0) marcan los registros como «pruebas». Para uso personal real, la opción más
   simple es usar ese mismo backend como el tuyo (sin servicios nuevos); pasarlo a «producción» es una decisión de
   configuración que hace Work, no código.
3. **Merge a `main`** cuando la prueba de campo sea satisfactoria.

## 5. Fuera de alcance (se suspende, se conserva lo hecho)

- Auditorías adicionales de F0 (la nueva auditoría independiente de 1.6.1 ya no es condición para la preview).
- Roles, jerarquías, asignaciones por zona/finca, permisos complejos, aislamiento entre varios técnicos (sigue
  funcionando, no se amplía).
- Sincronización documental F1–F3, backfill de asignaciones (H12), clasificación de errores (H8).
- Optimizaciones del Worker 1.5.6: medición del primer PDF, C12 determinista, deduplicación ≥ 3 MB, arnés de carga.
- Pruebas con cuentas sintéticas en ventanas acotadas, salvo que la prueba de campo lo pida.

Pendientes de terceros que **sí** conviene cerrar, sin costo: cerrar sesiones de cuentas sintéticas (nunca la cuenta
personal) y revisar `admin_unverified_files` sin borrar nada (Work, cuando pueda).
