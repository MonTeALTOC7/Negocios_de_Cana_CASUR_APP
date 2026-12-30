# Cosecha 2.12.0 · Vista ejecutiva y proyección de cierre

**App Maestra 1.31.0 · Cosecha 2.12.0.** Pedido del propietario del 30-Dic-2026. Publicada ese día (PR #135, `main` `5036d18`). No cambia ningún estimado, dato, decisión ni la sincronización.

## Qué cambia

- **Una sola barra lateral en computadora:** un módulo con menú lateral propio (`ownNav` en `registry.js`: Maestro de Lotes, Visitas, Riegos, Labores, Administrador SIAGRI y Conciliación) ocupa todo el ancho. El selector de la barra superior
  ofrece entonces Inicio, Centro Maestro y el estado de la conexión, que solo estaban en la barra. Los demás módulos la conservan. En teléfono no cambia nada.
- **Dos vistas de Avance:** Ejecutiva y Operativa, con un selector en la cabecera. La operativa es la de siempre. Cada equipo recuerda su vista (`vista`) y cada vista su ámbito (`ambito2` la operativa, `ambitoEjecutivo` la
  ejecutiva), en la misma base del equipo. Un equipo que actualiza sigue en la operativa.
- **Vista ejecutiva** (`views-ejecutiva.js`): resultados de lo finalizado, comparativo jerárquico, avance general, seguimiento y proyección. El comparativo es la navegación: elegir un renglón cambia los indicadores, el avance,
  la proyección y los reportes. Productores es la zona 5 y va en un solo renglón. El intercambio va aparte.
- **Reportes:** «Incluir proyección de cierre», sin marcar. Marcada, va en su propia sección del PDF y la imagen, y en su hoja del Excel.
- **PDF:** con detalle de báscula, el mapa pasa a ser el último anexo. La imagen para WhatsApp conserva el informe con su mapa.
- «Promedio (Ton/Boleto)» se lee «Promedio (Ton/Jaula)» en los informes, los detalles y el Excel. El cálculo no cambia.

## Proyección de cierre (`projection.js`)

Todo sale del mismo conjunto: los finalizados con resultado y los abiertos con estimado.

| Escenario | Cuenta |
|---|---|
| 1. Manteniendo el TCH actual | reales finalizadas + área restante × TCH ponderado de lo finalizado |
| 2. Manteniendo el cumplimiento | reales finalizadas + estimado restante × (reales ÷ estimadas de lo finalizado) |
| 3. Sin pérdidas adicionales | reales finalizadas + estimado restante |

- El área y el estimado restantes son los de los lotes abiertos. Un lote cerrado con menos área no deja superficie por cosechar.
- Lo ya ingresado de un lote o bloque abierto está dentro de su proyección. Si supera lo proyectado, se toma lo ingresado, lote por lote, y se dice en cuántos.
- Sin finalizados, los escenarios 1 y 2 dicen «Datos insuficientes». Lo que no tiene estimado o resultado comparable queda afuera y se informa. Con un filtro de entregas no hay proyección.
- No se guarda nada: se calcula al dibujar la pantalla o el reporte.

Comprobación con las cifras de gerencia (báscula al 29-Dic-2026 15:57, Todo CASUR): 547,836.72, 541,680.52 y 560,571.63 Ton. Está en `tests/cosecha-proyeccion.test.mjs`.

## Pruebas

`tests/cosecha-proyeccion.test.mjs` y `tools/qa-cosecha-ejecutiva.cjs`, las dos en la batería. Las suites anteriores no cambiaron, salvo el rótulo «Ton/Jaula».

## Límites

- La diferencia entre el aforo de la aplicación y el Excel de gerencia (San Lucas, lote 03) sigue pendiente de validación. No se tocó.
- Sin verificar en un teléfono real, en Compartir ni en papel.

**Reversión:** `node tools/preparar-reversion.mjs d16f8f6 CARPETA 1.32.0 1.22.2`.
