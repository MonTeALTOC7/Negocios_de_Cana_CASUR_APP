# Cosecha 2.1.0 · el plan sale del Maestro de Suertes

**App Maestra 1.18.0 · Maestro V1.11.0 · Cosecha 2.1.0.** **Publicada el 26-Dic-2026** (PR #105, `main` `a9c8ed4`). Visitas, Riego, Inventario y los demás módulos no cambian.
No cambia Supabase, Worker, R2 ni el esquema de ninguna base local. La sincronización sigue apagada.

## 1. Qué estaba mal

El Maestro ya publicaba el plan por lote en Cronológico. Cosecha lo leía, pero solo como antecedente: el programa y el avance se armaban
únicamente con archivos cargados en el equipo. Por eso pedía los Excel.

## 2. Qué cambia

- **Cosecha abre con datos.** Toma de la generación vigente del Maestro (la misma que muestra Cronológico) el área de molienda, el TCH, las
  toneladas, la fecha para cosecha y el tipo de corte. No hace una copia: `core/harvest/maestro-source.js` lo arma en memoria y no se guarda,
  respalda ni envía. Si el Módulo técnico importa otra generación, Cosecha la toma, aunque ya estuviera abierta. Una generación sin ningún estimado
  no se presenta como plan.
- **Lo único que se carga es la báscula SIAGRI.** Las pantallas ya no piden el plan ni diciembre. El lector los sigue reconociendo.
- **Se dice de qué fecha es la referencia** en Avance, Programa, imagen, PDF y Excel.
- **Diciembre en los informes del Maestro** (§ 4).

| Dato | ¿Está en Cronológico hoy? |
|---|---|
| Área de molienda, TCH y toneladas por lote | Sí: aforo oficial del 12-Oct-2026 |
| Fecha para cosecha y tipo de corte | Sí: plan consolidado el 22-Nov-2026 |
| Polígonos, variedad, riego, zona e histórico | Sí |
| Plan oficial del 25-Dic-2026: TCH y toneladas revisados, lotes que entran o salen | **No** |
| Número de semana, frente, secuencia, condición y tramos | **No** |
| Estimación técnica de diciembre y su clasificación | **No** |

Con lo publicado, Cosecha cuadra con Cronológico: 946 lotes, 9,101.68 ha y 561,658.27 t; productores, 204 lotes, 1,559.04 ha y 89,104.70 t.

**Semanas.** Cronológico trae fechas, no números de semana. Se agrupa de lunes a domingo y se rotula por el lunes («Semana del 21-Dic»). No se
numeran, para no confundirlas con la programación oficial. Ese plan es anterior al cambio de inicio de zafra: trae fechas desde el 11-Dic-2026.

**Qué manda, de menor a mayor:** Cronológico; el plan incorporado a la generación (§ 3) o un archivo cargado en el equipo, el más nuevo de los dos.
Si el equipo tiene cargado solo el Excel operativo, su semana, su frente y su corte prevalecen; Cronológico completa lo que falte.

## 3. Incorporar el plan del 25-Dic y diciembre

Con el mecanismo que ya usa el Maestro: una generación nueva de `modules/produccion/data/`, con sus huellas, que el service worker reparte.

`tools/plan-z2627/incorporar-cosecha.mjs` lee los dos Excel con el mismo lector de Cosecha, compara lote por lote con lo publicado, exige que los
totales coincidan con un archivo de control y agrega el bloque `harvest`. Cronológico e Histórico quedan idénticos. Sin `--write` no toca nada.
Incorpora **solo** el plan y diciembre. Logística y Montelimar, si vienen en los archivos, se informan y quedan afuera, salvo que el control las pida.

- **Hacen falta** el plan oficial de cosecha y el Excel operativo con la hoja «Cronologico» de diciembre. No están en el repositorio ni se usaron.
- **Los datos del Maestro son públicos.** Se publicaría, por lote: código, área, TCH, toneladas, semana, fecha, frente, secuencia, corte, condición y
  edad del plan; y área, TCH, toneladas (octubre, noviembre y diciembre) y clasificación de la estimación. Exige autorización expresa.
- Los controles fijados en 1102 (`validate-static`, `check-context-hotfix`, `geo-integration`, `historical-engine`) y los totales de pantalla de
  `qa-cosecha-app` y `qa-cosecha-maestro` se actualizan en esa entrega.

## 4. Diciembre en los informes del Maestro

Aparece si el ámbito tiene lotes evaluados en diciembre, venga del Maestro o de Cosecha en ese equipo. Si no, el informe sale igual que antes.

| Informe | Qué agrega |
|---|---|
| Cronológico de finca y múltiple | Tabla «Referencias de la zafra» y columna «TCH diciembre» |
| Cronológico de suerte | Fichas «Estimación de diciembre» y «Plan oficial de cosecha» |
| Zona cronológico | «Referencias de la zafra» y «Estimación de diciembre por finca»; la diferencia usa las mismas suertes en las dos estimaciones |
| Históricos | Sin cambios |

- Octubre, plan oficial y diciembre van en renglones separados, cada uno con sus lotes, su área y sus toneladas. Los indicadores publicados no cambian.
- Octubre es siempre el estimado publicado: coincide con los indicadores del informe. Las columnas de octubre del Excel no lo reemplazan.
- Un lote evaluado sin producción dice su clasificación, sin toneladas. Un lote nuevo se suma y se nombra; si no tiene octubre, no entra en la
  comparación. El informe avisa los no aptos con producción y los lotes que cosecha Montelimar.
- El encabezado dice «Estimación Z26/27: octubre · 12-Oct-2026 · diciembre aparte». Ya no se pregunta antes de generar.

## 5. Pruebas

Datos inventados y servidores locales.

| Suite | Comprobaciones | Qué cubre |
|---|---|---|
| `tests/cosecha-maestro-fuente.test.mjs` (en `unit`, 566) | 13 | Igualdad con Cronológico lote por lote, semanas, prioridades, archivos ya cargados, tramos revisados, generaciones incompletas |
| `qa-cosecha-generacion` (nueva) | 8 | Herramienta de incorporación, con siete usos indebidos que rechaza, y equipo nuevo con plan y diciembre precargados, ficha e informes |
| `qa-cosecha-app-390` y `-1280` | 19 y 19 (eran 17) | Informes con diciembre: totales y cada línea del informe anterior, que se conserva |
| `qa-cosecha`, `qa-cosecha-maestro` | 63 (eran 60) y 24 | Se suman el ancho con diecinueve semanas, el cambio de generación con Cosecha abierta y un plan sin inicio de zafra |

La comprobación «al generar un informe con diciembre cargado pregunta antes» se reemplazó: ese aviso ya no existe porque el informe lo incluye.

## 6. Riesgos y reversión

- **Las cifras oficiales de hoy no son las del plan del 25-Dic.** El cumplimiento se mide contra el aforo de octubre hasta incorporarlo.
- Un equipo que ya tenía sus archivos cargados los sigue usando.
- **Reversión:** `node tools/preparar-reversion.mjs ab17a73 CARPETA 1.19.0 1.22.2`. No hay datos que migrar.

## 7. Publicación

Commit autorizado `c1e3e4e6`: batería completa aprobada en un clon limpio (63 grupos, 1892 comprobaciones), actualización y reversión 35 de 35, Release
Gate aprobado. En el sitio real: 414 archivos idénticos a `main`, actualización 1.17.0 → 1.18.0 en 35 de 35, y Cosecha con el plan del Maestro en un
equipo nuevo a 390 y 1280 px. No se consultaron ni escribieron datos de producción.
