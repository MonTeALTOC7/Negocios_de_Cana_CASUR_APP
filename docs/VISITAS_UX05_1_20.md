# Visitas 1.20.0 · App Maestra 1.13.0 (UX05 F5): informes en PDF y Excel

**Estado: publicada el 24-Dic-2026 (PR #95, `main` `562e56c`).** No cambia IndexedDB (sigue en v5), ni Supabase, ni el Worker, ni R2, ni el formato de los
registros. La subida selectiva de F4 sigue apagada.

## 1. Qué cambia

- **PDF real, generado en el teléfono.** Cada informe tiene un botón «PDF»: texto seleccionable, mapa vectorial, tablas con el
  encabezado repetido, tamaño carta, color o grises. Funciona sin conexión. «Imprimir» sigue disponible.
- **Excel de cada informe.** Antes solo existía la exportación completa. Sale de la misma selección que se ve en pantalla.
- **Los mismos totales.** Pantalla, PDF y Excel parten de una sola selección (`report-data.js`). El PDF se arma recorriendo el
  informe que está en pantalla, así que no puede calcular otra cosa.
- **Períodos:** Hoy, Semana, Mes, Zafra actual, Histórico y Rango. Las fechas de la zafra las define la persona una vez en cada
  equipo; la aplicación no las supone.
- **Filtro por responsable** (quien registró o quien tiene a cargo) y versión **consolidada** de los informes gerenciales.
- **Interno o para compartir.** La versión para compartir omite cronología, integridad histórica, coordenadas y huellas.
- **Avisos.** El informe dice si hay registros sin enviar, si el equipo lleva más de un día sin sincronizar y cuántas
  fotografías no tienen imagen en ese equipo. Antes esas fotografías se omitían sin decirlo.
- El informe de visita incluye el diagnóstico de cada hallazgo.
- Los hallazgos por visita se cuentan bien aunque haya un filtro puesto.

## 2. Hojas del Excel

Resumen, Productores, Suertes, Visitas formales, Observaciones, Hallazgos, Seguimiento, Conceptos solicitados, Reservas,
Entregas, Pendientes y Fotos. Fechas y cantidades son valores reales, con encabezado fijo y filtros. Las columnas que ya existían
conservan su nombre y su orden; las nuevas van al final. En los informes de un solo registro se omiten las hojas vacías.

Las doce hojas fueron aceptadas el 24-Dic-2026. En «Seguimiento», la primera columna («Tipo») distingue y filtra recomendaciones,
compromisos, atenciones y solicitudes.

## 3. Fotografías

El informe abre con miniaturas y las reemplaza, de a una, por copias de 1.100 px con sus dibujos. El original no se modifica: se
comprobó que su huella es idéntica antes y después.

## 4. Pruebas

- `tests/visitas-f5.test.mjs`: períodos, selección, hojas, fechas, filtro por responsable.
- `tools/qa-visitas-f5.cjs`: compara indicadores, celdas e identificadores entre pantalla, PDF y Excel, sin filtros y con seis
  filtros; siete tipos de documento, 81 fotografías, sin conexión, 320 px, grises, compartir y descargar. Datos sintéticos.
- `tools/qa-modulos-actualizacion.cjs`: actualización desde la versión publicada con los nueve módulos.

## 5. Riesgos que no se pueden verificar automáticamente

| Riesgo | Tratamiento |
|---|---|
| Memoria en un teléfono de gama baja con cientos de fotografías | Se procesan de a una; probado con 81 en Chromium de escritorio |
| La hoja de compartir de Android puede rechazar un archivo muy grande | Queda «Descargar» |
| Aspecto en Microsoft Excel | Se comprobó con openpyxl y LibreOffice, no con Excel |

## 6. Reversión

Revertir el commit de fusión en `main` y publicar con un número de versión mayor. No hay migración ni formato nuevo: los
registros se leen igual con 1.19.0. Queda guardada en el equipo la preferencia `reportSeason`, que 1.19.0 no usa.
