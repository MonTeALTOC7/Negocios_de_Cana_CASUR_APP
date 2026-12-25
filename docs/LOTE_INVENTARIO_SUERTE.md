# De «Suerte» a «Lote»: inventario y plan

**Estado: propuesta.** El módulo Cosecha nace con «Lote» y busca por las dos palabras. Los demás módulos no cambiaron en esta PR.

## 1. Alcance

Conteo automático y aproximado del 25-Dic-2026: textos que la persona puede ver, sin contar pruebas, documentos, claves internas ni versiones que
no se cargan. Cada PR hará su revisión exacta.

| Módulo | Textos visibles (aprox.) | Riesgo | Por qué |
|---|---|---|---|
| Inicio y núcleo (`app.js`, `core/`, `shared/`) | 35 | Bajo | 30 textos más son del historial de versiones: no se reescriben |
| Visitas | 430 | Medio | Informes, Excel y textos que ya salieron en documentos |
| Estimador TCH | 125 | Medio | Lee y escribe Excel con encabezados «Suerte» |
| Maestro | 380 | Alto | La mitad está en el documento original, protegido byte a byte; los informes leen valores por su etiqueta |
| Insumos | 35 | Medio | El Excel exportado usa la columna «Suerte» |
| Centro Maestro y Convertidor | 55 | Medio | Reconoce columnas por su nombre |
| Labores | 35 | Alto | Código compilado, sin fuente en el repositorio |
| Riego | 75 | Alto | Código compilado, sin fuente en el repositorio |
| Inventario, Conciliación | 0 | — | — |

## 2. Lo que no cambia

- Claves internas y guardadas: `suerte`, `codLote`, `Hac-Sue`, identificadores, almacenes, columnas de Supabase y nombres de archivos ya generados.
- Datos históricos y documentos emitidos.
- Importaciones: se aceptan «Suerte», «Ste» y «Lote», como ya hace la importación operativa.
- Búsquedas: escribir «suerte 09» o «lote 09» da el mismo resultado.
- Las columnas «Suerte» de los Excel exportados, hasta confirmar que nadie los usa como entrada de otro sistema.

«Maestro de Suertes» es el nombre de un módulo: cambiarlo a «Maestro de Lotes» es decisión del propietario.

## 3. PR propuestas

| PR | Contenido | Condición |
|---|---|---|
| L1 | Inicio, núcleo y Estimador TCH; función única para el término visible y prueba de búsquedas e importaciones con las dos palabras | Ninguna |
| L2 | Visitas: pantallas, luego informes | Después de L1 |
| L3 | Maestro: pantallas y etiquetas, junto con los informes de la fase 3 | Autorizar el cambio en el documento protegido |
| L4 | Insumos, Centro Maestro y Convertidor | Después de L1 |
| L5 | Riego y Labores | Conseguir el código fuente. No se recomienda editar el compilado |

Separarlas permite revertir un módulo sin tocar los demás.
