# Cosecha 2.10.0 y Maestro V1.14.0 · Estimado oficial de octubre, tres ámbitos y teléfono

**App Maestra 1.29.0 · Cosecha 2.10.0 · Maestro V1.14.0.** Pedido del propietario del 28-Dic-2026. Publicada el 29-Dic-2026 (PR #127, `main` `043e9c3`).
No cambia ningún dato oficial, boleto, guía, cierre, bloque ni área confirmada. Tampoco Supabase, el Worker, R2 ni el esquema de las bases locales.

## 1. Qué había antes

| Tema | Situación en la App 1.28.0 |
|---|---|
| Estimado «oficial» | Maestro y Cosecha llamaban «oficial» al **plan de cosecha**. Sus toneladas salen casi por completo del estimado optimista: 868 de 884 lotes comunes tienen el mismo TCH |
| Aforo de octubre | Quedaba como «antecedente». No se podía usar para medir el avance ni en los informes |
| Optimista | No se podía elegir |
| Lotes sin plan | 62 lotes de la Zona Norte con aforo (621.40 ha · 40,989.05 Ton) no existían en Cosecha |
| Ámbitos | «CASUR» incluía a los productores. La caña de intercambio se sumaba en el total |
| Teléfono | Cada finca finalizada ocupaba 206 px a 390 y 335 px a 320, con estimado, real y diferencia en renglones distintos. En Lotes, 39 de los primeros 60 renglones no dejaban leer la finca |

## 2. Referencias

| Referencia | Condición | Fuente | Lotes | Área (ha) | Toneladas | TCH |
|---|---|---|---|---|---|---|
| Estimado oficial | Oficial, predeterminado | Aforo del 12-Oct-2026 | 946 | 9,101.68 | 561,658.27 | 61.71 |
| Estimado optimista | No oficial, se elige | Aforo del 12-Oct-2026 | 946 | 9,101.68 | 597,888.40 | 65.69 |
| Reestimado Dic. | No oficial, solo productores | Evaluación de diciembre | 193 | 1,450.00 | 75,014.63 | 51.73 |
| Plan de cosecha | Programa semanas, frentes y cortes. **No es un estimado** | Plan del 25-Dic-2026 | 936 | 9,002.58 | 603,499.02 | 67.04 |

Reglas, en `core/harvest/program.js` (`reference`, `REFERENCES`, `OFFICIAL`):

- Al abrir la app la referencia es siempre octubre. Lo que se elige vale en Maestro y en Cosecha mientras la pestaña siga abierta.
- Ninguna fuente completa a otra. Un lote sin dato queda sin dato, y su caña se informa aparte: no entra en el porcentaje.
- El reestimado se ofrece solo cuando todo lo que se ve es de productores. Con CASUR o Todo CASUR aparece deshabilitado y dice por qué.
- Cambiar de referencia no cambia toneladas reales, estados, áreas, bloques ni cierres.
- El contraste al confirmar un cierre es siempre contra octubre.
- La programación sale del plan. Para productores se puede pedir con el reestimado, como antes; el informe lo dice.
- No hay una referencia combinada.

**Caso de control:** código 88001, lote 01 de la hacienda 880, 4.57 ha. Octubre 35.00 TCH y 159.95 Ton · optimista 37.00 y 169.09 · diciembre 20.00 y 91.40 · plan 37.00 y 169.09.
Por defecto, las dos aplicaciones y sus informes muestran 35.00 y 159.95.

## 3. Ámbitos

| Ámbito | Zonas | Lotes | Área (ha) | Octubre | Optimista | Reestimado Dic. |
|---|---|---|---|---|---|---|
| Productores | 5 | 204 | 1,559.04 | 89,104.70 | 92,562.37 | 75,014.63 |
| CASUR | 1, 2 y 3 | 742 | 7,542.64 | 472,553.57 | 505,326.03 | — |
| Todo CASUR | 1, 2, 3 y 5 | 946 | 9,101.68 | 561,658.27 | 597,888.40 | — |

El mismo criterio vale en indicadores, tableros, programación, mapas, gráficos, informes y Excel. La elección se guarda en el equipo con una clave nueva (`ambito2`): el «CASUR» anterior,
que incluía a los productores, pasa a «Todo CASUR». La clave vieja no se toca.

### Conciliación del estimado oficial con el plan

| Paso | Lotes | Toneladas |
|---|---|---|
| Estimado oficial de octubre | 946 | 561,658.27 |
| − Lotes con estimado que el plan no incluye (Zona Norte) | 62 | −40,989.05 |
| + Diferencia de TCH y área en los lotes comunes | 884 | +32,955.92 |
| + Lotes de Investigación, solo en el plan | 2 | +184.80 |
| + Caña de intercambio, solo en el plan | 50 | +49,689.08 |
| **Plan de cosecha** | **936** | **603,499.02** |

### Dos decisiones del propietario

La publicación se autorizó con las dos como están abajo.

1. **Caña de intercambio.** 50 lotes, 551.44 ha y 49,689.08 Ton del plan. No pertenece a las zonas 1, 2, 3 ni 5, no tiene estimado de octubre y todavía no trae boletos; su primera fecha programada es
   el 28-Ene-2027. En esta versión va **aparte**: se ve en «Todo CASUR», en su propio renglón y en el Programa, y no suma en ningún ámbito. Alternativas: agregar un renglón «Total molido» que la sume, o sumarla
   en Todo CASUR como antes. No se eliminó ningún lote.
2. **Los 62 lotes sin programar.** Siguen dentro del estimado oficial porque son de la Zona Norte y tienen aforo. La app dice cuántos son y que no están en el plan.

## 4. Cosecha

- **Avance:** toneladas y hectáreas con lo real y lo estimado a la vista, su barra y su porcentaje; resultado de lo finalizado con TCH real como cifra principal; seguimiento con lotes en cosecha, pendientes y saldo por separado, y lo que falta revisar.
- **Teléfono:** una tarjeta por finca con TCH y toneladas en columnas (estimado, real y diferencia), variación junto al nombre y área y período debajo. Sin desborde de 320 a 1920 px. La barra de lotes elegidos queda cerca del pulgar.
- **Informes:** en teléfono, el documento ocupa la pantalla y las opciones se abren aparte. Todos dicen la referencia usada; las que no son oficiales lo dicen.
- **Conciliación:** las cuatro fuentes por zona y ámbito, y el paso del estimado oficial al plan.
- **Textos:** se quitaron nombres de archivos, términos internos y mensajes técnicos de error. La procedencia está en «Sobre estas cifras» y «De dónde salen los datos».

## 5. Maestro

- Selector de estimado en Resumen, Cronológico, Zonas e informes, con el mismo criterio que Cosecha.
- Resumen y Zonas muestran Productores, CASUR y Todo CASUR, con el intercambio y los lotes sin programar aparte.
- La ficha del lote separa el estimado de lo programado.
- El motor original (`index.html`, `historical-engine.js`, `casur-enhancements.js`, `official-data-updates.js`) no cambió su cálculo.

## 6. Defecto corregido

En un bloque de cargas mezcladas, si a uno de sus lotes le faltaba el estimado, Avance dividía toda la caña del bloque entre el estimado del otro lote y podía mostrar más de 100 %.
Las tablas ya decían «sin porcentaje». Ahora todas coinciden: esa caña y ese estimado quedan fuera del porcentaje y se informan aparte. No hay ningún caso en los datos publicados.

Otros, encontrados en la revisión de esta versión:

- «Compartir programación» de Todo CASUR no se podía preparar con el mapa puesto. Fallaba igual en la 1.28.0.
- La ficha de un lote de cargas mezcladas decía «0.0 %» con caña ya recibida. Ahora dice «—»: su resultado es el del bloque.
- En el Maestro, el TCH de la zafra pasada de una finca contaba como cero los lotes sin dato y daba tres valores según la pantalla. Ahora es toneladas ÷ área de los lotes activos con dato, igual en la ficha, Estimados,
  la selección múltiple y sus informes. El informe Histórico sigue midiendo todo lo cosechado en la zafra.
- Los lotes sin estimado oficial mostraban «0.00»; ahora, «—».
- En Zonas, las barras del TCH estimado no eran proporcionales a su cifra.

## 7. Límites

- Diferencias que ya existían en el motor original y no se tocaron: el TCH 25/26 general es 64.08 en Resumen y 63.94 en Zonas, porque
  cuentan lotes distintos, y el de Resumen incluye como cero tres lotes sin dato (8.26 ha); el buscador muestra «0.00 TCH» en esos tres lotes (606, 607 y 3802); la edad del mapa sale de otra columna que la de la ficha.
- Fuera de la batería y sin ejecutar: `qa-maestro-*`, `qa-plan-z2627`, `qa-informes*` y `qa-crono-aforo`, que ya estaban desactualizadas. No cuentan como aprobadas.
- 12 lotes de productores que diciembre clasificó como no aptos (3,505.20 Ton) siguen en el estimado oficial hasta que se decida su cosecha.
- Sin verificar en un teléfono real, en el menú Compartir, en Microsoft Excel ni en papel.

## 8. Pruebas

Todas usan datos inventados o los datos publicados contra una cuenta hecha sin el motor, y servidores locales.

| Suite | Antes | Ahora | Qué agrega |
|---|---|---|---|
| Unitarias (`tests/`) | 632 | 663 | Las cuatro fuentes en los tres ámbitos y las cuatro zonas; ninguna completa a otra; grupo sin un estimado; plan con y sin lotes |
| Maestro (`modules/produccion/tests`) | 212 | 231 | Estimado oficial, ámbitos, intercambio aparte, lote 88001 |
| `qa-cosecha` | 93 | 108 | Selector, ámbitos, migración de la elección anterior, siete anchos, tarjeta de teléfono, vista previa, informes por referencia, cifras de fin de zafra |
| `qa-cosecha-app` (390 y 1280) | 20 + 20 | 21 + 21 | Referencia compartida entre Maestro y Cosecha; 88001 en fichas e informes; totales de control |
| `qa-cosecha-generacion` | 11 | 17 | Datos publicados del Maestro con cada referencia |
| `qa-cosecha-maestro` | 37 | 37 | La sincronización entre computadora, teléfono y tableta, con la regla nueva |

Las comprobaciones que fijaban el plan como oficial se reescribieron con las cifras de octubre, sin quitar exigencias. El resultado de la batería completa está en la PR.

## 9. Reversión

```bash
node tools/preparar-reversion.mjs 19d717d CARPETA 1.30.0 1.22.2
```

Publica el código anterior con un número mayor. No toca las bases locales ni el servidor. La clave `ambito2` queda guardada y la versión anterior la ignora; los registros no cambian de formato.
Comprobada en local: 34 de 35. La que no pasa, «produccion abre igual», compara el largo del texto del Resumen contra el de la 1.29.0, que es más extenso. El Resumen revertido es idéntico, letra por letra, al de la 1.28.0.
