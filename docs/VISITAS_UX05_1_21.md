# Visitas 1.21.0 · App Maestra 1.14.0 (UX05 F7): panel de almacenamiento

**Estado: publicada el 24-Dic-2026 (PR #96, `main` `422b000`).** Es una pantalla de consulta. No borra nada, no cambia registros, IndexedDB, Supabase, Worker ni R2,
y no usa servicios de pago. F4 sigue apagada.

## 1. Qué muestra

En **Datos y respaldos → Ver consumo y archivos pesados** (`#/almacenamiento`):

- **En la nube:** consumo que contabiliza el servidor, límite, fotos que caben, fecha estimada de llenado y operaciones del mes.
- **En este teléfono:** bytes de originales, copias, miniaturas y documentos, y espacio que permite el navegador.
- **Originales respaldados:** cada original en un solo grupo: en la nube, en un ZIP comprobado, solo en este teléfono o en otro.
- **Archivos más pesados**, con enlace al registro, y consumo por finca.
- **Papelera:** cuánto ocupa en el teléfono y en la nube.
- **Alertas:** nube a los 6, 7 y 8 GB; operaciones del mes; teléfono al 80 % y al 90 %; originales en riesgo.
- **Formas de liberar espacio:** cuánto liberaría cada una. No hay botones para borrar.

Dos fichas con la misma imagen cuentan una vez en la nube. Un ZIP sin comprobar y una copia en la nube no cuentan como respaldo del
original. La fecha estimada solo aparece con al menos 5 fotos y 5 días de uso.

**Límite de la medición:** el total de la nube es el que lleva la base de datos. No es una lectura directa de Cloudflare.

## 2. Consumo real (24-Dic-2026, solo lectura)

| Medida | Valor |
|---|---|
| Fotografías en la nube | 35 originales · 419 MB (5,2 % de 8 GB) |
| Tamaño promedio | 12 MB; la mayor, 16,1 MB |
| En la papelera | 1 original · 6,7 MB |
| Archivos registrados sin ficha | 0 |
| Operaciones de diciembre | 247 de 300.000 subidas · 921 de 3.000.000 lecturas |
| Base de datos de Visitas | 1,2 MB |

Quedan unos 7,6 GB: alrededor de 630 fotos de este tamaño. Al ritmo de la primera semana (unos 70 MB por día) alcanza para tres o
cuatro meses. Son pocos días, así que es una referencia y no una previsión firme.

## 3. Alternativas para liberar espacio

| Alternativa | Libera hoy en la nube | Riesgo | Qué requiere |
|---|---|---|---|
| A. Activar F4 para las fotos nuevas | Nada; baja de 12 MB a 2 MB o menos por foto | Bajo | Todos los equipos compatibles |
| B. Quitar del teléfono originales ya respaldados | Nada; libera el teléfono | Medio: hace falta conexión para volver a verlos | Solo la aplicación |
| C. Quitar de la nube la papelera | 6,7 MB | Medio: ya no se recuperan desde la nube | Worker y migración |
| D. Cambiar originales de la nube por copias de 2 MB | Unos 350 MB | Alto: el original queda solo en el respaldo ZIP | Worker y migración |

**Recomendación: A, y no hacer C ni D por ahora.** Con 5 % de uso no hay urgencia, y A resuelve la causa.

### Condiciones si algún día se autorizan B, C o D

1. El original debe existir íntegro en otro lugar, comprobado por su huella SHA-256 en ese momento. Un ZIP descargado sin comprobar
   no alcanza.
2. En B se vuelve a consultar que el archivo siga en la nube antes de quitarlo, y se deja una marca para que la sincronización no lo
   descargue de nuevo por su cuenta.
3. En C y D el archivo solo se quita si ninguna ficha vigente de ningún usuario usa esa huella.
4. Siempre por elección expresa, foto por foto o por lote, nunca de forma automática. Queda en la auditoría.
5. C y D necesitan un punto de acceso nuevo en el Worker y la migración M2 (conteo de referencias, retiro y cuota). La base la
   comparten Riego e Inventario: M2 solo tocaría el esquema `visitas`. **Nada de esto está hecho y requiere autorización específica.**

## 4. Pruebas

- `tests/visitas-f7.test.mjs`: cuentas, duplicados, riesgo, alertas, proyección, y que la pantalla no contenga operaciones de borrado.
- `tools/qa-visitas-f7.cjs`: contra Worker, PostgreSQL y R2 locales. Compara la pantalla con la base y con los archivos reales, y
  comprueba que abrirla no cambia registros ni archivos.
- `tests/visitas-f5.test.mjs`: recomendaciones, compromisos y atenciones se distinguen y se filtran en el Excel.

## 5. Reversión

Revertir el commit de fusión y publicar con un número de versión mayor. No deja datos nuevos en el equipo ni en el servidor.
