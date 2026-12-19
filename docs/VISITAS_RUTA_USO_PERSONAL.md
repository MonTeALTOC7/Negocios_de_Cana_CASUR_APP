# Visitas: ruta corta a una preview de uso personal

Fecha: 13-Dic-2026 · Alcance definido por el propietario funcional: **un solo usuario operativo** (Carlos); la jefatura
consulta resultados por reportería. No se desarrolla una plataforma multiusuario.

Candidata: Visitas **1.6.3** (correcciones de la primera jornada real sobre 1.6.2 `df8f4ac` y 1.6.1 F0-R1 `16241bf`; rama `claude/maestro-central-visitas`, PR #79).
Se conserva todo; no hay reestructuración.

**Avance (13-Dic-2026):** acciones 1 y 2 hechas en 1.6.2 (preview actualizada y «Recuperar todos»). También se corrigió
que la sesión guardada por 1.5.1 dejara de sincronizar tras actualizar. Siguen la acción 3 (jornada de campo) y la 5.

**Avance (14-Dic-2026):** 1.6.3 corrige lo observado en la primera jornada. La visita a Pansaco quedaba pendiente con
«Registro demasiado grande»; ahora se compacta sola y se envía. También corrige las fechas que pasaban al día siguiente
después de las 18:00, los saldos de las labores por hectárea y Datos, que no se actualizaba sin salir de la pantalla.
Al actualizar el equipo **no hace falta hacer nada**: la visita pendiente se envía en la siguiente sincronización.
Detalle: `docs/VISITAS_V163_CORRECCIONES.md`.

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
| 10 | Sincronización PC ↔ teléfono | Lista para registros y fotos (Worker `casur-visitas-14-qa`, en **producción** desde el 19-Dic-2026). Documentos: no (ver § 3) |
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
Worker (Work, con autorización) y `DOC_SYNC.enabled` en el cliente, con sus pruebas D1–D13.

## 4. Decisiones que te corresponden

1. **Autorizar la acción 1** (preview 1.6.1).
2. **Entorno:** ~~el Worker y Supabase QA marcan los registros como «pruebas»~~. **Resuelto el 19-Dic-2026:** el mismo backend (US$0, sin servicios nuevos) pasó a **producción**, con los datos de prueba retirados. Ver `docs/VISITAS_PUESTA_OPERACION_ZAFRA_2627.md`.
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

## 6. Actualizar un equipo que ya tiene datos (1.5.1 → 1.6.2)

La actualización **no se instala sola**: aparece «Nueva actualización CASUR disponible» con «Más tarde». Antes de
aceptarla, en cada equipo con datos:

1. **Datos → Sincronizar ahora** y esperar «Al día» (registros y fotos quedan en el servidor).
2. **Datos → Exportar todo** y guardar el ZIP fuera del equipo (PC u OneDrive empresarial).
3. **Comprobar un respaldo guardado** eligiendo ese ZIP: debe indicar fichas, copias y fotos verificadas.
4. Recién entonces, aceptar la actualización.
5. En 1.6.2: **Datos → Documentos en cuarentena → Recuperar todos**. Los que no puedan recuperarse siguen ahí, sin
   borrarse, con su motivo (y siguen dentro del ZIP del paso 2).

No hace falta volver a iniciar sesión. No usar «Cerrar sesión» en 1.5.1 antes de actualizar.
