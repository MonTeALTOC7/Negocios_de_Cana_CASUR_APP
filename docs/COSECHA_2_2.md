# Cosecha 2.2.0 · Oficial, Reestimado Dic. y Real

**App Maestra 1.19.0 · Maestro V1.12.0 · Cosecha 2.2.0 · datos `2026.12.26-aforo.1103`.** **Publicada el 26-Dic-2026** (PR #107, `main` `a528f58`).
Visitas, Riego, Inventario y los demás módulos no cambian. No cambia Supabase, Worker, R2 ni el esquema de ninguna base local. La sincronización
sigue apagada.

## 1. La regla

| Rótulo | Qué es | De dónde sale |
|---|---|---|
| **Oficial** | Plan oficial de cosecha: la meta vigente de la zafra 2026-2027 | Plan del 25-Dic-2026, incorporado al Maestro |
| **Reestimado Dic.** | Reestimado técnico de productores, **no oficial** | Columnas de diciembre de la hoja Cronologico, 21-Dic-2026 |
| **Real** | Toneladas recibidas | Báscula SIAGRI, cargada en cada equipo |
| Octubre | Antecedente | Aforo del 12-Oct-2026, que ya publicaba Cronológico |

- El reestimado nunca sustituye al oficial. En pantalla se ven los dos a la vez, y el reestimado lleva la marca «No oficial».
- **Todo reporte sale con el Oficial.** El reestimado entra solo si se elige al generarlo, y el nombre del archivo lo dice.
- **Octubre nunca se llama oficial.** Si el Maestro no trae el plan de cosecha, la columna dice «Octubre».
- El avance usa toda la caña recibida, también la de lotes que el reestimado dejó sin producción. Esas entregas se muestran además por separado, por
  motivo (No apta, Sin caña). Queda afuera solo la parte de un bloque mezclado o de una división cuando falta el otro lote.
- Las entregas anteriores al inicio de la zafra se cuentan siempre. «Desde el 21-Dic» las deja afuera sin borrarlas: el estado de cada lote se sigue
  decidiendo con todas, y un lote con entregas afuera no muestra TCH real.
- Fuera de productores, la columna del reestimado conserva el oficial. Un productor sin reestimado no lo hereda. Un lote que el reestimado dejó sin
  producción queda en blanco.
- El TCH real no es definitivo hasta confirmar el área cosechada y finalizar el lote.
- Lo que no se puede medir por separado va junto: cargas mezcladas, y los dos lotes de una división sin distinguir.
- Pendiente se cuenta lote por lote. Lo que uno entregó de más no se descuenta de otro.

## 2. Qué cambia

- **Cosecha:** comparativo de área, TCH, toneladas, avance, pendiente y variación; gráficos acumulado, por semana y por día; desglose por productor,
  zona, frente, semana, corte, condición y lote; ámbito «CASUR sin intercambio»; mapa de avance y TCH contra la referencia elegida, y de variación.
- **Reportes de Cosecha:** informe por páginas, imagen, Excel y programación, con vista previa y elección de referencia.
- **Conciliación lote por lote** en Datos, con filtros y Excel. La procedencia de los datos va detrás del botón ⓘ.
- **Maestro:** la ficha destaca el oficial. Los informes de finca, suerte, múltiple y zona usan TCH, toneladas, fecha y tipo de corte del plan oficial, con
  octubre como antecedente. La casilla «Incluir Reestimado Dic. en el informe» vale solo para lo que se está viendo: al cambiar de lote, finca o zona
  vuelve a quedar sin marcar.
- La programación oficial dice cuánto dejó afuera por lotes marcados «No se cosecha», para que cuadre con el plan.
- Los textos del Maestro que llamaban «oficial» al aforo de octubre dicen ahora de qué mes es.
- **Corregido:** si el rótulo de la estimación se pintaba antes de cargar el formato de fechas, quedaba un renglón vacío y un error de página.

Código: `modules/cosecha/js/compare.js` (cuentas y rótulos), `charts.js`, `exec-report.js`; `reference.ajuste` y `keepsPlan` en `core/harvest/program.js`;
`CASUR_ESTIMATE_PERIOD.include` en `modules/produccion/js/maestro-ux.js`.

## 3. Datos

Se agregó el bloque `harvest` a la generación del Maestro con `tools/plan-z2627/incorporar-cosecha.mjs`, con autorización del propietario. Cada campo que
Cronológico e Histórico ya publicaban quedó idéntico.

| Control | Lotes | Área (ha) | Toneladas |
|---|---:|---:|---:|
| Oficial, CASUR sin intercambio | 886 | 8,451.14 | 553,809.94 |
| Oficial, caña de intercambio | 50 | 551.44 | 49,689.08 |
| **Oficial, total** | **936** | **9,002.58** | **603,499.02** |
| Oficial, productores | 204 | 1,557.49 | 92,466.58 |
| Reestimado Dic., productores | 193 | 1,450.00 | 75,014.63 |

- De los 204 lotes de productores del plan, 192 tienen reestimado y 12 son No apta. El lote 609A es nuevo: sale de la división del 609 y está solo en el
  reestimado. Diciembre evaluó 263 lotes.
- **Se publica** por lote: código, categoría, área, TCH, toneladas, semana, fecha, frente, secuencia, corte, condición y edad; área, TCH y toneladas de
  octubre y diciembre; y la clasificación. Nombre, zona y variedad van solo en los 51 lotes que el catálogo no tiene.
- **No se publica:** los Excel, la báscula (guías, jaulas, contratistas, operadores), la programación logística ni la hoja de Montelimar.
- **Por revisar en el plan oficial:** el lote 277 trae 2.90 ha y 1,809.12 t con 80 TCH; esas toneladas corresponden a unas 22.61 ha. Se conserva como vino.
  La hoja de logística tiene además un segundo tramo en los lotes 277, 531, 2902 y 99207, por 977.78 t, que el plan oficial no incluye.
- Las pantallas de Cronológico siguen mostrando sus estimados de octubre y la fecha de la programación anterior, rotulados como antecedente.

## 4. Pruebas

Las suites usan boletos, planes y estimaciones inventados, y servidores locales. Dos de ellas prueban un Maestro sin plan incorporado (`tools/qa-sin-plan.cjs`),
que sigue siendo posible al importar otra generación. La conciliación con la báscula real se hizo aparte, fuera del repositorio.

| Suite | Comprobaciones | Qué se agrega |
|---|---|---|
| `tests/cosecha-comparativo.test.mjs` (en `unit`, 591; eran 566) | 25 | Las reglas del § 1, reportes con el oficial por defecto, filtro de entregas, división, curva, conciliación y mapa |
| `qa-cosecha` | 69 (eran 63) | Informe por páginas con y sin reestimado, que el archivo sea lo que se ve, conciliación, mapa y filtro de entregas |
| `qa-cosecha-app-390` y `-1280` | 20 y 20 (eran 19) | Informes del Maestro sin y con reestimado |
| `qa-cosecha-generacion` | 10 (eran 8) | Los datos publicados de verdad, en pantalla y en el informe del productor |
| `modules/produccion/tests/validate-static.mjs` | — | Totales de la tabla anterior y lista cerrada de campos publicados |

Las comprobaciones que leían los rótulos anteriores pasaron a los nuevos con las mismas cifras.

## 5. Riesgos y reversión

- Un equipo con archivos propios de plan o diciembre cargados después del 26-Dic-2026 los sigue usando.
- **Reversión:** `node tools/preparar-reversion.mjs a9c8ed4 CARPETA 1.20.0 1.22.2`. No hay datos que migrar. Un teléfono que ya recibió los datos nuevos
  los conserva, y el código anterior los sabe leer.

## 6. Publicación

Commit autorizado `25214ad3`: batería completa aprobada en un clon limpio (63 grupos, 1927 comprobaciones), actualización y reversión 35 de 35, Release Gate
aprobado. En el sitio real: 417 archivos idénticos a `main`, actualización 1.18.0 → 1.19.0 en 35 de 35, y los totales de § 3 en un equipo nuevo a 390 y
1280 px. No se consultaron ni escribieron datos de producción.
