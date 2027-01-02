# CHANGELOG — Negocios de Caña CASUR

Formato: [versión] — fecha · resumen.

## App Maestra 1.34.0 · Cosecha 2.15.0 (02-Ene-2027, PR #141)

- **Liquidación Montelimar**, en Datos: el resultado de los lotes propios que cosecha Montelimar entra en avance, resultados, evolución, proyección e informes, con el área liquidada y sin boletos ficticios.
- Revisión antes de guardar: nuevos, actualizados, sin cambios y lo que no se incorpora. Repetir un archivo no suma; una corrección conserva la anterior.
- Los lotes programados con Montelimar conservan su fecha, muestran la de corte y dejan de figurar fuera del plan. El estimado oficial, el Maestro, Productores y la caña de intercambio entrante no cambian.
- Sin cambios en Supabase ni IndexedDB. Detalle, límites y reversión: `docs/COSECHA_2_15.md`.

## App Maestra 1.33.0 · Cosecha 2.14.0 (01-Ene-2027, PR #139)

- **Estimado comparable:** un cierre con menos superficie que el lote se compara con lo estimado para esas hectáreas, en pantallas, informes, Excel y proyección. La meta de la zafra no cambia.
- **Tramos de cosecha** dentro de un lote, con motivo, condición, boletos y sector opcional; estado «Cosecha parcial» y rendimiento provisional. Los cierres ya registrados con menos superficie se listan para revisarlos; nada se convierte solo.
- **Evolución** del resultado con cada movimiento, consulta por fecha y hora, y simulador. Se reconstruye del registro existente: no guarda nada nuevo.
- **Báscula:** se distinguen boletos, ingresos de jaula y carretas de bueyes. Ton/jaula es el peso en jaulas entre sus ingresos.
- **Reportes:** una fila por ingreso, mapa donde se elija, ilustraciones opcionales, hojas sin espacios vacíos y preferencias recordadas.
- Sin cambios en estimados, Supabase, IndexedDB ni otros módulos. Detalle, límites y reversión: `docs/COSECHA_2_14.md`.

## App Maestra 1.32.0 · Cosecha 2.13.0 (30-Dic-2026, PR #137)

- **Vista ejecutiva de Cosecha:** sin menú operativo, estimado en una lista corta, aclaraciones en iconos de información y nuevos cuadros de avance, seguimiento y proyección. La primera fila del comparativo se lee «General».
- **Informes generales compactos:** «Incluir detalle por lote y bloque» sale sin marcar. El Excel conserva siempre su detalle.
- La proyección de cierre se consulta solo en pantalla: ya no sale en los reportes.
- Sin cambios en estimados, cálculos, vista Operativa, sincronización ni otros módulos. Detalle y reversión: `docs/COSECHA_2_13.md`.

## App Maestra 1.31.0 · Cosecha 2.12.0 (30-Dic-2026, PR #135)

- **App Maestra 1.31.0 (MINOR):** en computadora, un módulo con menú lateral propio ocupa todo el ancho y el marco no agrega su barra. El selector de módulos ofrece también Inicio y Centro Maestro.
- **Cosecha 2.12.0 (MINOR):**
  - Avance tiene dos vistas, Ejecutiva y Operativa. La operativa no cambia. La ejecutiva lleva los resultados finalizados, un comparativo jerárquico que sirve de navegación, el avance y el seguimiento.
  - Proyección de cierre de zafra en tres escenarios: panel cerrado por defecto y, si se pide, sección aparte en los reportes.
  - En el PDF el mapa es el último anexo, después del detalle de báscula. «Promedio (Ton/Jaula)» reemplaza a «Promedio (Ton/Boleto)».
- Sin cambios en estimados, datos, sincronización ni servidor. Detalle y reversión: `docs/COSECHA_2_12.md`.

## App Maestra 1.30.1 · Cosecha 2.11.1 (29-Dic-2026, PR #133)

- **Cosecha 2.11.1 (PATCH), solo la exportación a Excel:**
  - «Detalle por lote», «En cosecha» y «Pendientes» traen siempre una fila por lote, con CodLote, Lote y Bloque por separado y las toneladas que SIAGRI registró en cada uno. Nada se reparte entre lotes.
  - «Condición» dice si hubo cargas mezcladas: ahí el rendimiento válido es el del bloque.
  - «Detalle por bloque» reemplaza a «Bloques»: el consolidado de los mismos lotes, con su estado y un total por estado. No depende de la opción «Detalle de bloques» del informe.
- Sin cambios en cálculos, PDF, imágenes, pantallas ni otros módulos. Reversión: `node tools/preparar-reversion.mjs e9f0d2e CARPETA 1.31.0 1.22.2`.

## App Maestra 1.30.0 · Cosecha 2.11.0 (29-Dic-2026, PR #131)

- **Cosecha 2.11.0 (MINOR):** ver `docs/COSECHA_2_11.md`.
  - PDF con texto y vectores reales: se busca, se selecciona y se copia. Pesa cerca de un tercio con mapa satelital.
  - Informe para el productor con ilustraciones y cifras más grandes. Detalle de báscula con «Boleto/Jaula». Encabezado «Est. Oct-26».
- Sin cambios en cálculos, datos, paginación, imagen para compartir, sincronización ni otros módulos. Sin dependencias nuevas.

## App Maestra 1.29.1 · Cosecha 2.10.1 (29-Dic-2026, PR #129)

- **Cosecha 2.10.1 (PATCH):** el resumen superior de los reportes comparativos agrega «Diferencia TCH», con el mismo resultado del consolidado de lotes finalizados. Sus ocho indicadores van en una fila, cada uno del ancho que
  pide su contenido; el ancho del reporte no cambia. Sin cambios en cálculos, tablas, mapas, paginación, informes de tres indicadores ni otros módulos.

## App Maestra 1.29.0 · Cosecha 2.10.0 · Maestro V1.14.0 (29-Dic-2026, PR #127)

- **Estimado oficial = aforo de octubre** en Maestro y Cosecha. Optimista y Reestimado Dic. se eligen y se rotulan «no oficial»; ninguna fuente completa a otra. Ver `docs/COSECHA_2_10.md`.
- **Tres ámbitos:** Productores (zona 5), CASUR (zonas 1, 2 y 3) y Todo CASUR. La caña de intercambio va aparte, sin sumar.
- El plan de cosecha se conserva completo para semanas, frentes y programación, y deja de llamarse estimado oficial.
- **Cosecha 2.10.0 (MINOR):** tarjetas por finca y reportes a pantalla completa en teléfono; Avance con lo real y lo estimado a la vista; conciliación de las cuatro fuentes; textos sin jerga técnica.
  Corrige un porcentaje mayor de 100 % en bloques mezclados con un lote sin estimado.
- **Maestro V1.14.0 (MINOR):** el mismo selector y los mismos ámbitos en Resumen, Cronológico, Zonas e informes; la ficha separa el estimado de lo programado.
- Sin cambios en datos oficiales, boletos, cierres, bloques, áreas, bases locales, sincronización, Visitas, Riego, Inventario, Supabase, Worker ni R2.

## App Maestra 1.28.0 · Cosecha 2.9.1 (28-Dic-2026, PR #123)

- **Distribución automática de Cosecha, activada:** lo que carga o decide la computadora principal llega solo a los demás equipos, sin cuenta. Ver `docs/COSECHA_2_9.md` e `infra/cosecha/README.md`.
  Funciona solo en la dirección publicada; una copia local o de prueba no llama al servicio.
- Supabase provisionado por Codex con autorización del propietario: ocho controles positivos, lectura pública HTTP 200 y 32 tablas existentes idénticas. Sitio real: 427 archivos idénticos y actualización 35/35. El propietario hizo la primera publicación de los datos reales el 28-Dic-2026.
- **Cosecha 2.9.1 (PATCH):** Avance dice si todavía no hay datos publicados y si el equipo tiene datos que nadie más ve; «Dejar de administrar» cierra solo la sesión de ese equipo.
- Maestro V1.13.2, Visitas 1.22.1 y los demás módulos no cambian.

## App Maestra 1.27.0 · Cosecha 2.9.0 · Maestro V1.13.2 (28-Dic-2026, PR #121)

- **Cosecha 2.9.0 (MINOR):** ver `docs/COSECHA_2_9.md`.
  - Avance abre con un resumen en tres grupos: avance de la zafra (toneladas y hectáreas), resultado de lo finalizado y seguimiento.
  - «Aptitud pendiente de confirmar» pasa a «Lotes por confirmar para cosecha», con el motivo de cada lote y qué dice cada fuente.
  - El informe para el productor dice Área (ha), Toneladas ingresadas y TCH. Toneladas se abrevia «Ton».
  - **Preparada y sin activar:** los datos que carga la computadora principal llegan solos a los demás equipos, sin cuenta. Activarla requiere autorización: `infra/cosecha/README.md`.
- **Maestro V1.13.2 (PATCH):** los mismos textos en el cuadro de Cosecha.
- Sin cambios en fórmulas, importador, auditoría, datos oficiales, Visitas, Riego, Inventario, Supabase, Worker ni R2.

## App Maestra 1.26.0 · Cosecha 2.8.0 (27-Dic-2026, PR #119)

- **Cosecha 2.8.0 (MINOR):** ver `docs/COSECHA_2_8.md`.
  - El informe de un lote, un bloque, una selección o una finca abre con tres cifras: área, toneladas reales y TCH real. Lo estimado va una vez, en la tabla.
  - «Incluir detalle de báscula», apagado por defecto: hojas aparte con los boletos, conciliadas con el informe; también en imagen, Compartir y Excel.
  - Los informes y el Excel dicen «Diferencia» y «Variación TCH (%)». La vista previa ya no se sale del teléfono con un título largo.
- Sin cambios en fórmulas, importador, auditoría, datos, Maestro, Visitas, Supabase, Worker ni R2.

## App Maestra 1.25.0 · Cosecha 2.7.0 · Maestro V1.13.1 (27-Dic-2026, PR #117)

- **Cosecha 2.7.0 (MINOR):** ver `docs/COSECHA_2_7.md`.
  - Los informes generales traen cada bloque en un renglón. «Detalle de bloques» agrega sus lotes en la vista previa, imagen, PDF y Excel.
  - En el tablero cada bloque se abre y se cierra por separado; nace contraído.
  - Primer y último ingreso con la hora de la báscula. Encabezados Δ TCH, Δ t y Var. TCH (%). Columnas al ancho de su contenido.
  - En un bloque mezclado se consulta lo que SIAGRI registró en cada lote, marcado con ‡ y sin color: el rendimiento válido es el del bloque.
- **Maestro V1.13.1 (PATCH):** el cuadro de Cosecha de la ficha del lote trae la fecha exacta del plan, la edad actual y las acciones en un renglón.
- Sin cambios en fórmulas, importador, auditoría, datos, bases locales, Visitas, Supabase, Worker ni R2.

## App Maestra 1.24.0 · Cosecha 2.6.0 (27-Dic-2026, PR #115)

- **Cosecha 2.6.0 (MINOR):** ver `docs/COSECHA_2_6.md`.
  - El resultado (TCH real, diferencias y variación) sale solo de lotes finalizados con área confirmada. Lo que está en cosecha va aparte.
  - Bloques con su total, el detalle de cada lote y su mapa, en pantalla y en los informes. Solo se ven los de la finca elegida.
  - Reportes según lo elegido, sin preguntar el estado; comparativo por finca, lote y bloque; informe ejecutivo de zafra; dejar fincas afuera.
  - Imagen y PDF al doble de resolución. Mapa satelital en lote, bloque, finca, selección y programación.
  - Barra de acciones siempre a la vista al elegir lotes, área de varios lotes en una hoja, reapertura múltiple y buscador de finca o lote.
- Maestro V1.13.0, Visitas 1.22.1, datos, Supabase, Worker, R2 y bases locales sin cambios. La auditoría de báscula no cambia.

## App Maestra 1.23.0 · Cosecha 2.5.0 (27-Dic-2026, PR #113)

- **Cosecha 2.5.0 (MINOR):** «Auditoría de báscula» en Datos. Ajustes positivos, negativos y netos por productor, finca y lote, detalle por guía,
  filtros y Excel. Sale del historial que ya guardan las cargas y los respaldos; los cálculos siguen con el último valor de SIAGRI.
  Las cargas deshechas no cuentan. Reversión: `tools/preparar-reversion.mjs` con un número mayor. Sin cambios en datos ni infraestructura.
- Se salta la 1.22.0: con ese número, la reversión que simula `qa-visitas-compat` (C5) choca con la versión 1.22.1 de Visitas y falla.

## App Maestra 1.21.0 · Maestro V1.13.0 · Cosecha 2.4.0 (27-Dic-2026, PR #111)

- **Cosecha 2.4.0 (MINOR):** informes comparativos y tablas simplificadas. Ver `docs/COSECHA_2_4.md`.
  - Una sola tabla en pantalla, PDF, imagen y Excel: área, TCH estimado y real, toneladas estimadas y reales, diferencias y variación % de TCH.
  - Informe comparativo con tres selecciones (en cosecha, finalizados, todos con entregas) y fila TOTAL ponderada por área.
  - Ficha de lote de una página con mapa. Los textos largos se miden y pasan de renglón: nada se encima ni se recorta.
  - El período de recepción va del primer al último ingreso de báscula. Finalizar ya no pide fecha.
- **Maestro V1.13.0 (MINOR):** se llama Maestro de Lotes y dice «lote». Cronológico y Zonas muestran el plan oficial por defecto, con selector para
  el Reestimado Dic. y octubre.
- Visitas 1.22.1 y los datos no cambian. Supabase, Worker, R2 y bases locales sin cambios.

## App Maestra 1.20.0 · Cosecha 2.3.0 (27-Dic-2026, PR #109)

- **Cosecha 2.3.0 (MINOR):** seguimiento operativo, resultado productivo y reportes ejecutivos. Ver `docs/COSECHA_2_3.md`.
  - Tablero por productor: en cosecha y cosechas finalizadas, con sus lotes y totales. Sin anillos de avance.
  - Avance físico, cumplimiento y resultado productivo por separado. En un lote finalizado la diferencia es excedente o déficit.
  - «Finalizar cosecha» confirma área y fecha, muestra el resultado antes de guardar y admite varios lotes, corrección y reapertura.
  - Reportes nuevos en PDF, imagen y Excel: estatus ejecutivo, cosechas finalizadas, por productor o finca, y lote con mapa.
- Maestro V1.12.0, Visitas 1.22.1 y los datos no cambian. Supabase, Worker, R2 y bases locales sin cambios.

## App Maestra 1.19.0 · Maestro V1.12.0 · Cosecha 2.2.0 · datos 2026.12.26-aforo.1103 (publicada: PR #107, `main` `a528f58`)

- **Datos:** el Maestro incorpora el plan oficial de cosecha del 25-Dic-2026 y el reestimado de diciembre de productores, que no es oficial. Lo que ya
  publicaban Cronológico e Histórico no cambia. Ver `docs/COSECHA_2_2.md`.
- **Cosecha 2.2.0 (MINOR):** Oficial, Reestimado Dic. y Real a la vez, en comparativo, gráficos, desgloses, mapa y conciliación lote por lote.
  - Todo reporte sale con el oficial; el reestimado entra solo si se elige.
  - El avance usa toda la caña recibida. La de lotes No apta se muestra además por separado. Las entregas anteriores al inicio se pueden filtrar.
- **Maestro V1.12.0 (MINOR):** ficha e informes con el plan oficial como referencia y octubre como antecedente. Casilla para incluir el reestimado.
- Supabase, Worker, R2 y bases locales sin cambios. Visitas sigue en 1.22.1.

## App Maestra 1.18.0 · Maestro V1.11.0 · Cosecha 2.1.0 (publicada: PR #105, `main` `a9c8ed4`)

- **Cosecha 2.1.0 (MINOR): el plan sale del Maestro.** Ver `docs/COSECHA_2_1.md`.
  - Lee de Cronológico área, TCH, toneladas, fecha y tipo de corte de cada lote. No pide cargar el plan ni diciembre; solo la báscula SIAGRI.
  - Las semanas se nombran por su lunes. Pantallas y reportes dicen de qué fecha es la referencia oficial.
- **Maestro V1.11.0 (MINOR):** diciembre en los informes de finca, suerte, múltiple y zona, aparte de octubre, del plan oficial y del histórico.
- **Herramienta** `tools/plan-z2627/incorporar-cosecha.mjs`: agrega el plan oficial y diciembre a una generación nueva del Maestro. Sin usar todavía.
- Datos publicados, Supabase, Worker, R2 y bases locales sin cambios. Visitas sigue en 1.22.1.

## App Maestra 1.17.0 · Maestro V1.10.0 · Cosecha 2.0.0 (publicada: PR #103, `main` `367e13f`)

- **Cosecha 2.0.0 (MAJOR): dentro del Maestro de Suertes.** Ver `docs/COSECHA_2_0.md`.
  - Deja de ser una tarjeta del menú: es una vista del Maestro. La dirección anterior lleva sola al lugar nuevo.
  - De la ficha del lote o de la finca a su cosecha, y de Cosecha a la ficha y al histórico.
  - Mapa por semana, estado, frente, tipo de corte o avance, con los polígonos del Maestro.
  - Programación para productores en imagen y PDF, con mapa por semana. Avance en imagen, PDF y Excel, con gráfico.
  - Decisiones contradictorias entre equipos: no se aplica ninguna hasta que una persona elige.
  - Sincronización automática entre equipos **preparada y sin activar**: requiere autorizar la migración de `infra/cosecha/`.
- **Maestro V1.10.0 (MINOR):** vista Cosecha en su menú y en su resumen. Motores, datos e informes sin cambios.
- **App Maestra 1.17.0 (MINOR):** registro y paquetes offline para la integración. Visitas no cambia (1.22.1).
- Sin cambios en Supabase, Worker, R2 ni en el esquema de las bases locales.

## App Maestra 1.16.0 · Maestro V1.9.0 · Cosecha 1.0.0 · Visitas 1.22.1 (publicada: PR #101, `main` `d18f04e`)

- **Cosecha 1.0.0 (nuevo): seguimiento de la zafra.** Ver `docs/COSECHA_1_0.md`.
  - Plan oficial, estimación de diciembre y báscula, siempre separados: productores, CASUR general, zona, finca, lote, bloque, semana y frente.
  - Área cosechada y TCH real. Imagen del avance y Excel de análisis. Tema claro y oscuro.
  - Carga de Excel con revisión previa, sin duplicar boletos, con fecha de corte confirmada.
  - Área de tramo inferida siempre marcada; se confirma o corrige sin tocar el archivo.
  - Lotes no aptos y áreas en cero o reducidas de diciembre se respetan: no recuperan datos anteriores y siguen en el plan oficial.
  - Datos privados en el equipo, respaldo y paso entre computadora y teléfono con un archivo.
- **Maestro V1.9.0 (MINOR):** la ficha muestra TCH diciembre, TCH oficial y cosecha prevista si el equipo los tiene cargados.
  Octubre queda como antecedente. Los informes no usan diciembre: las pantallas, los PDF y las
  imágenes con estimados dicen ahora de qué mes y fecha son, y la app avisa antes de generarlos si el equipo tiene diciembre.
- **Visitas 1.22.1 (PATCH):** los informes y la ficha del mapa dicen de qué fecha es el TCH estimado.
  Al seleccionar varias filas, la barra ya no tapa por un instante la última.
- Sin cambios en `casur-visitas` (sigue en v5), Supabase, Worker ni R2.

## App Maestra 1.15.0 · Visitas de Campo 1.22.0

- **Visitas 1.22.0 (MINOR): el productor al frente y evidencias claras (UX06).** Ver `docs/VISITAS_UX06_1_22.md`.
  - Visor y etiquetas legibles, cinco estilos con datos a elección y mapa con el contorno real de la suerte. Tema claro y oscuro.
  - Expediente del productor con indicadores navegables, historial y galería con filtros.
  - Asunto, categoría y observación por foto; «Ordenar» para varias. «Visita formal» pasa a «Visita de campo».
  - Control fotográfico: copia de hasta 500 KB y revisión previa. F4 sigue apagada.
- Sin cambios en IndexedDB (sigue en v5), Supabase, Worker ni R2.

## App Maestra 1.14.0 · Visitas de Campo 1.21.0

- **Visitas 1.21.0 (MINOR): panel de almacenamiento (UX05 F7).** Ver `docs/VISITAS_UX05_1_21.md`.
  - Consumo real en la nube y en el teléfono, archivos más pesados, originales respaldados, papelera y alertas.
  - Solo consulta: no borra ni modifica nada.
- Sin cambios en IndexedDB (sigue en v5), Supabase, Worker ni R2.

## App Maestra 1.13.0 · Visitas de Campo 1.20.0

- **Visitas 1.20.0 (MINOR): informes en PDF y Excel (UX05 F5).** Ver `docs/VISITAS_UX05_1_20.md`.
  - PDF generado en el teléfono y Excel de doce hojas, con los mismos totales que la pantalla y también sin conexión.
  - Seis períodos, filtro por responsable, versión consolidada y versión para compartir.
- Sin cambios en IndexedDB (sigue en v5), Supabase, Worker ni R2.

## App Maestra 1.12.0 · Visitas de Campo 1.19.0

- **Visitas 1.19.0 (MINOR): subida selectiva de fotografías (UX05 F4.1 y F4.2), apagada.** Ver `docs/VISITAS_UX05_1_19.md`.
- **App Maestra:** corregido el arranque que podía quedar colgado al instalar Visitas.
- Sin cambios en IndexedDB (sigue en v5), Supabase, Worker ni R2.

## App Maestra 1.11.0 · Visitas de Campo 1.18.0

- **Visitas 1.18.0 (MINOR): comunicar al productor (UX05 F3.3).** Ver `docs/VISITAS_UX05_1_18.md`.
  - **Ficha de atención** en PDF, fotos etiquetadas y mensaje con las palabras exactas, también sin conexión.
  - **Constancia** de qué se comunicó, cuándo y por qué medio; avisa si la recomendación cambió después.
  - **Firma opcional** desde Configuración. «Ficha de seguimiento técnico» pasa a llamarse «Ficha de seguimiento».
- Sin cambios en IndexedDB (sigue en v5), Supabase, Worker ni R2.

## App Maestra 1.10.0 · Visitas de Campo 1.17.0

- **Visitas 1.17.0 (MINOR): evidencia rápida en una pantalla (UX05 F3.2).** Ver `docs/VISITAS_UX05_1_17.md`.
  - Suerte, texto, categoría y dibujo a la vista, con **Guardar** y **Guardar y compartir**. El resto, en **Más**.
  - **Varias fotos seguidas** comparten suerte y categoría.
  - **Por ordenar:** fotos sin suerte, sin vínculo o sin descripción.
- Sin cambios en IndexedDB (sigue en v5), Supabase, Worker ni R2.

## App Maestra 1.9.0 · Visitas de Campo 1.16.0

- **Visitas 1.16.0 (MINOR): dibujos sobre la foto y etiqueta por datos (UX05 F3.1).** Ver `docs/VISITAS_UX05_1_16.md`.
  - **Dibujar** flechas, círculos, trazos y textos. La foto original no se modifica.
  - **Etiqueta por datos** con vista previa y dos plantillas, Productor e Interna. Las tres variantes anteriores no cambian.
  - **Compartir** en versión liviana, en resolución original, sin pérdida, o el archivo original.
- Sin cambios en IndexedDB (sigue en v5), Supabase, Worker ni R2.

## App Maestra 1.8.0 · Visitas de Campo 1.15.0

- **Visitas 1.15.0 (MINOR): acciones donde aparece cada registro y visitas sin hallazgos (UX05).** Ver `docs/VISITAS_UX05_1_15.md`.
  - **Editar, vincular, corregir ubicación y eliminar** desde listas, visita, hallazgo, suerte, expediente, agenda y visor de fotos.
  - En el formulario del hallazgo, **la recomendación se edita y elimina ahí mismo** (antes era solo texto).
  - **Observaciones de la visita** a la vista, con condición opcional (positiva, normal, preventiva, negativa) y por suerte.
  - **Recomendación directa en la visita**, sin hallazgo. Registrar suma Recomendación y Compromiso.
  - **Volver** en la cabecera. Al guardar se regresa al origen y Atrás no reabre un formulario ya guardado.
  - Cambiar el nombre del técnico ya no impide eliminar lo registrado con el nombre anterior.
- Sin cambios en IndexedDB (sigue en v5), Supabase, Worker ni R2.

## App Maestra 1.7.9 · Visitas de Campo 1.14.1 (reúne 1.11.0 a 1.14.1)

- **Visitas 1.14.1 (PATCH): un registro eliminado no vuelve por accidente.** Ver `docs/VISITAS_UX05_PUBLICACION.md`.
  - Si un equipo eliminó un registro y otro lo cambió, **los tres botones del conflicto preguntan** si queda eliminado o se recupera. Vale para visitas, hallazgos, seguimientos y fotos.
  - Al comparar dato por dato viene marcado «Eliminado». El motor de sincronización también rechaza los atajos.
  - Si un equipo con versión anterior reactiva un registro sin saber que se había eliminado, la app **avisa** y ofrece devolverlo a la papelera. Nada se elimina solo.
- Sin cambios en IndexedDB (sigue en v5), Supabase, Worker ni R2.

## App Maestra 1.7.8 · Visitas de Campo 1.14.0 (integrada en 1.14.1)

- **Visitas 1.14.0 (MINOR): vincular desde los dos extremos (UX05 F2.2).** Ver `docs/VISITAS_UX05_F2_2.md`.
  - **«Relacionados»** en visitas, hallazgos, seguimientos, atenciones y fotos: ver, agregar, cambiar y quitar.
  - **«Agregar existente»** con búsqueda y selección múltiple. No copia registros y se puede deshacer.
  - **Buscador completo:** se quitó el límite silencioso de 40.
  - **Suertes distintas:** pregunta antes de vincular. Productores distintos: sigue sin permitirse.
  - Al comparar dos versiones, los vínculos dicen con qué registro son y viene marcado el cambio más reciente.
  - Sin cambios en la base local (v5), el servidor, R2 ni otros módulos.

## App Maestra 1.7.7 · Visitas de Campo 1.13.0 (candidata, sin publicar)

- **Visitas 1.13.0 (MINOR): eliminar y recuperar (UX05 F2.3).** Ver `docs/VISITAS_UX05_F2_3.md`.
  - **Eliminar y recuperar** visitas, hallazgos, recomendaciones, solicitudes, compromisos, atenciones y fotos. Lo asociado se
    conserva, salvo que se marque. Se guarda todo o nada.
  - **Papelera** en Datos y respaldos, con quién, cuándo y por qué. No libera espacio.
  - **Selección múltiple** en Gestión, Evidencias, Visitas y Papelera, con «Ver parecidos» para revisar duplicados.
  - **Permiso:** autor o administrador, controlado en la app.
  - Lo eliminado no reaparece solo si otro equipo lo editó: se pregunta y no se pierde lo escrito.
  - La anulación de reservas y entregas se puede deshacer.
  - Sin cambios en la base local (v5), el servidor, R2 ni otros módulos.

## App Maestra 1.7.6 · Visitas de Campo 1.12.0 (candidata, sin publicar)

- **Visitas 1.12.0 (MINOR): corregir registros existentes (UX05 F2.1).** Ver `docs/VISITAS_UX05_F2_1.md`.
  - **«Corregir ubicación»** en visitas, hallazgos, seguimientos y fotos: vista previa, asociados marcados, motivo obligatorio
    si cambia la finca, y una sola escritura (todo o nada). El GPS original y los archivos de las fotos no cambian.
  - **Editor** para recomendación, solicitud, compromiso y atención. Reservas y entregas se corrigen o anulan con motivo.
  - **Textos largos:** «Ver completo», «Copiar» y editor amplio en todos los cuadros de texto.
  - **Historial** con antes, después, quién y por qué. Los informes dicen si la ubicación se corrigió.
  - **Edición simultánea:** se unen los cambios que no se contradicen y se comparan los que sí. Ningún texto se pierde.
  - **Vista previa:** el acceso al servidor se rechaza antes de enviar la contraseña.
  - Sin cambios en la base local (v5), el servidor, R2 ni otros módulos.

## App Maestra 1.7.5 · Visitas de Campo 1.11.0 (candidata, sin publicar)

- **Visitas 1.11.0 (MINOR): base segura y campo confiable (UX05 F0–F1).** Ver `docs/VISITAS_UX05_F0_F1.md`.
  - **Ubicación:** el GPS reciente y confiable decide el destino. Lo fijado a mano vale 4 horas y, si contradice al GPS,
    se confirma antes de guardar.
  - **Registro:** un formulario crea un solo registro. Borradores en todos los formularios operativos.
  - **Sin espacio en el teléfono:** nunca se informa como guardado lo que no se guardó, y la app no se actualiza mientras
    haya algo sin guardar.
  - **Identidad:** cada persona ve, cambia y borra solo sus borradores, también con ventanas viejas o sesiones cerradas.
  - **Navegación:** Atrás cierra primero hojas, menús y visores. Las listas y el mapa vuelven como estaban.
  - **Fotos:** reintentos con límite, motivo visible y «Reintentar». El archivo local nunca se descarta.
  - **Compatibilidad:** entiende los formatos futuros sin escribirlos; cada envío identifica la versión del equipo.
  - Sin cambios en la base local (v5), el servidor, R2 ni otros módulos.

## Operación · 19-Dic-2026 · Visitas en producción (Zafra 2026/2027) · sin cambio de versión

- Puesta en producción del backend de Visitas, sin cambios de código ni de versión (PR #84). Ver
  `docs/VISITAS_PUESTA_OPERACION_ZAFRA_2627.md`.
  - **Entorno y Worker:** Supabase en producción (verificación 15/15). El Worker `casur-visitas-14-qa` opera en producción (nombre histórico) con `ENVIRONMENT=produccion` y `ACCEPT_DOCUMENTS=0`.
  - **Datos retirados:** 70 registros de prueba y 176 originales de prueba en R2. Se conservaron 3 objetos ajenos. Base de almacenamiento: 94.297 bytes.
  - **Perfiles:** 8 perfiles sintéticos desactivados. Queda un único administrador activo.
  - **Seguridad y respaldo:** credenciales temporales revocadas; respaldo externo cifrado conservado hasta la aceptación definitiva.
  - **Pendiente:** la aceptación funcional del primer registro real y su sincronización.

## App Maestra 1.7.4 · Visitas de Campo 1.10.0 (publicada el 16-Dic-2026, PR #83)

- **Visitas 1.10.0 (MINOR; lectura e informes): expediente técnico e informes gerenciales UX04.** Ver
  `docs/VISITAS_UX04_EXPEDIENTE_INFORMES.md`.
  - **UX04-R1 (exactitud y calidad documental):**
    - sistema productivo con el catálogo oficial (riego, secano, ventana, no identificado), solo con el área vigente,
      sin depender del orden de las suertes y con la procedencia declarada (histórica o Maestro vigente);
    - TCH Z25/26 incluye el TCH 0 registrado, como Producción; conciliación de las 100 fincas con Producción
      (`tools/conciliacion-visitas-produccion.cjs`): 100/100;
    - saldos de insumos por solicitud: el excedente o la cantidad no determinada de una solicitud no ocultan el pendiente
      de otra; «Última atención» (visita o atención) separada de «Último registro»;
    - paginación PDF sin páginas de solo pie (visita histórica en 1 página), grises vectoriales y la prueba de páginas
      sin contenido (`tools/pdf-substance.cjs`).
  - **UX04-R2:** Ventana es riego (Amayo: 31,64 ha de riego, como en Producción); sistema productivo por área vigente
    (riego, secano, mixto, no identificado) con cobertura y desglose por tipo aparte; conciliación independiente contra
    `areaRiego`, `areaSecano` y `areaSinDatoRiego` (100/100); Gestión del período en 2 páginas y detector de última página
    visualmente subutilizada.
  - **UX04-R3:** el filtro y el chip «Sin atención registrada» usan la última atención efectiva (visita formal o atención
    al productor), no la existencia de registros; los datos locales ilegibles se informan como «sin registros
    disponibles» y no como ausencia de atención.
  - **Indicadores** (`modules/visitas/js/dossier-metrics.js`, módulo puro):
    - agronómicos del Maestro vigente con los criterios oficiales del Cronológico: área vigente, TCH Z25/26, TCH
      estimado Z26/27 y edad ponderada por área válida, con denominador y cobertura; edad N/D con cobertura parcial;
    - gestión del período sobre `R.indicators`, con la lista de registros de cada indicador (paridad
      pantalla = informe = exportación);
    - situación agronómica por conteos y fechas distintas, sin porcentajes ni pérdidas.
  - **Catálogo de productores:**
    - filtros por sistema productivo y situación de gestión;
    - última atención;
    - código sin duplicar productor y finca;
    - «sin atención registrada» y «sin datos disponibles» por separado, sin presentarlos como incumplimiento.
  - **Expediente:**
    - encabezado con código y sistema;
    - indicadores agronómicos;
    - gestión por período (7 d, 30 d, rango, todo), donde cada indicador abre su detalle;
    - pendientes al día de consulta;
    - situación agronómica;
    - suertes con búsqueda, filtros y orden;
    - cronología integral filtrable (reservas, entregas, verificaciones);
    - estados de gestión separados;
    - pestaña nueva **Solicitudes**, con insumos por concepto y unidad, entregas parciales y documentos.
  - **Centro de informes:**
    - grupos técnicos, gerenciales, gestión y solicitudes, y evidencias;
    - el período pasa a cada informe;
    - sin rutas eliminadas.
  - **Informes:**
    - expediente resumido o detallado (`report-engine`, opción `detail`);
    - gestión del período con filtros de zona, productor, suerte, sistema, categoría, tipo y estado;
    - en la visita, **integridad histórica**: dato histórico frente a vigente y calidad de la instantánea;
    - miniatura identificada cuando falta el original.
  - **Impresión:** carta con márgenes, encabezados de tabla repetidos, fotos sin recorte y lectura en grises.
  - **Minimapa:** punto GPS con halo y anillo, que contrasta con la suerte.
  - Sin cambios en modelos, IndexedDB, sincronización, borradores, recuperación fotográfica, SQL, Supabase, Worker,
    Maestro Central, aforo ni otros módulos.
- **App Maestra 1.7.4 (PATCH):** solo el manifiesto offline de Visitas.

## App Maestra 1.7.3 · Visitas de Campo 1.9.0 (publicada: PR #82, `main` `0370956`, Pages 49441245134)

- **Visitas 1.9.0 (MINOR; presentación): iconografía agronómica, mapas y evidencias UX03.** Ver
  `docs/VISITAS_UX03_ICONOGRAFIA_GIS.md`.
  - **Iconografía agronómica CASUR** (`modules/visitas/js/agro-icons.js`):
    - colección SVG propia, local y sin licencias;
    - dos variantes compatibles: ilustrada (64×64, tarjetas, categorías y acciones principales) y compacta (24×24, listas,
      mapa, etiquetas e informes);
    - una figura distinta para cada una de las 20 categorías y para hallazgo, visita, evidencia, solicitud,
      recomendación, compromiso, reserva y entrega;
    - render en Canvas (`paintSvg`, `drawIllustration`) para etiquetas y exportaciones.
  - **Catálogo de hallazgos:** cada familia usa columnas que dividen su número de categorías (8 → 3·3·2 / 4×2 / 8;
    4 → 2×2 / 4). Sin huecos internos, alturas desiguales ni tarjetas huérfanas estiradas. Identificadores sin cambios.
  - **Mapa:**
    - contorno de la hacienda enfocada;
    - la suerte elegida, con borde oscuro y amarillo, queda visible junto a la ficha;
    - en el encabezado, «Cód. finca»;
    - leyenda de color y marcas;
    - capa opcional de hallazgos y fotos que distingue GPS verificable de GPS aproximado y agrupa los puntos cercanos;
    - los registros sin coordenadas no se dibujan: se cuentan en la ficha;
    - en móvil, ficha compacta con los datos agronómicos plegables.
  - **Etiqueta fotográfica:**
    - minimapa de la finca completa con la suerte resaltada en amarillo;
    - se conservan las variantes compacta, técnica y sin mapa;
    - se conserva el 15–22 % de ancho;
    - el original y su SHA-256 no se tocan.
  - **Galerías:**
    - cada miniatura indica la etapa (inicial, seguimiento o verificación), la suerte y la fecha, el GPS o GPS
      aproximado, el respaldo y si solo queda la miniatura;
    - el visor identifica finca, suerte y etapa;
    - el antes/después solo aparece con el par real hallazgo–seguimiento.
  - **Selector de suertes:**
    - búsqueda por número, variedad o estado;
    - «Marcar visibles» y «Limpiar»;
    - estado productivo del Maestro;
    - resumen de las suertes elegidas;
    - lista con desplazamiento propio;
    - «Finca completa» explícita, con la misma semántica.
  - **Escritorio:** formularios con más ancho útil (≥ 1280 px).
  - Sin cambios en modelos, IndexedDB, sincronización, borradores, recuperación fotográfica, SQL, Supabase, Worker,
    Maestro Central, aforo ni otros módulos.
  - App Maestra 1.7.3 (PATCH): solo la actualización coordinada del manifiesto offline.

## App Maestra 1.7.2 · Visitas de Campo 1.8.0 (publicada: PR #81, `main` `8f2b7a1`)

- **Visitas 1.8.0 (MINOR; presentación y organización): formularios y operaciones de campo UX02.**
  - **Registrar:** distingue evidencia rápida, hallazgo, visita formal, solicitud, atención y seguimiento, cada uno con
    icono y color propios. No añade pasos.
  - **Contexto agronómico reutilizable:** productor, código, suertes, área, variedad, edad, corte y riego. Solo muestra
    los datos disponibles e indica si son vigentes o históricos. No cambia el Maestro ni los cálculos.
  - **Visita formal:**
    - suertes con datos del Maestro al crearla;
    - ficha por secciones: general, observaciones, hallazgos, recomendaciones, solicitudes y seguimientos, y
      evidencias;
    - barra de acciones visible: fija en escritorio y en cuadrícula de 3×2 en el teléfono.
  - **Hallazgo:** secciones de observación, diagnóstico y recomendación. Una recomendación emitida se distingue de una
    implementada mediante el «Estado de ejecución».
  - **Seguimientos:** cabecera por tipo y bloque de fechas (atención, compromiso vencido, requerida, programada).
  - **Solicitudes:**
    - contador de conceptos y nota de unidades (no se suman unidades distintas);
    - se reutiliza el resumen de saldos;
    - las cantidades siguen visibles al registrar una entrega.
  - **Atención:** selector de medio con iconos. Se mantiene la atención general sin finca.
  - **Refinamientos de UX01 en el teléfono:** cabecera sin truncar el título, búsqueda compacta, indicadores en dos
    columnas, controles de 44 px y filas de seguimiento sin superposición.
  - Sin cambios en modelos de datos, IndexedDB, sincronización, SQL, Worker ni otros módulos.
  - App Maestra 1.7.2 (PATCH): solo la actualización coordinada del manifiesto offline. Se actualizan las pruebas que
    fijan la versión de la app.
  - Pruebas: QA UX02 66/66 en 360, 390, 412 y 1536 px; 280 pruebas Node; regresiones de Visitas y Release Gate en
    verde. Detalle: `docs/VISITAS_UX02_OPERACIONES.md`.

## App Maestra 1.7.1 · Visitas de Campo 1.7.0 (publicada, `main` `8f8e856`, PR #80)

- **Visitas 1.7.0 (MINOR; solo presentación): rediseño visual empresarial UX01.**
  - Cabecera, barra lateral y barra inferior en petróleo CASUR. Fondo gris azulado. Contexto de finca como banda
    institucional. El indicador de entorno sigue siempre visible.
  - Inicio: acciones principales con color por familia (evidencia, hallazgo, visita y seguimiento). Los indicadores de
    Gestión llevan icono, número protagonista y denominación, y van **antes** de «Por completar». «Por completar» se
    compacta en dos columnas en pantallas anchas sin ocultar registros. Pendientes en ocre y vencidos en rojo.
  - Gestión: encabezado de página, pestañas y filtros reestilizados; búsqueda con ancho útil. Inicio y Gestión usan
    hasta 1240 px en escritorio.
  - Teléfono: objetivos táctiles de al menos 44 px y menos desplazamiento.
  - Sin cambios en modelos de datos, IndexedDB, sincronización, fotos, respaldos, SQL, Worker ni otros módulos.
  - App Maestra 1.7.1 (PATCH): solo la actualización coordinada del manifiesto offline. Se actualizan las pruebas que
    fijan la versión de la app.
  - Pruebas: QA UX01 19/19 (en `main`: 16/19). Detalle: `docs/VISITAS_UX01_REDISENO.md`.

## App Maestra 1.7.0 · Visitas de Campo 1.5.1 (candidata, sin publicar)

- **Visitas 1.6.6 (app; sin SQL, Supabase, Worker ni backend de Cloudflare): protección de ediciones no guardadas.**
  - **Causa confirmada de la pérdida intermitente en 1.6.5.** Reproducida con la pila local real. La sesión mostrada
    en Datos solo se registraba en `route()`. Tras una llamada directa a `viewData()`, como al iniciar sesión, quedaba
    vieja. La siguiente reescritura ordinaria de la configuración `sync` (cursor o token renovado) desde otra pestaña
    se tomaba como cambio de sesión y reconstruía Datos. Pasaba en la 1.ª repetición, con foto con conexión o al
    reconectar. Ahora `viewData()` registra la sesión en cada pintado.
  - **Borrador explícito de Configuración.** Nombre del técnico, favoritas y ubicación automática, con foco y cursor,
    viven en memoria de la pestaña, independientes del DOM, y se reponen en cualquier pintado.
    - Se muestra «Cambios sin guardar» y solo «Guardar» los guarda.
    - Su ámbito es la identidad y la época de la sesión. Se descarta con bloqueo, cierre de sesión, retirada o cambio
      de identidad.
    - Nunca incluye credenciales.
  - Pruebas: QA 1.6.6 43/43 con 10 repeticiones por secuencia; 1.6.5 da 32/43 con la misma herramienta. Raíz 280/280;
    QA 1.6.5 10/10; QA 1.6.3/1.6.4 12/12; F0 17/17; sync 10/10. Release Gate OK.
  - Detalle: `docs/VISITAS_V166_EDICIONES_NO_GUARDADAS.md`.

- **Visitas 1.6.5 (app; sin Supabase, SQL ni Worker): edición entre pestañas en Datos.**
  - En Datos, un cambio hecho en otra pestaña (recomendación, foto, sincronización) reconstruía toda la pantalla y
    borraba lo escrito sin guardar en «Nombre del técnico». Ahora esos cambios ordinarios los absorbe la actualización en
    vivo (`liveSync`): indicadores, avisos, botones, conteo de visitas/fotos y estado de respaldo se repintan en su
    lugar; el texto, el foco y el cursor se conservan. Un cambio real de sesión (servidor, usuario, entorno, época,
    sesión vencida o cerrada), identidad, bloqueo, retirada, documentos o respaldos sigue reconstruyendo como antes.
    Las demás pantallas no cambian.
  - Pruebas: QA 1.6.5 10/10 (PC y móvil; contra 1.6.4: 4/10, reproduce la pérdida); raíz 280/280; QA 1.6.3/1.6.4
    12/12; F0 17/17; sync 10/10. Release Gate OK. Detalle: `docs/VISITAS_V165_EDICION_PESTANAS.md`.

- **Visitas 1.6.4 (app) + SQL `20261215000100_visitas_reserva_tamano` (Worker 1.5.6 sin cambios): cierre de dos defectos.**
  - **Fotos tras una carga incompleta.** Una carga que declaró un tamaño menor dejaba una reserva con ese tamaño, y el
    reintento con el original completo fallaba con 503 (22023 «Tamaño distinto del reservado»), incluso con la reserva
    vencida. Solo la conciliación administrativa lo resolvía. Ahora la reserva toma el mayor tamaño (solo se cobra la
    diferencia) y el registro firmado la consume con el tamaño real. Se mantienen la verificación SHA-256 de R2, la
    integridad, el original local, la idempotencia y las desconexiones normales.
  - **Aviso de retirada en Datos:** se actualiza en vivo junto con los indicadores, solo desde datos locales y sin
    repintar formularios.
  - Pruebas: raíz 280/280; infraestructura 186/186; qa-visitas-remoto 17/17 (15/17 sin la migración); QA 1.6.3/1.6.4 12/12;
    F0 17/17; sync 10/10. Release Gate OK. Detalle e instrucciones para Work: `docs/VISITAS_V164_CIERRE.md`.

- **Visitas 1.6.3 (app, sin Worker, sin SQL): correcciones operativas y UX, preview del PR #79.**
  - **Pansaco y fincas grandes:** la visita guardaba la copia completa del Maestro de toda la finca (49 suertes,
    ~66 KB, por encima del límite de 64 KB del servidor). La instantánea formato 2 distingue suerte, varias suertes y
    finca completa. Guarda la copia completa de las suertes visitadas y, para el resto de la finca, solo una tabla
    esencial (Pansaco: 2 KB con 1 suerte, 12 KB con la finca completa; peor finca, 22 KB). Las visitas pendientes
    demasiado grandes se compactan solas antes de enviar: mismo id, revisión + 1, original conservado en el equipo y
    sin duplicados. La ficha agronómica queda idéntica.
  - **Fechas civiles de Managua** con un helper central (`js/dates.js`). Los sellos técnicos siguen en UTC.
  - **Cantidades con unidad** en todos los estados. Saldos por reservar, por entregar de reservas y de la solicitud.
    Nunca se suman unidades distintas. El resumen queda visible al registrar una entrega.
  - **Datos se actualiza solo:** contadores, errores legibles (tipo, productor, finca, suerte, fecha y motivo) y cinco
    estados de sincronización. Sin peticiones adicionales al servidor.
  - **Mapa:** con una sola finca, etiquetas «S. NN» y cabecera con la finca. **Solicitud** compacta en móvil.
  - Pruebas: 280/280 raíz; QA 1.6.3 10/10; regresión visual completa en verde (qa-visitas 28/28, F0 17/17, documentos
    10/10, consolidación 13/13, sync 10/10, migración 8/8). En remoto, 15/17: los 2 fallos también ocurren en 1.6.2 y vienen
    del Worker local. Las pruebas antiguas de respaldo se actualizaron al flujo «comprobar» de F0. Release Gate OK.
    Detalle: `docs/VISITAS_V163_CORRECCIONES.md`.

- **Visitas 1.6.2 (app, sin Worker, sin SQL): uso personal, preview del PR #79.** Código `df8f4ac`.
  - «Recuperar todos» en Datos para los documentos históricos con procedencia verificable; los demás se conservan en
    cuarentena con su motivo.
  - La sesión guardada por 1.5.x/1.6.0 se adopta al actualizar (mismo dueño): la sincronización sigue sin volver a
    iniciar sesión.
  - Probada la ruta real de la preview: 1.5.1 → 1.6.2 conserva registros, reservas, entregas, fotos y documentos.
  - Pruebas: 265/265 raíz, QA visual 17/17, Release Gate OK.

- **Visitas 1.6.1 · F0-R1 (app, sin Worker, sin SQL): cierre de protección documental.** Código `16241bf`.
  Corrige la validación de Codex que rechazó `4444fc3` (V-P1-01…V-P1-04, V-P2-01) y los 7 puntos de la revisión cruzada.
  - **Evidencia íntegra:** ficha canónica (SHA-256), SHA real de copia y miniatura, instantánea ZIP; id + revisión ya
    no bastan. Registros con `remoteRev` explícita; fotos con original confirmado por el servidor (HEAD o reenvío).
  - **Retirada:** sesión activa y conexión, reautenticación, ZIP elegidos en el flujo, autorización de un uso y 5
    minutos ligada a identidad, equipo, sesión, generación de datos y huella; consentimiento explícito; consumo atómico
    en la transacción de borrado. Comprobar un ZIP nunca retira ni toca fotos, cola o red.
  - **Sesión:** época persistente, CAS de tokens, peticiones cancelables, revocación de tokens tardíos, renovación con
    Web Lock entre pestañas, adquisición atómica del equipo, pestañas antiguas sin escritura (`STALE_TAB`).
  - **Cuarentena** de procedencia incierta («Es mío» eliminado; «Recuperar» con evidencia y traza). ZIP antiguos se
    restauran en cuarentena y no son evidencia. Carpeta comprobada al autorizar. Marcador `docReplay` para F2.
  - IndexedDB v5 y ZIP esquema 4 sin cambios: retorno a 1.6.0 probado. Sin cambios en `SYNC_STORES`, `DOC_SYNC`,
    infraestructura, SQL, Supabase ni Cloudflare.
  - Pruebas: 262/262 raíz (15 de aceptación F0-R1 en Chromium), QA visual 15/15, Release Gate OK.
    Detalle: `docs/VISITAS_V161_F0R1.md`.

- **Visitas 1.6.0 · F0 (app, sin Worker, sin SQL): protección y recuperación documental.** Código `56b1411`.
  - **Barrera estricta** para retirar datos, evaluada dentro de la transacción que borra. No cuentan como evidencia
    la cola vacía, una miniatura, una ruta, la ficha, un ZIP solo generado ni una confirmación manual. Cada documento
    (también los retirados y los de procedencia por confirmar) necesita un respaldo ZIP **comprobado** (releído) que
    cubra su revisión y su copia; un original en carpeta necesita además el SHA comprobado en este equipo.
  - **Tres acciones distintas:** cerrar sesión (siempre posible, sin red, no borra), bloqueo de acceso local (solo se
    ve Datos) y retirada de datos (con barrera). Sin botón de borrado forzado.
  - **Propiedad** por identidad + entorno + servidor. Otro usuario no entra mientras queden datos. Los documentos
    históricos quedan «Procedencia por confirmar» hasta un «Es mío» expreso. Carpeta documental por usuario; nunca se
    borran archivos de la carpeta.
  - **IndexedDB v5** aditiva (desde v1 y v4, con upgrade interrumpido y base posterior). Retorno seguro: no a 1.5.1.
  - **ZIP esquema 4:** dueño, SHA de datos e inventario documental; parte rechazada no escribe nada; restauración
    atómica por parte; reparación desde un ZIP posterior; conflictos preservados; partición con fotos + documentos
    + sobrecarga; compatible con esquema 3. «Comprobar un respaldo guardado» registra la cobertura verificada.
  - **Indicadores verificados** por documento (13 etiquetas) y descarga «…_copia.jpg» para la copia JPEG de un PNG.
  - Corrección previa: Datos no abría si la cuota llegaba incompleta.
  - Sin cambios en `SYNC_STORES`, `DOC_SYNC.enabled`, infraestructura, SQL, Supabase ni Cloudflare.
  - Pruebas: 242/242 raíz (13 F0 Node + 6 F0 Chromium con IndexedDB real), QA visual 11/11, Release Gate OK.
    Detalle: `docs/VISITAS_V16_DISENO_DOCUMENTAL.md` §§ 10–15.

- **Visitas 1.5.6 (Worker sin cambios de comportamiento, sin SQL, sin cambios en la app servida): cierre focalizado
  de CPU y conciliación.**
  - Work aprobó la 1.5.5 en QA (r3 y 20261211000100 aplicadas; `registro-existente` 6–8 ms). Quedaban tres puntos.
  - **Primer PDF (11 ms frente a 3–4 ms los siguientes):**
    - En local, el exceso sigue a la primera solicitud de un aislamiento nuevo (primeras subpeticiones y compilación
      perezosa), no al validador (~1 ms). Es una hipótesis, sin optimización del validador.
    - Nueva cabecera de diagnóstico `X-Visitas-Aislamiento` (sin datos personales) y modo `arranque` de
      `medir-carga-qa.mjs` para confirmarlo con CPU real.
  - **Deduplicación de 5 MB (13 ms):**
    - Es proporcional al tamaño (recepción + SHA-256, ~1,25 ms/MB) más ~5–6 ms fijos. No baja de 10 ms con cambios
      pequeños.
    - Se documenta una alternativa viable (verificación delegada en R2 con un objeto temporal en un bucket aparte) y
      su criterio de activación por frecuencia. Sin cambios en la ruta.
  - **C12 determinista:**
    - Arnés QA **aparte** (`infra/visitas/qa/c12`, fuera del bundle operativo): reserva oficial + original completo en
      R2 con su SHA y metadatos, y se detiene antes de `register_blob`.
    - CLI `c12-qa.mjs` (`preparar`, `conciliar`, `recuperar`, `verificar`) contra el Worker operativo.
    - Escenarios `lote3`, `lote5`, `mixto`, suma y tamaño incorrectos; reintento de conciliación sin doble conteo.
  - Procedimiento para cerrar las sesiones de las cuentas sintéticas.
  - 183 pruebas de infraestructura en PG16 y PG17. Detalle: `docs/VISITAS_V156_CPU_CONCILIACION.md`.

- **Visitas 1.5.5 (Worker + SQL aditiva opcional, sin cambios en la app servida): reintentos y deduplicación.**
  - Work midió el Worker 1.5.4 en QA. La carga nueva cuesta 3 ms (P50) y hasta 5 ms; el «reintento» por `PUT`
    directo, hasta 14 ms a 5 MB.
  - Diagnóstico:
    - Los reintentos reales de la PWA no vuelven a subir (HEAD 200 del poseedor).
    - La ruta costosa frecuente era otra: un supervisor que edita una foto ajena recibe HEAD 404 y vuelve a subir el
      original completo, que el Worker verificaba.
  - El Worker confirma sin calcular el SHA-256, con 200 y `verified: false`:
    - a quien ya **posee** el archivo (`poseido`);
    - con la propuesta SQL 20261211000100 (`visitas_api.record_has_file`, aditiva y reversible), a quien edita un
      registro que ya refiere ese archivo (`registro-existente`, **sin acreditar posesión**).
  - La deduplicación entre usuarios sigue verificando todos los bytes. Conocer un SHA nunca concede posesión.
  - Los PDF nuevos ya no repiten el SHA en el Worker: lo verifica R2.
  - La herramienta `medir-carga-qa.mjs` gana `reutilizar` (mide sobre originales ya registrados, sin crear objetos),
    `--semilla` (bytes reproducibles) y `generar` (archivos y PDF válidos para curl). Hay pruebas nuevas de los casos
    A–J.
  - Sin desplegar ni aplicar. No certifica el plan Free. Detalle: `docs/VISITAS_V155_REINTENTOS_DEDUP.md`.

- **Visitas 1.5.4 (solo Worker, sin SQL ni cambios en la app servida): carga de archivos para Workers Free.**
  - Work midió el Worker 1.5.3 en QA: `PUT` de 1, 3 y 5 MB usaba 11, 19 y 35 ms de CPU. Causa: el archivo pasaba
    tres veces por JavaScript (lectura en bucle, SHA-256 en el Worker y copia a R2).
  - Las imágenes nuevas con `Content-Length` van ahora en flujo a R2. R2 verifica el SHA-256 de lo recibido y rechaza si
    no coincide. El Worker exige el tamaño y la suma del objeto antes de registrar y emitir la posesión. Los PDF, los
    cuerpos sin longitud y la deduplicación siguen verificando en el Worker.
  - En local (perfil de workerd): entre 31 y 58 % menos CPU de 1 a 10 MB; duplicados entre 15 y 45 % menos; PDF entre
    6 y 17 % menos. **No certifica el plan Free**: falta la medición real (protocolo en `CPU_WORKER_WORK.md` § 3.7).
  - Nueva cabecera de diagnóstico `X-Visitas-Carga`. Nuevas herramientas `tools/perfilar-carga.mjs` y
    `tools/medir-carga-qa.mjs`. Nuevas pruebas de carga en flujo y de fallos de R2. Los dobles de R2 verifican ahora el
    SHA-256.
  - r3 intacta. Reversión: volver a desplegar el Worker 1.5.3.
  - Detalle: `docs/VISITAS_V154_CARGA_CPU.md`.

- **Visitas 1.5.3 (solo backend, sin cambios en la app servida): cierre de seguridad de archivos.**
  - Propuesta SQL **r3** consolidada (reemplaza a la r2, nunca aplicada): asociar una foto exige poseer el archivo,
    igual que los documentos (`blob_grants`). Conocer un SHA-256 ya no permite asociar ni leer una foto ajena. Una
    foto solo puede referir una imagen.
  - Lectura: administrador, poseedor, o quien ve un registro que refiere el archivo y cuyo autor lo posee. La búsqueda
    ahora usa índice: con 2 000 fotos, una lectura ajena baja de ~110 ms a menos de 1 ms (medido en aislamiento).
  - Worker: la deduplicación acredita la posesión también para fotos, sin depender de `ACCEPT_DOCUMENTS`. HEAD
    responde 200 solo al poseedor. Sigue siendo compatible con una base sin r3.
  - Históricos: posesión desde `uploaded_by`. Las asociaciones no verificables se listan (`admin_unverified_files`) y
    se confirman una a una con motivo (`admin_confirm_file`). Nada se borra ni cambia de dueño.
  - Reversión exacta. Se niega si hay posesiones no reconstruibles y advierte que revertir reabre la vulnerabilidad.
    La huella de respaldo incluye las posesiones.
  - Probado solo en aislamiento (PostgreSQL 16.15 y 17.11; Worker en Node y workerd). Sin aplicar ni desplegar. La
    app servida es idéntica a 1.5.1.
  - Detalle: `docs/VISITAS_V153_SEGURIDAD_ARCHIVOS.md`.

- **Visitas 1.5.2 (solo backend, sin cambios en la app servida): hotfix de integridad documental.**
  - Propuesta SQL r2: modalidad documental obligatoria; copia verificada y **poseída** en `app` e `hibrido` (conocer
    un SHA-256 no da acceso); registro asociado visible y del mismo productor; rutas de carpeta solo relativas.
  - Worker: validación estructural acotada de PDF antes de reservar cuota o escribir en R2; tope `MAX_DOCUMENT_BYTES`;
    originales servidos como descarga aislada.
  - Respaldo y restauración verificables (huella sin secretos). Hallazgo: restaurar un `pg_dump` en Supabase amplía
    permisos si no se normalizan.
  - Probado solo en aislamiento (PostgreSQL 16.15 y 17.11). Sin aplicar en Supabase ni desplegar. Sincronización
    documental del cliente sigue desactivada.
  - Detalle: `docs/VISITAS_V152_HOTFIX_DOCUMENTAL.md`.

- **Visitas 1.5.1: ajustes de consolidación funcional** (sin cambios de backend, datos oficiales ni otros módulos).
  - Soportes documentales con indicadores compactos: en este equipo, sincronización documental no habilitada, respaldo
    ZIP y original en carpeta local. La sincronización de los datos del registro se rotula aparte.
  - Expediente del productor desde Informes, con búsqueda por productor, finca o suerte.
  - Evidencias con filtros en cascada opcionales: período, zona, productor, finca, suerte y tema.
  - Agenda con cuatro modos. Los vencidos anteriores al período no se ocultan y no se crean pendientes artificiales.
  - Informes individuales de evidencia, atención y solicitud, con reservas, entregas y documentos. La ficha de
    seguimiento también se genera desde el seguimiento vinculado.
- Detalle: `docs/VISITAS_V151_CONSOLIDACION.md`.

### Visitas de Campo 1.5.0 (misma candidata)


- **Visitas 1.5.0: seguimiento opcional, gestión del productor, soportes documentales y rediseño de etiquetas e informes.**
  - Seguimiento, ejecución y verificación son opcionales: emitir una recomendación no crea pendientes ni cambia el
    estado del hallazgo. Estados independientes por eje, vínculos flexibles y correcciones trazables de visitas cerradas.
  - Solicitudes con varios conceptos del catálogo SIAGRI (las entradas manuales quedan marcadas), opciones de asociación,
    atención al productor por medio e indicadores sin doble conteo.
  - Foto etiquetada compacta: «Finca · Suerte NN / Cód. finca» y minimapa vectorial offline al 15–22 % del ancho;
    variantes Compacta, Técnica y Sin mapa. Integridad GPS: nunca se dibuja un centroide ni una posición aproximada.
  - Motor común con 6 tipos de informe, mapa de finca (contorno como unión de suertes, norte, escala, leyenda y puntos
    numerados), cronología flexible e impresión en color y en escala de grises.
  - Reservas y entregas parciales SIAGRI registradas a mano; documentos adjuntos optimizados (150–500 KB por página)
    en modo app, carpeta local o híbrido. IndexedDB v4, solo aditivo.
  - Backend solo en aislamiento: propuesta SQL y su reversión, PDF en el Worker detrás de `ACCEPT_DOCUMENTS`, conciliación
    en lotes de 5. **Nada aplicado en Supabase ni Cloudflare.** La CPU real del Worker está pendiente de medir por Work.
- Detalle: `docs/VISITAS_V15_EVOLUCION.md` y `docs/VISITAS_CONTINUIDAD.md`.

### Visitas de Campo 1.4.0 y 1.4.1 (misma candidata)

- Persistencia remota (Supabase, Worker y R2) en QA. Detalle: `docs/VISITAS_V14_PERSISTENCIA_REMOTA.md`.

### Visitas de Campo 1.3.0 (misma candidata)

- **Visitas 1.3.0: recuperación funcional, datos reales, registro independiente y sincronización.**
  - Corrige el error «Cannot read properties of null (reading 'code')». Su causa: los borradores de VC01 sin productor,
    conservados por la migración. Ahora se conservan y se pueden completar.
  - Estados de carga, vacío y error diferenciados, y diagnóstico con stack trace.
  - Modelo v3 con migración no destructiva desde v1 y v2. Hallazgos, evidencias y seguimientos ya no requieren una
    visita formal; el registro rápido no crea visitas.
  - Mapa con todas las geometrías: el visor compartido mostraba un solo fragmento por suerte.
  - Alcance Productores según la tenencia Compra Venta de cada suerte, no según la zona.
  - Búsqueda por código de suerte, etiquetas HACIENDA / S. NN, y conciliación Maestro–GIS reproducible.
  - Catálogo completo de 100 haciendas, con paginación.
  - Nuevos informes: hallazgo individual, seguimientos pendientes, evidencias y gestión por técnico.
  - Cliente de sincronización offline-first, probado con un servidor de desarrollo. No hay backend autorizado todavía.
- Detalle: `docs/VISITAS_V13_RECUPERACION.md` y `docs/VISITAS_SINCRONIZACION.md`.

### Visitas de Campo 1.2.0 (misma candidata)

- **Visitas 1.2.0 (identidad funcional propia, centrada en el productor).**
  - Inicio «Mi gestión de campo» con indicadores de gestión, ubicación compacta y seis acciones inmediatas.
  - Navegación Inicio · Productores · Registrar · Gestión · Más; escritorio agrupado en Trabajo, Consultas y Sistema.
  - Expediente técnico con resumen por familia, suertes, cronología, seguimiento por etapa y evidencias (antes/después).
  - Ficha de suerte, Gestión (reemplaza a Bitácora y Seguimiento; rutas anteriores redirigidas) y Evidencias.
  - Familias de hallazgo con color propio, avance Observado → Recomendado → En ejecución → Verificado e iconos propios.
  - Foto etiquetada con pie documental bajo la imagen y ficha de seguimiento técnico sin recortes.
  - Informes con evidencias de la visita y del seguimiento, avance y recomendaciones por hallazgo, y fotos completas.
  - Ubicación de foto: ventana de 30 s; posición aproximada rotulada si hubo movimiento o baja precisión.
  - Visitas retrospectivas: sin atributos actuales y con la fecha de la visita; corrige el registro desde una visita
    retrospectiva, que creaba el hallazgo en una visita de hoy.
- **Release Gate.** Se retiró `docs/evidencias-visitas-v11/muestra-visitas.xlsx`, que bloqueaba el control de artefactos;
  el control no cambió. Se agregó `tools/release-gate-local.sh`.
- Detalle: `docs/VISITAS_V12_IDENTIDAD.md`.

### Visitas de Campo 1.1.0 (misma candidata)


- **Visitas 1.1.0 (rediseño integral).**
  - Mapa operativo y detección automática de finca y suerte por GPS, como asistencia y nunca como restricción.
  - Registro rápido de un toque con detalles técnicos opcionales, bitácora y catálogo de 20 categorías.
  - Etapa fenológica probable por edad.
  - Fotos con GPS asociado y procedencia, galería y visor, etiquetado institucional y tarjeta de hallazgo.
  - Expediente del productor, seguimiento con evidencias, informes, Excel y GeoJSON.
  - Autoguardado robusto, concurrencia entre pestañas y restauración multi-ZIP verificable.
- **Shell.**
  - El Maestro Central lee la generación local SIAGRI: se resuelve `local-incompatible`.
  - El control de actualización también funciona en Visitas instalada; esto corrige un bloqueo de la actualización con
    Visitas abierta.
- Detalle: `docs/VISITAS_V11_REDISENO.md`.

### Primera etapa de la candidata (MC01 + VC01 1.0.0)

- **Maestro Central:**
  - Contrato de lectura en el núcleo (`core/shared-data/maestro-central.js`), con la política vigente de fuentes.
  - Diagnóstico de solo lectura en el Centro Maestro.
  - La actualización SIAGRI del Centro Maestro se aplica en una sola transacción, con la generación anterior archivada.
- **Visitas de Campo Productores de Caña 1.0.0** (local-first):
  - Registro de visitas con Maestro, GPS, polígonos, fotos originales, seguimiento inicial, respaldo ZIP y restauración
    verificable.
  - Acceso directo e instalación con manifiesto propio sobre el SW raíz.
- **SW:** una navegación directa a Visitas prepara su bundle verificado en lugar de devolver 503.
- Sin cambios en Producción V1.8.3, el Estimador TCH 2.8.1, la generación 1102 ni SIAGRI.
- Detalle: `docs/MC01_VC01_IMPLEMENTACION.md`.

## [1.6.2] / Producción [V1.8.3] — 28-nov-2026 · publicada (`main` `fbdb2b7`, PR #73) · Maestro de Suertes y exportadores
- Publicación única de la cadena #73 → #76 → #77, con #74 integrado en la candidata. Datos: generación `2026.11.22-aforo.1102`, con aforo oficial 12-Oct-2026 y consolidado 22-Nov-2026. Sin cambios en SIAGRI, en fórmulas agronómicas ni en otros módulos; solo cambian las cadenas de versión del shell.
- UX14 (PR #76): Análisis por Zona, con Cronológico e Histórico por tipo de riego original y exportadores de Zona.
- UX15 (PR #77): cierre del Maestro de Suertes con selector unificado, Zonas, Estimados Z26/27 en Consultas y Análisis.
- Exportadores PDF/PNG (R1 a R3-3, PR #77):
  - Motor vectorial único: jsPDF, Inter incrustada y PNG de alta resolución, también sin conexión.
  - Norma editorial permanente (`docs/ESTANDAR_EDITORIAL_INFORMES.md`) y nombres de archivo DD-MMM-AAAA.
  - Nueve informes: Cronológico e Histórico de Finca y de Suerte, Cronológico múltiple, Histórico multifinca ejecutivo y completo, y Cronológico e Histórico de Zona.
  - Mapa vectorial del ámbito del informe, con tarjetas de fincas y bloques «Histórico completo / Zafras seleccionadas».
  - Líneas TCH y KATM histórico con los valores del motor oficial.
- Previews HTTPS automatizadas (PR #74): workflow «CASUR Preview Deploy» en Cloudflare Pages, sin publicar producción.

### Contenido de 1.6.2 previo a la integración (UX13 y Plan Z26/27)
- PATCH de presentación del Maestro de Suertes: Cronológico General y de finca comparten un único renderer con pestañas Distribución, Estimados Z26/27 y Suertes, selector «Agrupar por» y tablas compactas con TOTAL.
- N.º de cortes en orden agronómico fijo (Plantilla → 2.º corte → 3–4 → 5–6 → 7+). Semilla muestra su área y suertes reales; su estimado de molienda se presenta como «No aplica» (no N/D). Molienda sin estimado se distingue.
- «Composición de la finca» concisa en lugar de «Detalle complementario»/«Composición y metodología»; acciones Mapa/Histórico compactas y un único «Exportar» (PDF/PNG existentes). Buscador `#cronoQ` arriba en todas las vistas; el SELECT de finca se conserva como control interno.
- Revisión #5986548357: corrige el cierre de sugerencias de `#cronoQ` al escribir justo después de abrir una finca (temporizador de blur con identidad), banda móvil sin metadatos huérfanos, sin nota de semilla duplicada en Destino y «Otros datos de finca» fuera de la composición.
- Plan de Cosecha Z26/27 (Issue #67): generación de datos `2026.11.22-aforo.1102` desde AFORO_26-27 conciliada con el consolidado autorizado (0 diferencias en 1,053 identidades); BE/BF, AD/AE oficiales, AF/AG como escenario optimista plegado, KPI «Fecha para cosecha 26/27» y ajustes autorizados trazables. Detalle y reversión: `docs/PLAN_COSECHA_Z2627.md`.
- UX13 Etapa C (Issue #65): Histórico con cabecera compacta y un solo Exportar, Mapa tras el gráfico, KPI «Área por zafra» y «Edad» de altura uniforme, «Otros indicadores» plegable y sin textos metodológicos; Cronológico de finca con Riego/Tipo de suelo aunque haya una categoría y Estimados sin cifras repetidas; Zona con 4 KPI rectores, repintado al cambiar la generación y sin recortes. Cifras y PNG idénticos a B. QA: `tools/qa-maestro-ux13-c.cjs`.
- UX13 Etapa B (Issue #63, PR apilado): Histórico de finca/suerte con período compacto, KPI TCH/KATM/Área/Edad primero, «Comparar TCH» plegable, hero con un único Exportar y Mapa; ficha de suerte con detalle de zafra (Área, TCH, KATM, t, edad) por toque/teclado, sin «Ampliar» ni textos de auditoría. Cifras y PNG idénticos a la Etapa A. QA: `tools/qa-maestro-ux13-b.cjs`.
- Sin cambios en motores, fórmulas, datos oficiales, GIS, generadores PDF/PNG ni Service Worker (solo APP_VERSION/RELEASE_ID derivados). QA: `tools/qa-maestro-ux13-a.cjs`.

## [1.6.1] — publicada (`main` `71d5e0b`, PR #60) · hotfix recuperación PWA (Issue #59)
- PATCH del shell: la instalación de una versión nueva ya no se bloquea si falta la instantánea de la anterior; se rechazan downgrades y se conserva todo dato y caché.
- Si falta el manifiesto local de la release instalada se recupera solo desde la misma release verificada (SHA-256) o se muestra una pantalla de reparación con Reparar, Reintentar y Re-registrar, en lugar de un 503 plano.
- Sin borrado de cachés, localStorage ni IndexedDB; sin `skipWaiting` adicional. Módulos, datos, GIS e iconos sin cambios. Detalle: `docs/PWA_RECOVERY_161.md`.

## [1.6.0] — 18-nov-2026 · Rediseño «Petróleo · Pizarra»
- Sistema de diseño único: azul petróleo, pizarra, gris y blanco; tipografía Inter local.
- Shell en tema claro con barra lateral en escritorio, Inicio agrupado por uso y ruta en la barra de módulo.
- Módulos recoloreados con `tools/retheme-petroleo.mjs`; capa común `shared/styles/module-theme.css`.
- Integración de la iconografía final por módulo y mejora táctil del buscador Histórico móvil; sin cambios agronómicos, datos oficiales, importadores ni algoritmos de Service Worker. Actualización PWA coordinada con versión 1.6.0. Detalle: `docs/REDISENO_PETROLEO.md`.

## [1.4.0] / Producción [V1.6.0] — pendiente de publicación · Maestro Etapa A
- MINOR: importación de inventarios/aforos por encabezados y contenido, sin nombre de hoja obligatorio; elección y mapeo de candidatos ambiguos.
- Previsualización, conciliación y aprobación explícita; transacción de Producción/Maestro Central con respaldo, archivo de generaciones y recuperación offline. Ausencias conservan identidad, sin imputar bajas definitivas.
- Inventario, área activa, molienda, ejecutado y estimado separados. Contrato de plan por líneas/fracciones y procedencia por campo. Conflictos y rangos de total incompletos se advierten; datos originales no se corrigen automáticamente.
- Se conserva PWA 1.3.6 (sin aviso falso al iniciar), fórmulas históricas y exportadores. Solo APP_VERSION del SW cambia; no se sustituyen SIAGRI/GEO ni se incluyen Excel originales.
- Alcance y resultados: `docs/IMPORTACION_OPERATIVA_ETAPA_A.md` y `docs/QA_IMPORTACION_ETAPA_A.md`.

## [1.3.6] — pendiente de publicación · notificación de actualización
- PATCH del shell: al abrir o finalizar una actualización no se muestra confirmación automática. Las cachés anteriores no se interpretan como una actualización reciente.
- El aviso se ofrece exclusivamente para un SW distinto del controlador instalado, en espera y con recursos preparados. Se conservan Más tarde, checkpoint multiventana, hashes y una recarga segura.
- Se retira únicamente el marcador de sesión de confirmación. Sin borrado de cachés, IDB, GEO, LKG o datos. Producción conserva V1.5.1 y su instantánea de liberación original.

## [1.3.5] / Producción [V1.5.1] — pendiente de publicación
- PATCH compatible: aviso real de versión preparada, Actualizar ahora/Más tarde y checkpoint multiventana antes de activar. Instalación incompleta no sustituye al SW activo.
- Generación de código local verificada por SHA-256; conservación de IndexedDB, LKG, GEO y recursos offline. La transición desde 1.3.4 requiere guardar y cerrar ventanas antiguas; no se promete consentimiento retroactivo.
- Cronológico muestra la fecha del dataset efectivo, valida calendario y distingue publicación/generación/importación. Novedades conserva V1.5.0/1.3.4 como instantáneas.
- Política SemVer y control CI de cambios por módulo; sincronización de metadatos derivados. TCH y otros módulos, datos y fórmulas sin cambios.
- Procedimiento y limitaciones: `docs/VERSIONADO_Y_ACTUALIZACIONES.md`.

## [1.3.4] — pendiente de publicación · identificación de versiones
- Por decisión del responsable, el módulo completo Cronológico e Histórico adopta V1.5.0 como nueva línea unificada de versiones (package 1.5.0). Sucede a VF54.8 e integra la funcionalidad Histórico multifinca V2.9. No es una regresión de código ni una migración de datos; App Maestra conserva 1.3.4.
- Mantenimiento de PWA para renovar la generación del shell y distribuir los metadatos locales y Novedades de Producción. Se incrementa App de 1.3.3 a 1.3.4 por cambio de código precacheado; no es una actualización SIAGRI.
- Producción se identifica como V1.5.0, Histórico multifinca permanece V2.9 y TCH 2.8.0. GEO, LKG e IndexedDB conservan sus generaciones y almacenamiento.
- Encabezado compacto con versiones; diálogo accesible de novedades offline. Sin cambios productivos ni exportadores.
- La fecha de publicación se añadirá a los metadatos al publicar; no se presenta una fecha de desarrollo como fecha de liberación.

## [1.3.2] — 2026-10-20 · área histórica y Km vigente de finca
- Histórico muestra área cosechada por zafra o promedio multizafra, con hectáreas-zafra acumuladas como dato secundario.
- Cronológico e Histórico comparten el ponderado de `Km` oficial SIAGRI por área vigente de las suertes de la finca; en Histórico es una referencia actual, independiente de las zafras seleccionadas.
- La cobertura parcial de Km se declara explícitamente y las suertes solo históricas no reducen la cobertura vigente.
- Se renueva la generación de caché del shell; GEO r2, LKG de Producción e IndexedDB se conservan. Maestro VF54.8 y TCH 2.8.0 no cambian.

## [1.3.1] — 2026-10-13 · actualización de caché GEO/Producción
- La App Maestra renueva el shell para distribuir los cambios de identificación de Suerte/CodSuerte en Producción y la etiqueta contextual del visor GEO.
- El visor GEO compartido permanece incluido en el shell offline; GEO r2, la caché LKG de Producción e IndexedDB conservan su almacenamiento independiente.
- Maestro de Suertes permanece VF54.8, TCH permanece 2.8.0 y los datasets oficiales no cambian.

## [1.3.0] / TCH [2.8.0] — 2026-10-11 · GEO-2A + GEO-2B
- TCH presenta el polígono de la suerte, sus vecinas y los puntos GPS P01–Pxx en un mapa reutilizado de GEO.
- Cada punto muestra coordenada seleccionable/copiable, precisión y hora de captura. La captura automática es optativa y se intenta una sola vez al comenzar cada punto.
- Si GEO no está disponible, el mapa conserva los marcadores y encuadra sus coordenadas. El borrador y los registros guardados conservan el GPS por punto.
- GEO-2B distingue Dentro, Fuera, Revisar y Sin GPS en formulario y mapa, sin validar retroactivamente coordenadas históricas sin evidencia.
- Una recaptura rechazada permanece separada del GPS aceptado. La edición posterior reutiliza el GPS validado intacto, incluso sin conexión, sin recaptura automática.
- El shell y su caché pasan a v1.3.0; Maestro de Suertes permanece VF54.8 y la generación GEO r2 no cambia.

## [1.2.0] / Producción [VF54.8] — 2026-10-11 · GEO-1 integrado
- El Shape oficial `Maestro_26_27_2472026_QGIS_SHP.zip` se transforma mediante un pipeline
  reproducible en GeoJSON mínimo por zona, unido exclusivamente por `CodSuerte`/`lotId`.
- Producción incorpora mapas automáticos en Cronológico e Histórico, con geometrías exactas
  por `CodSuerte`, contexto completo de finca, selección de suertes y coordenadas.
- El visor ofrece mapa híbrido, tarjetas cronológicas operativas y tarjetas históricas con KPI
  ponderados; conserva KATM de última zafra e histórico, panel contraíble y navegación contextual.
- Se puede exportar PNG de finca y suerte. GEO funciona offline y persiste generaciones GEO
  completas de forma independiente a los datos productivos.
- La App Maestra mantiene versión visible v1.2.0 y Maestro de Suertes VF54.8 en Centro Maestro.
- El Service Worker prepara automáticamente manifest y cuatro zonas en una caché geográfica
  independiente de datos SIAGRI y de `PROD_LKG_CACHE`; offline conserva polígonos y controles.
- Se documentan trazabilidad, cobertura, reparación `make_valid`, límites de responsabilidad y
  el contrato que reutilizará TCH en GEO-2, sin integrar aún puntos P01–Pxx.

## [1.1.0] — 2026-10-10 · versionado y atajo contextual TCH → Maestro
- La versión visible y técnica de la App Maestra queda sincronizada en `versions.js`, `sw.js` e
  `index.html`; el Service Worker usa `casur_master_shell_v1.1.0` y `casur_master_data_v1.1.0`.
- `core/navigation/module-checkpoint.js` forma parte explícita del precache mínimo del shell.
- TCH expone de forma segura la identidad de la suerte que la interfaz está mostrando y el
  selector ofrece, solo entonces, la acción opcional `Ver Suerte <lotId>` en Maestro.
- La acción contextual espera el checkpoint aprobado, abre Producción y consume una sola vez el
  contexto en memoria después de cargar el iframe; la acción principal de Maestro sigue abriendo
  el módulo normalmente.
- Producción reutiliza la ficha canónica `LOTE::lotId` y `renderEntity`, sin duplicar cálculos ni
  modificar el motor histórico, datos o persistencia.

## [Sin publicar] — Sprint 3A · cambiador rápido de módulos
- La barra superior de un módulo permite abrir un selector construido exclusivamente desde `registry.homeModules()`.
- En móvil se presenta como bottom sheet con safe-area; desde tablet, como popover compacto anclado a la barra.
- El cambio navega directamente a `#/modulo/:id`, conserva un solo iframe activo y mantiene intactos Volver y Recargar.
- El módulo actual se marca y seleccionarlo nuevamente no recarga su iframe.
- Se añadieron controles de teclado, Escape, foco, backdrop y estados informativos de conectividad.
- Antes de cambiar, volver o recargar, el shell espera hasta 2 segundos el checkpoint same-origin v1 del módulo activo; TCH confirma el borrador sólo después de persistirlo en IndexedDB.
- Un fallo, excepción o timeout cancela la navegación y conserva el iframe; los módulos sin bridge mantienen la navegación inmediata.
- Back/Forward y cambios directos del hash pasan por el mismo checkpoint; el shell conserva la ruta realmente montada, evita checkpoints concurrentes y restaura el hash sin crear historial si la protección falla.

## [1.0.0] — 2026-09-06 · Fase 6: Riegos Ejecutados (integración real, Vite/React/Supabase)
### Integración
- Integrada la app real vigente `MonTeALTOC7/Riego_Ejecutado_Productor_casur`
  (origin/main, ya al día) en `modules/riego/` (copia; repo fuente sin tocar).
  Distribución Vite ya compilada (no se recompila desde cero, conforme a
  "no reescribir la app / no recompilar si la publicada funciona").
- **Bundle activo identificado sin adivinar**: `index.html` referencia
  exactamente `./assets/index-Cw6wzs3D.js` + `./assets/index-B0LwgFY-.css`.
  El repo trae además 8 archivos JS/CSS con hash de builds anteriores,
  huérfanos (0 referencias desde el bundle activo) — se conservaron sin
  tocar (copia íntegra, sin curar), consistente con el resto de fases.
- **Diff verbatim confirmado contra el repo fuente**: la única diferencia en
  todo el árbol de archivos es la ausencia de `sw.js` y `manifest.webmanifest`
  (eliminados a propósito); dentro del bundle JS activo, únicamente 2 líneas
  cambiaron (registro de SW y no-renderizado del banner de instalación,
  detalladas abajo); `index.html` solo tiene el link a manifest comentado.
  Cero cambios en lógica de negocio, cálculo de ICH, agrupación de eventos,
  Supabase, ni en ningún otro archivo.
- `sw.js` y `manifest.webmanifest` propios eliminados de la copia. El SW
  standalone borraba TODAS las cachés distintas de `casur-riego-v6-2026-08-20`
  en su `activate` — crítico neutralizarlo antes de que pudiera registrarse
  dentro de la App Maestra (habría borrado shell, LKG de Producción, TCH,
  Insumos).
- Registro de SW neutralizado quirúrgicamente en el bundle minificado:
  `navigator.serviceWorker.register("./sw.js",...)` → no-op, dentro del
  mismo `window.addEventListener("load",...)`. Verificado `node --check`
  tras la edición.
- Banner/CTA de instalación standalone eliminado sin dejar código muerto
  peligroso: el banner es un componente React autocontenido (`kI`, con sus
  propios `useState`/`useEffect`, listeners `beforeinstallprompt`/
  `appinstalled` y UI) insertado una única vez en el árbol via `m.jsx(kI,{})`;
  se reemplazó esa única invocación por `null` — el componente queda
  definido pero nunca se monta, por lo que ninguno de sus `useEffect` llega
  a ejecutarse (cero listeners de instalación activos).
- `core/module-registry/registry.js`: ya tenía correctamente anticipado
  `usesSupabase: true` y el namespace `supabase:fbatjsbdybliradxjhdm` desde
  la auditoría de Fase 0 (confirmado que el project ref real del bundle
  coincide exactamente); solo faltaba activar el módulo.
- `core/versions/versions.js`: estado `riego` → "integrado · fuente/backend
  Supabase propios".
### Datos: qué archivo consume la app (determinado, no adivinado)
- El repo trae DOS `bootstrap.json`: uno en la raíz (obsoleto, masterRows
  1112/irrigationRows 28439, cutoff 2026-08-19/07-27 — **no es el que la
  app usa**) y otro en `data/bootstrap.json`. Se confirmó mediante búsqueda
  literal en el bundle compilado (`"./data/bootstrap.json"`) que la app
  consume EXCLUSIVAMENTE `data/bootstrap.json`.
- `data/bootstrap.json` integrado: masterRows=1053, irrigationRows=28897,
  irrigationCutoff=2026-08-24, masterCutoff=2026-08-24 — **coincide
  exactamente** con el baseline de referencia (no hubo drift como en Fase 5).
### Service Worker maestro — estrategia de datos
- `sw.js` (raíz): `/modules/riego/data/**` agregado a la MISMA regla
  network-first genérica ya usada para `/master/data/` y
  `/modules/insumos/data/**` — política explícitamente separada del sistema
  de generaciones atómicas (LKG) de Producción, que permanece intacto y sin
  cambios (regresión repetida y verde).
- Las peticiones a Supabase (`*.supabase.co`) ya pasaban de largo sin caché
  por una regla de passthrough por origen preexistente en `sw.js` (Fase 1),
  confirmada aquí como suficiente y correcta para Riego sin necesidad de
  cambios adicionales.
### Reglas de negocio — verificadas SIN modificar (verbatim, ver diff arriba)
- Vista ejecutiva/Resumen prioriza Productores (`effectiveActive`, exclusión
  de zonas no-Productores de los KPI de portada).
- Pansaco (`farmCode==="993"`), Claudio Reyes (`farmCode==="25"`) y Alfredo
  Siezar (`farmCode==="561"`) confirmados presentes verbatim como hacienda
  prioritaria en la vista ejecutiva.
- Exclusión Sucuya por nombre (`RI=["sucuya"]`) confirmada presente.
- Suertes inactivadas (`active:!f`, con nota `"Suerte inactivada
  posteriormente"`) confirmadas presentes — no se reactivan.
### Pruebas — LIMITACIÓN DE ENTORNO documentada honestamente
- **jsdom no ejecuta scripts `type="module"`** (confirmado con una prueba
  trivial aislada: ni un `console.log` dentro de un módulo se ejecuta) —
  limitación conocida y documentada de jsdom, no implementa el loader de
  módulos ES. Por tratarse de una SPA React/Vite (a diferencia de
  Producción/TCH/Insumos/Convertidor, que son scripts clásicos), **no fue
  posible ejercitar funcionalmente la UI de Riego en este entorno**.
- Verificación aplicada en su lugar: estática y exhaustiva — diff verbatim
  completo, `node --check` sobre el bundle editado, resolución de todos los
  assets referenciados (incluida la importación dinámica de
  `html2canvas.esm-*.js`), confirmación literal de las reglas de negocio
  citadas arriba, y confirmación del project ref de Supabase.
- Smoke breve de regresión del resto de la App Maestra (Node/jsdom):
  Administrador SIAGRI, TCH y Maestro de Suertes abren sin error; Producción
  conserva `2026.09.01-2627.1`/1053 suertes; Insumos sigue funcionando (16/16
  aserciones de Fase 5 repetidas); un solo `sw.js` y un solo
  `manifest.webmanifest` en toda la App Maestra.
- **Pendiente real**: toda prueba funcional de Riego (Resumen ejecutivo,
  Productores, filtros, avance, exportaciones, formularios, sincronización
  Supabase, offline, responsive Android/PC, ausencia de scroll horizontal)
  requiere navegador/dispositivo real — no verificable en este entorno.
### No hecho todavía (a propósito, per alcance de Fase 6)
Maestro Central → Riego, nuevo backend, nueva autenticación, cambios en
Supabase/RLS, integración con Inventario, actualización masiva de
Histórico. **Riego conserva su fuente/backend Supabase propios; la
centralización será una fase posterior** (no iniciada).

## [1.0.0] — 2026-09-06 · Fase 5: Insumos Entregados Productores (integración real)
### Integración
- Integrada la app real vigente `MonTeALTOC7/Insumos_Entregados_PC` (origin/main,
  actualizada) en `modules/insumos/` (copia; repositorio fuente sin tocar).
- **Diff verbatim confirmado**: los ÚNICOS cambios respecto al repo fuente son
  (1) registro de SW propio comentado, (2) lógica+HTML de instalación standalone
  eliminados por completo, (3) link a manifest propio comentado, (4) `<script src>`
  de SheetJS apuntando al vendor local. **Cero cambios** en `openDB`/`idbGet`/
  `idbSet`/`loadData`/`processSiagri`/render/exportación/reglas de negocio.
- `sw.js` y `manifest.webmanifest` propios eliminados de la copia.
- Instalación standalone **eliminada por completo** (no solo oculta): dejar el
  HTML fuera pero el JS activo habría roto el arranque
  (`$('#installBtn').addEventListener` sobre un elemento inexistente).
- **SheetJS 0.18.5 exacto** (no la v0.20.3 ya presente en otros módulos)
  obtenido vía `npm install xlsx@0.18.5` y vendorizado en
  `modules/insumos/vendor/xlsx.full.min.js`; confirma offline sin CDN.
- `core/module-registry/registry.js`: `insumos` → versión `1.0`, ruta ya
  apuntaba correctamente a `modules/insumos/index.html`.
- `core/versions/versions.js`: estado `insumos` → "integrado · fuente/Maestro
  propios (conexión al Maestro Central en Fase 5.1)".
- `sw.js`: agregada `/modules/insumos/data/**` a la regla network-first
  genérica (misma política que `/master/data/`), **explícitamente separada**
  del sistema de generaciones atómicas (LKG) de Producción — NO se aplicó
  LKG a Insumos en esta fase; el gate `PROD_DATA_RE` de Producción permanece
  intacto y sin cambios de comportamiento (regresión 4.4.4 repetida y verde).
### Baseline de datos confirmado
- `modules/insumos/data/bootstrap.json` es **idéntico byte a byte** (mismo
  MD5) al `data/bootstrap.json` del repositorio fuente actual. Los conteos
  reales (3462 eventos / 9201 productos / 1053 Maestro / 212 AAM) provienen
  del dataset publicado vigente, no de una alteración de la integración. Las
  cifras 3350/8879 mencionadas como baseline eran de una versión anterior
  del dataset fuente — **no se "corrigieron"**, se documenta la diferencia.
### Reglas de negocio verificadas (Node/jsdom, con `processSiagri()` real sin modificar)
- **Mezcla** (caso documentado en `REGLAS_NEGOCIO.md`, Documento 52587, Hac
  15, Sue 01, Labor CMC, 4 productos): área evento = 4.78, área-producto
  (indicador técnico) = 19.12, cada producto cubre el área completa (nunca
  dividida ni sumada como superficie física).
- **Sucuya** (Cod 16): 0 eventos en el resultado, filas excluidas contadas.
- **AAM** (Madurante aéreo, Labor=AAM): marcado `es_madurante_aereo=true`,
  no contamina otros eventos/productos, separado como módulo propio.
- 18/18 aserciones verdes sobre datos de prueba sintéticos que reproducen
  exactamente el ejemplo documentado por el propio repositorio fuente.
### Persistencia (IndexedDB) — diagnóstico y verificación
- El primer intento de prueba automatizada reportó `STATE` indefinido; se
  diagnosticó (no se asumió) que la causa es una **limitación del arnés de
  prueba**, no de la app: declaraciones `const`/`let` de nivel superior en
  un `<script>` clásico NO se reflejan como propiedades de `window` (solo
  `var`/`function` sí) — comportamiento estándar de ECMAScript, no un bug.
  `openDB`/`idbGet`/`idbSet`/`loadData`/`processSiagri` SON `function` y sí
  quedan expuestas, por lo que se verificó todo a través de ellas.
- Corregido además un segundo error del arnés: `fake-indexeddb` v6 expone la
  instancia real en `.indexedDB` (no el módulo completo) — una vez corregido,
  **13/13 aserciones verdes**: roundtrip real de las 4 keys (`bootstrap`,
  `bootstrap_local`, `reviews`, `overrides`) en la base `insumos_casur_db`
  store `kv`; carga online persiste bootstrap y refleja `meta.version` en el
  DOM (`#syncTxt`); recarga offline usa el último bootstrap válido de IDB sin
  error; `bootstrap_local` con `generated_at` más reciente gana correctamente.
- **NO se modificó** `openDB`/`idbGet`/`idbSet`/`loadData` — no se demostró
  ningún fallo real de la app, solo del arnés de prueba.
- Pendiente: validación E2E de persistencia en navegador/dispositivo real
  (Cache Storage y IndexedDB reales, ciclo completo de instalación/cierre/
  reapertura de la PWA).
### Pruebas funcionales de UI (Node/jsdom, app real sin mocks de lógica)
- Resumen: KPIs "Insumos" y "Madurante aéreo" presentes (drill-down).
- Explorar: filtros presentes y funcionales.
- Insumos: barras de producto renderizadas.
- Productores: filtros presentes.
- Madurante: **no es pestaña de navegación en la app real** (confirmado en
  el array `NAV` de `app.js`, solo 5 entradas) — se accede vía el drill-down
  del KPI "Madurante aéreo" en Resumen; verificado que el drawer abre con
  contenido correcto por esa ruta real.
- Admin: barrera de contraseña e input presentes (sin exponer ni probar la
  clave real en ningún test ni documento).
- Corregido un error de metodología del primer intento (referencias a
  botones de navegación cacheadas antes de que `render()` reemplazara el
  DOM del nav vía `innerHTML` — patrón válido de la app); tras re-consultar
  el DOM en cada paso, 16/16 aserciones verdes, sin errores reales (el único
  "error" era `window.scrollTo` no implementado en jsdom, filtrado como
  limitación conocida del entorno, no de la app).
### Regresión App Maestra (smoke breve, sin repetir la batería completa de Fase 4)
- Administrador SIAGRI, Estimador TCH y Maestro de Suertes abren sin errores
  reales (Node/jsdom); Producción conserva su versión de datos vigente
  (`2026.09.01-2627.1`, 1053 suertes) sin alteración.
- Un solo `sw.js`, un solo `manifest.webmanifest` en toda la App Maestra.
- Ningún CTA de instalación activo dentro de Insumos (confirmado por diff).
### No hecho todavía (a propósito, per alcance de Fase 5)
Maestro Central compartido, sincronización Producción↔Insumos, Supabase,
backend, token de GitHub, nuevo formato de bootstrap, reescritura del motor
de eventos, cambio de reglas de negocio, actualización masiva de Histórico.
**Insumos conserva por ahora su fuente operativa y su Maestro propios; la
conexión al Maestro Central será Fase 5.1** (no iniciada).

## [1.0.0] — 2026-09-05 · Hotfix 4.4.4: mutex real, migración agrupada, activación sin botón
### Problemas cerrados de 4.4.3 (revisión independiente)
1. `resolveGeneration()` usaba una ventana de coalescencia de **4 segundos**:
   si la primera resolución seguía en vuelo pasado ese tiempo, una segunda
   podía arrancar en paralelo. Se reprodujo: 09.07 se activaba primero y una
   resolución lenta de 09.06 (que había capturado el `activeVersion` previo
   al inicio) terminaba después y **retrocedía** `active` a 09.06.
2. La migración elegía el "mejor" candidato de `version`, `cronologico` e
   `historico` **por separado**. Una publicación parcial (p.ej. solo
   `version.json` de 09.06, sin su cronológico/histórico) ganaba esa
   comparación aislada y hacía perder una generación 09.05 completa y
   recuperable.
3. El SW nuevo no llamaba a `self.skipWaiting()` en `install`. La
   autoactivación (Hotfix 4.4.3) dependía de que el `app.js` YA actualizado
   enviara el mensaje `SKIP_WAITING`; un dispositivo todavía controlado por
   el `app.js` de 4.4.2 no lo hacía, y el SW nuevo se quedaba "esperando".
### Correcciones
- **Mutex real, sin caducidad** (`resolveGeneration`): `_pending` ahora se
  limpia ÚNICAMENTE en el `finally` de la propia resolución — nunca por
  tiempo. La función es síncrona hasta fijar `_pending` (sin `await` de por
  medio), así que el chequeo-y-registro es atómico frente al bucle de
  eventos: nunca hay dos `doResolveGeneration()` en vuelo a la vez, sin
  importar cuánto tarde la primera.
- **Segunda capa defensiva** (`promoteGenerationIfNewer`): justo antes de
  escribir el puntero `active`, se **relee** en ese instante y se **aborta**
  la promoción si la candidata no es estrictamente más nueva. La lectura y
  la escritura del puntero ocurren dentro de la misma resolución protegida
  por el mutex (misma exclusión mutua). Si la promoción es rechazada, se
  relee lo que haya quedado activo (`rereadActive`) en vez de servir la
  candidata descartada.
- **Migración agrupada por versión** (`tryMigrateLegacyBaseline`): los
  candidatos de `DATA_CACHE` y de las claves planas de 4.4.1/4.4.2 se
  agrupan por versión declarada; para cada versión (de más nueva a más
  vieja) se exige el **trío completo, válido y coherente**, y se usa la
  primera que califique. Una publicación parcial de una versión más nueva
  ya **no** hace perder una generación completa anterior recuperable.
- **`self.skipWaiting()` en `install`**, justo después de preparar el
  shell: el SW nuevo se activa automáticamente aunque el dispositivo siga
  controlado por un `app.js` de una fase anterior que no envíe el mensaje.
  `clients.claim()` (en `activate`) y el guard de una sola recarga en
  `controllerchange` (`app.js`) quedan intactos.
### Verificación — TODAS SIMULADAS (Node `vm` con el `sw.js` real; ninguna
prueba de navegador ni de dispositivo real en este hotfix)
- Resolución 09.06 lenta (>4 s) con una segunda solicitud a los 2 s: **una
  sola resolución de red** (3 fetches, no 6), ambas peticiones reciben el
  mismo resultado; una resolución posterior e independiente a 09.07 no
  retrocede jamás a 09.06.
- Ráfagas separadas por 5–6 s mientras la primera resolución (6 s) sigue
  pendiente: **una sola resolución efectiva**, todas las respuestas
  coinciden.
- Generación completa 09.05 + publicación parcial 09.06 en caché → migra
  **09.05** (ignora la parcial sin perder la completa).
- Generaciones completas 09.05 y 09.06 → migra **09.06** (la más nueva).
- `self.skipWaiting()` se invoca durante `install`, confirmado con un SW
  simulado "recién instalado" sin depender del `app.js`.
- Regresión completa de 4.4.3 repetida sobre el `sw.js` nuevo: downgrade,
  corrupción, incoherencia entre archivos, offline tras upgrade,
  concurrencia sin mezclar generaciones, fecha imposible/formato
  desconocido, y conservación de LKG + cachés ajenas en `activate` — **27
  aserciones, todas verdes**.
### No tocado
Administrador SIAGRI, builder de publicación, comparador de 15
modificaciones (Fase 4.3), Histórico como regla de negocio, TCH, branding,
otros módulos, los 6 archivos de datos reales (`modules/produccion/data/`
sigue en `2026.09.01-2627.1`, la publicación genuina de este entorno).

## [1.0.0] — 2026-09-05 · Hotfix 4.4.3: generaciones atómicas + migración segura + verificación real
### Problemas cerrados de 4.4.2
- `produccionDataGate()` promovía cada archivo por separado (podía servir
  `version.js` nuevo con `historico.js` antiguo).
- Con LKG vacía, ignoraba datos más recientes de `DATA_CACHE` (Fase 4.4) y
  aceptaba una publicación anterior del servidor como si fuera la primera.
- Actualizar los `.json` no actualizaba los `.js` usados al arrancar
  (podían quedar en versiones distintas offline).
- Sin LKG, una respuesta de red inválida pasaba tal cual al navegador.
- El comparador de versiones aceptaba fechas imposibles (p.ej. 30 de febrero).
- El toast de "actualizado" se mostraba sin comprobar la versión realmente
  cargada tras la recarga; `casurDataSynced:<version>` se escribía pero
  nunca se volvía a leer (sin guard real contra recargas repetidas).
### Rediseño: LKG por GENERACIÓN completa (sw.js)
- Nueva caché `casur_master_prod_lkg` organizada por generación:
  `gen/<version>/{version,cronologico,historico}.{json,js}` + un puntero
  `active` que solo se mueve cuando los 6 archivos de esa generación ya
  están escritos (transaccional: preparar todo → activar al final). Ante
  cualquier fallo de red/validación/persistencia, la generación anterior
  queda íntegra e intacta.
- Los `.js` se **generan desde el mismo JSON validado** (`window.CASUR_RELEASE`,
  `window.CASUR_REMOTE_CRONO`, `window.CASUR_REMOTE_HISTORICO`), garantizando
  coherencia total entre los 6 archivos por construcción — ya no se confía
  en/reenvía el `.js` publicado de forma independiente.
- `parseCasurDataVersion()` ahora valida **fecha real** (mes 1-12, día válido
  para ese mes vía `Date.UTC` + verificación de "rebote", año 2020–2100) y
  secuencia como entero seguro; formatos/fechas inválidas devuelven `null`
  y nunca se tratan como "más nuevo".
- `resolveGeneration()` coalesce ráfagas de peticiones casi simultáneas
  (~4 s) para no disparar 3 fetches de red por cada uno de los 6 archivos
  que Producción pide al arrancar, y para que todas usen la MISMA
  resolución (nunca mezclan generaciones).
- Migración seguraDesde 4.4.1/4.4.2: si no hay generación activa en el
  nuevo esquema, se buscan y validan publicaciones completas y coherentes
  en `DATA_CACHE` (network-first genérico de Fase 4.4) y en las claves
  planas antiguas de `casur_master_prod_lkg`; se usa la más reciente
  válida como línea base ANTES de aceptar la red. Nunca se borran esas
  cachés origen (no hace falta completarlo para conservarlas).
- Sin ninguna publicación válida recuperable (ni red ni LKG): la respuesta
  es un **fallo controlado (503)** — nunca se ejecutan datos inválidos.
### Módulo (casur-enhancements.js) y shell (app.js)
- `checkForDataUpdate()` simplificada: ya no revalida cronológico/histórico
  por su cuenta (esa validación vive ahora en el gate del SW); detecta si
  el SW resolvió una versión distinta, aplica un **guard real** contra
  recargas repetidas (`casurDataSynced:<version>` se escribe Y se consulta),
  y tras recargar **verifica que la versión cargada coincide con la
  esperada** antes de mostrar el toast de éxito o actualizar el marcador
  `casur_produccion_active_version` — nunca un toast falso.
- `prepareProduccionDataIfNewer()` (Home) simplificada a un único `fetch`
  que dispara la resolución completa en el SW; sincroniza el marcador local
  sin permitir jamás que retroceda.
- `parseCasurDataVersion()` con la misma validación de fecha real, duplicada
  en los 3 contextos (SW, módulo, shell) por ser un utilitario genérico de
  parseo, no lógica de negocio.
- `registerSW()` del shell activa automáticamente el Service Worker nuevo
  (`SKIP_WAITING`) sin exigir clic, y conserva la recarga única y sin
  bucles del shell al cambiar de controlador.
### Verificación — TODAS SIMULADAS (Node/jsdom con el código real vía `vm`;
no hay pruebas de navegador ni de dispositivo real en este hotfix)
- Migración desde `DATA_CACHE` (09.05) con LKG vacía y servidor en 09.01:
  conserva 09.05, también offline tras la migración.
- LKG activa en 09.05, "reinicio" (nuevo contexto SW, misma Cache Storage)
  con servidor inferior: los 6 archivos permanecen en 09.05, `.js`/`.json`
  coherentes.
- Publicación parcial (histórico 404), archivo corrupto (JSON inválido) y
  versiones incoherentes entre los 3 archivos: en los tres casos, **ninguna
  activación parcial** — se conserva la generación anterior íntegra.
- Actualización desde Home a 09.06 y pérdida de red antes de abrir
  Producción: los 6 archivos y el runtime usan 09.06, disponible offline.
- Ráfaga de 6 solicitudes concurrentes (como al arrancar Producción): todas
  resuelven la MISMA generación, sin mezclar ni retroceder.
- Fecha imposible (`2026.02.30`) y formato de versión desconocido: ambos
  rechazados, se conserva la versión activa.
- Versión cargada distinta de la esperada tras una recarga: sin toast
  falso, sin recarga repetida para el mismo intento.
- Activación del SW (`activate`): la LKG y una caché ajena (de otro módulo)
  sobreviven; solo se borra una caché maestra vieja fuera de la allowlist.
### Datos reales
- El ZIP sigue trayendo la publicación real vigente en este entorno,
  `2026.09.01-2627.1` (1053 suertes / 11598 filas de histórico). **No existe
  en este entorno ningún dataset auténtico `2026.09.05-siagri.1055`** — todas
  las referencias a esa versión en este hotfix son fixtures sintéticos de
  prueba (construidos a partir de copias del dataset real con un campo de
  versión distinto), usados exclusivamente para validar la lógica del gate.
  No se fabricó ni se incluyó ningún archivo falso como si fuera real.
### No tocado
Administrador SIAGRI, builder de publicación, comparador de 15
modificaciones (Fase 4.3), Histórico como regla de negocio, TCH, branding,
otros módulos.

## [1.0.0] — 2026-09-05 · Hotfix 4.4.2: Last Known Good real (blindaje en el SW)
### Hueco cerrado de 4.4.1
- Producción carga `data/version.js`/`cronologico.js`/`historico.js` por
  `<script src>` ANTES de que corra cualquier JS de comparación de versiones,
  y el marcador `casur_produccion_active_version` se sobrescribía con lo que
  esos archivos trajeran. Si un ZIP de código publicaba por error datos viejos,
  el runtime los cargaba igual y el anti-downgrade de 4.4.1 nunca alcanzaba a
  actuar (comparaba "remoto" contra un "local" que ya era el dato viejo).
### Solución: Last Known Good (LKG) en el Service Worker
- Nueva caché **`casur_master_prod_lkg`** (Cache Storage), a propósito **sin
  sufijo de versión de app** y agregada a `OWNED`: sobrevive publicaciones de
  código y cierres/reaperturas de la PWA (persistente en disco, no en memoria).
- Nuevo gate `produccionDataGate()` en `sw.js`, exclusivo para los 6 archivos
  `modules/produccion/data/{version,cronologico,historico}.{json,js}`:
  1) obtiene la versión remota (parseando el JSON o el `window.X={...};`);
  2) la compara contra la LKG con el mismo comparador robusto (fecha manda,
     no lexicográfico) usado en Fase 4.4.1;
  3) **remota superior y válida** (JSON con forma esperada, Sucuya=0,
     registros>0) → se sirve y se **promueve** como nueva LKG;
  4) **igual** → se sirve la red normalmente, sin tocar la LKG;
  5) **remota anterior, inválida o de formato irreconocible** → se **rechaza
     por completo**: el navegador recibe la respuesta de la **LKG**, nunca la
     de la red. `window.CASUR_RELEASE`/`CRONO_DATA`/`APP_DATA` jamás llegan a
     verse expuestos al dato viejo — la protección actúa **desde el primer
     byte de la red**, no después de que el JS del módulo se ejecute.
- Sin LKG previa (primer arranque de un dispositivo): se acepta la red como
  línea base si es mínimamente válida.
### Verificación (Node, cargando el `sw.js` real vía `vm`, con Cache Storage
persistente entre "reaperturas" simuladas — sin navegador)
- **Escenario obligatorio**: LKG=`2026.09.05-siagri.1055` establecida →
  GitHub publica por error `2026.09.01-2627.1` → tras "cerrar/reabrir" (nuevo
  contexto de SW, misma Cache Storage) → **versión servida = 09.05**,
  **cronológico servido = 09.05**, **histórico servido = 09.05**, **0
  downgrade**, LKG intacta (3 entradas, sin sobrescribir), **0 llamadas de
  red de más (sin loop)**. Sin parpadeo por construcción: el contenido viejo
  nunca llega al navegador.
- **Upgrade posterior**: publicado `2026.09.06-siagri.2000` (superior) → se
  sirve la red, se **promueve como nueva LKG**, y estando luego **offline**
  se sigue sirviendo `09.06` (disponible offline).
### No tocado
Administrador SIAGRI, comparador de 15 modificaciones (Fase 4.3), builder de
publicación, Histórico como regla de negocio, TCH, branding, otros módulos.
El anti-downgrade a nivel de módulo/shell (Fase 4.4.1) queda intacto como
segunda capa de defensa (ya no debería activarse en la práctica, porque el
SW impide que el dato viejo llegue siquiera a cargarse).

## [1.0.0] — 2026-09-05 · Hotfix 4.4.1: blindaje anti-downgrade de datos de Producción
### Protección anti-downgrade (comparador robusto, no lexicográfico)
- Nuevo comparador `compareCasurDataVersions(a,b)` (duplicado como utilitario
  genérico en `modules/produccion/js/casur-enhancements.js` y en `app.js` del
  shell — no es lógica de negocio SIAGRI, solo parseo de versión): interpreta
  los esquemas vigentes `AAAA.MM.DD-tag.NNNN` (`2026.09.05-siagri.1055`,
  `2026.09.01-2627.1`), compara primero por **fecha** y luego por el número
  final como desempate. Formatos no reconocidos devuelven "desconocido" y
  **nunca** se tratan como más nuevos (evita downgrade por formatos raros).
- `checkForDataUpdate()` distingue explícitamente **remota más nueva** (actualiza),
  **igual** (no hace nada) y **remota anterior** (**NO descarga, NO aplica, NO
  recarga**; solo `console.warn` de diagnóstico discreto, sin alarmar al usuario
  ni tocar la UI). Antes se comparaba con `!==`, lo que hubiera aceptado
  cualquier versión "distinta", incluida una más vieja publicada por error.
### Sincronización desde Home (preparación temprana, sin exigir abrir el módulo)
- El shell (`boot()`) llama a `prepareProduccionDataIfNewer()` al abrir la App
  Maestra: consulta `modules/produccion/data/version.json` (no-store) contra
  un marcador same-origin `localStorage['casur_produccion_active_version']`
  (que el propio módulo escribe en cada arranque). Si la publicada es
  **realmente más nueva**, precalienta `cronologico.json`/`historico.json` en
  la caché de datos del SW (network-first) — sin abrir el iframe ni tocar
  `CRONO_DATA` (eso sigue aplicándolo únicamente el propio módulo al abrirse,
  sin reconstruir nada). Si es igual/anterior/desconocida, no descarga nada.
- Anti-polling: guard de sesión de 3 minutos entre consultas desde el shell;
  si no hay marcador de versión activa conocida, no compara a ciegas.
### Evitar regresión de datos al publicar el ZIP de código
- README documenta que `modules/produccion/data/` es contenido **versionado
  de forma independiente** del código (VF54.6) y qué hacer/no hacer al
  publicar. La protección runtime (arriba) ya impide que un `version.json`
  antiguo empaquetado por error llegue a aplicarse en dispositivos con datos
  más nuevos.
### Verificación
- Comparador: **Node 9/9** (incluye el caso real: fecha manda sobre el tag,
  mismo día por secuencia, formatos desconocidos, cruce de año).
- Escenario real ocurrido (jsdom): activa `2026.09.05-siagri.1055` vs
  publicado por error `2026.09.01-2627.1` → **0 reloads, 0 downgrade,
  `CRONO_DATA` permanece en la versión 09-05, sin tocar el pill** (sin
  parpadeo). Caso inverso: activa `2026.09.01-2627.1` vs publicado
  `2026.09.05-siagri.1055` → validado, recarga controlada solicitada,
  tras el ciclo normal `CRONO_DATA` refleja los datos nuevos, histórico
  preservado, y offline posterior conserva la versión ya sincronizada.
### No tocado
Administrador SIAGRI, builder de publicación, comparador de 15 modificaciones
(Fase 4.3), Histórico como regla de negocio, TCH, branding, otros módulos.

## [1.0.0] — 2026-09-05 · Fase 4.4: Sincronización automática real de datos publicados
### SW raíz (único archivo tocado a nivel de caché)
- `modules/produccion/data/**` pasa de stale-while-revalidate a **network-first**
  (misma caché de datos `DATA_CACHE`, allowlist ya cubierta), igual que
  `/master/data/`. Con internet prioriza siempre la versión publicada; sin
  internet usa la última copia válida cacheada. Ya no puede servir
  cronologico/historico/version antiguos durante o después de una recarga.
### Sincronización automática (sin botón del usuario)
- `checkForDataUpdate()` reescrita: consulta `data/version.json` (no-store);
  si la versión difiere, **descarga y valida** `cronologico.json` e
  `historico.json` (no-store) ANTES de aplicar nada: JSON válido, Cronológico
  con registros, Histórico con registros, versión coherente entre los 3
  archivos, y **Sucuya (Cod 16) = 0**. Solo si todo pasa, recarga
  **exclusivamente el iframe de Producción** (no la App Maestra) — con guard
  de sesión para no repetir ni entrar en bucle. Si falla cualquier validación
  o no hay red: conserva el dataset anterior intacto y muestra
  discretamente "Sincronización pendiente"; nunca deja `CRONO_DATA` a medias.
- Se comprueba al abrir el módulo, al volver a foreground (`focus`), al
  recuperar conexión (`online`) y cada 5 min; sin loops (early-return si la
  versión ya coincide).
- Toast discreto una sola vez tras aplicar: "✓ Maestro de Suertes actualizado
  · {versión}". Mientras hay internet y la actualización puede aplicarse
  automáticamente, ya NO queda un rótulo permanente de "Nueva versión …".
### Verificación (jsdom, con mocks de fetch — sin navegador)
- Caso real: local `2026.09.01-2627.1` → publicado `2026.09.05-siagri.1055`
  con una Hac-Sue modificada → validado → recarga controlada solicitada →
  **`window.CRONO_DATA` refleja el cambio real** (no solo IndexedDB) →
  Histórico preservado (11598) → offline posterior conserva la versión ya
  sincronizada.
- Fail-safe: sin red desde el inicio, cronológico corrupto (0 suertes), y
  versión incoherente entre archivos → en los 3 casos: **sin recarga**,
  dataset anterior **intacto**, pill "Sincronización pendiente".
### No tocado
Administrador SIAGRI, comparador (Fase 4.3), builder de publicación,
Histórico como regla de negocio, TCH, branding, instalación PWA, otros
módulos, adaptador y puente `siagri_last` de Fase 4.

## [1.0.0] — 2026-09-04 · Fase 4.3: Resumen previo con comparación completa
- El resumen de "Actualizar Maestro de Suertes" ahora compara el **mismo conjunto de
  variables que el Administrador SIAGRI** (COMPARISON_FIELDS: Área, Variedad, # de corte,
  F. Siembra, F. Ult. Cte, Destino, Tenencia, Tipo de riego, # de riegos, Zona, TCH Z25/26)
  más **Estado** y **TCH estimado**, con la misma semántica (fecha Y-M-D, número con
  tolerancia, texto normalizado). Muestra **Sin cambios** y un **desglose por variable**.
- `baselineReportRows()` recupera del cronológico publicado todas esas variables.
- Verificado (Node 11/11): baseline 1053; dataset con 14 cambios de # de riegos + 1 de
  F. Siembra → **0 nuevas, 0 inactivadas, 15 modificadas, 1038 sin cambios, área sin
  variación**, desglose {# de riegos: 14, F. Siembra: 1}; idéntico → 0 modificadas.
- Solo cambia el resumen/contador previo: bridge, aplicación, Histórico, Producción, SW,
  manifest, TCH, Convertidor y branding intactos.

## [1.0.0] — 2026-09-04 · Fase 4.1: Bridge real SIAGRI → builder Producción → CRONO_DATA
### Corrección (completa el último tramo de Fase 4)
- **Bridge real en la copia de Producción** (`window.CASUR_APPLY_REPORT_ROWS(payload)`):
  recibe filas REPORTE y las pasa por el pipeline REAL `extractRecords → buildCronoData →
  compareData`, reemplazando el Cronológico runtime (`window.CRONO_DATA`) y actualizando la
  versión de DATOS (`window.CASUR_RELEASE`). NO duplica reglas. NO toca el Histórico (`APP_DATA`).
- **Consumo automático del overlay**: al abrir/recargar `modules/produccion/`, si existe
  `casur_master_data/produccion_current` (expuesto como `window.CASUR_MASTER_OVERLAY`), se aplica
  por el bridge sin volver a seleccionar Excel. (El overlay ya no queda sin consumidor.)
- **Baseline de la primera actualización**: `window.CASUR_GET_CURRENT_REPORT_ROWS()` en Producción
  y, en el shell, `baselineReportRows()` toma como base los datos publicados de Producción
  (1053 suertes) cuando aún no hay `produccion_current` → ya no muestra "0 anteriores".
- **Alias `Cod`** añadido al mapa de Producción para reconocer la columna del Convertidor.
- **Instalación standalone de Producción eliminada**: `beforeinstallprompt`/`appinstalled`/
  `installApp` neutralizados; FAB y tarjeta ocultos. Solo instala "Negocios de Caña".
- **Paquete solo datos**: usa `dataForScope()` (=CRONO_DATA aplicado) + `appForScope()` (histórico
  intacto) + `CASUR_RELEASE` (nueva versión); los 6 archivos reflejan el nuevo Cronológico.
### Verificación (jsdom, builder REAL de Producción — sin navegador)
- Antes: `CRONO_DATA.global.suertes = 1053`. Baseline API = 1053.
- Aplicar payload REPORTE (headers del Convertidor) → **Después: CRONO_DATA refleja el cambio**
  (hac 999, área 33.33, suerte 01 = 11.11), versión de datos = `2026.09.09-siagri.test`.
- **Histórico intacto** (`APP_DATA` sin cambios; 1.34 MB). Paquete: `cronologico.json` contiene
  el cambio; `version.json` la nueva versión; `historico.json` preservado.
- Adaptador (Fase 4) sigue **15/15** en Node; Sucuya=0 (validado en adaptador y en `extractRecords`).

## [1.0.0] — 2026-09-04 · Fase 4: Maestro de Suertes / Producción (integración + adaptador)
### Integración de Producción
- Integrada la versión real **VF54.6** de `Cronologico_Historico_260726_CASUR_PROGRAMADOR`
  en `modules/produccion/` (copia; el repositorio fuente no se tocó). Monolito de ~11 MB
  (`index.html` 5.5 MB inline). Reemplaza el placeholder. Se ejecuta en su iframe aislado.
- Neutralizado en la copia: registro de Service Worker (`index.html`) y `<link rel="manifest">`;
  eliminados `sw.js` y `manifest.webmanifest`. Un solo SW raíz, una sola PWA.
- Datos preservados: `data/cronologico.js/json`, `data/historico.js/json`, `data/version.js/json`
  (contrato intacto: `CASUR_REMOTE_CRONO`, `CASUR_REMOTE_HISTORICO`, `CASUR_RELEASE`).
  Cronológico 1053, **histórico 11598 filas** (no se destruye). Versión **datos**
  `2026.09.01-2627.1` ≠ versión **código** VF54.6.
### Adaptador SIAGRI → Maestro de Suertes
- Nuevo `master/adapters/production-data-adapter.js`: toma el dataset YA validado del
  Convertidor y lo mapea al formato hoja **REPORTE** (el mismo puente que Producción usa
  para importar el Excel oficial), reutilizando el mapeo `toMasterRow` del Convertidor.
  NO reimplementa reglas de edad/estado/TCH/renovación/zonas/áreas/estadísticas.
- Validaciones antes de aplicar: **Sucuya (Cod 16) = 0**, llave `Hac-Sue` presente,
  duplicados de llave, integridad de campos críticos (Hacienda/Suerte/Área/Zona).
- Resumen antes de aplicar (no silencioso): registros anteriores/nuevos, nuevas suertes,
  modificadas, inactivadas, área anterior/nueva, Sucuya excluida, fecha, versión de datos.
- Nuevo `core/shared-data/master-store.js`: IndexedDB **`casur_master_data`** (no toca bases
  antiguas). El Convertidor publica su dataset validado (puente `siagri_last`, no invasivo).
  "Actualizar Maestro de Suertes" (Centro Maestro) corre el adaptador, muestra el resumen,
  y al confirmar guarda `produccion_current`. Producción expone un overlay no destructivo
  (`window.CASUR_MASTER_OVERLAY`) para ingerir esas filas por su propio builder.
- "Generar paquete datos GitHub": se genera con el propio Centro Maestro de Producción
  ("Paquete solo datos para GitHub"), que produce los 6 archivos (`cronologico.*`,
  `historico.*`, `version.*`) ya con los datos aplicados. Mecanismo de actualización remota
  por `data/version.json` preservado.
### UI Centro Maestro
- Nueva tarjeta "Maestro de datos · SIAGRI → Suertes" con estado (Maestro SIAGRI / Maestro de
  Suertes · datos) y acciones "Actualizar Maestro de Suertes" y "Generar paquete datos GitHub".
### Verificación
- Adaptador verificado en Node: **15/15** (mapeo REPORTE, Sucuya=0, duplicados, integridad,
  resumen prev/nuevas/modificadas/inactivadas/área, versión de datos distinta).
- Producción verificada estáticamente: manifest/SW inactivos, `data/*.js` cargan, estructura
  intacta, Sucuya excluida en el dataset publicado, histórico 11598 conservado.
- **Pendiente de validación en dispositivo** (por inestabilidad del entorno de pruebas y por
  requerir orquestación entre iframes): flujo completo en navegador Actualizar→aplicar→
  Producción consume overlay→generar paquete, y smoke E2E de Convertidor/TCH.

## [1.0.0] — 2026-09-04 · Fase 3: Estimador TCH (integración técnica)
### Integración
- Integrada la versión real **2.7.2** de `TCH_BioEstimador_Rfotos` en `modules/tch/`
  (copia; el repositorio fuente no se tocó). Reemplaza el placeholder.
- Neutralizado en la copia: bloque completo de Service Worker (`register` + auto-reload
  por `controllerchange`) en `js/app.js`, y `<link rel="manifest">` en `index.html`.
  Eliminados de la copia `sw.js` y `manifest.webmanifest`. Un solo SW raíz, una sola PWA.
- Se ejecuta en su propio **iframe** (patrón de aislamiento). Acceso: tarjeta del home.
- Iframe `allow="camera; geolocation; clipboard-read; clipboard-write; fullscreen"`.
  Se retiró `downloads` por no ser feature válida de `allow`; las descargas del iframe
  (mismo origen, sin `sandbox`) siguen funcionando. No se introdujo `sandbox`.
### Preservado (sin cambios de negocio)
- IndexedDB `casur-estimador-tch` **v3** y 7 stores (master, biometries, weighings,
  harvests, visits, audit, settings). Sin `deleteDatabase` ni migración destructiva.
- Maestro autocargado desde `./data/suertes.json` (1053) y `./data/productores.json`
  (rutas relativas, sin rutas absolutas rotas).
- Fotos: `#visitCameraFile`/`#visitGalleryFile` → File/Blob → `canvas.toBlob` →
  `{blob,sizeBytes}` en `visits`; recuperación por `createObjectURL`.
- GPS `getCurrentPosition` (éxito/error intactos). Fecha del estimado y fórmulas TCH/
  biometría (TCHe-mm-m) sin alterar. PNG etiquetado (canvas) y Excel (`./vendor/xlsx.bundle.js`).
### Verificación
- Micro-pruebas por inspección de código: IndexedDB, maestro/rutas, Blob/fotos, GPS,
  PNG, Excel, SW/manifest → OK. Fase 2 (Convertidor) intacta (archivos y SW raíz sin cambios).
- Cámara física, galería Android, permiso/coordenadas GPS reales, compartir y PWA
  instalada → **requieren validación en dispositivo real** tras publicar.
- Nota de entorno: la verificación E2E en navegador no se ejecutó por inestabilidad del
  entorno de pruebas (servidores en background y sesiones Playwright largas se cortaban).

## [1.0.0] — 2026-09-03 · Fase 2: Convertidor SIAGRI + textos del shell
### Textos y nombres (solo presentación)
- Encabezado superior → "Departamento de Negocios de Caña" (identifica el área responsable).
- Texto corporativo (eyebrow) → "Compañía Azucarera del Sur, S.A." (se quitó el prefijo "CASUR").
- Título principal del home → "Negocios de Caña CASUR".
- EM-CT: tooltip "Edgardo Madrigal · Carlos Tijerino · Desarrollo" (sin cambios visuales).
- Nombres de módulos (isotipos sin cambios): Producción→"Maestro de Suertes";
  "TCH y Visitas"→"Estimador TCH"; "Riego Ejecutado"→"Riegos Ejecutados";
  "Seguimiento de Insumos"→"Insumos Entregados Productores"; "Inventario"→"Inventario Pansaco";
  "Seguimiento de Labores"→"Seguimiento de Labores · Prefacturas" (regla Nómina/Prefactura intacta).
- Manifest/PWA sin cambios: sigue instalándose como "Negocios de Caña". Repositorio sin renombrar.

### Fase 2 — Convertidor SIAGRI (integración real)
- Integrada la versión **1.1.0** de `Convertidor_Cronologico_Oficial` en `master/convertidor/`
  (copia; el repositorio fuente no se tocó).
- Se **neutralizó** su registro de Service Worker (`js/app.js`) y su `<link rel="manifest">`;
  se eliminaron de la copia `service-worker.js` y `manifest.json`. Un solo SW raíz, una sola PWA.
- Se ejecuta en su propio **iframe** (patrón de aislamiento). Acceso: Home → Centro Maestro →
  contraseña `15102171011` → Administrador SIAGRI. No aparece como tarjeta del home.
- Conservado: carga Excel SIAGRI, procesamiento local, validaciones, comparación/conciliación,
  generación Excel, hojas **REPORTE** y **Productores**, reglas de edad/renovación, `Hac-Sue`,
  Tipo de Riego, registros inactivos, auditoría, exportaciones, sin backend, librerías.
- Almacenamiento `casur-master-validations-v1` **sin renombrar** (persistencia verificada).
- **Regla Sucuya (Cod. 16)**: intacta. Prueba de regresión explícita en
  `docs/regression/` → resultado **Cod 16 = 0** en el Excel exportado.

### Verificado (Fase 2)
- Textos/nombres nuevos en home; Convertidor real cargado en iframe; Sucuya código 16 = 0;
  export con REPORTE + Productores; persistencia tras reabrir; offline del Convertidor;
  **un solo Service Worker** (raíz); **una sola PWA** (0 manifest en el iframe);
  responsive móvil/PC; consola limpia (shell + iframe). Sin regresiones.

## [1.0.0] — 2026-09-03 · Fase 1.2: Identidad visual definitiva
### Cambiado (solo visual, sin tocar funcionalidad)
- **Nombre visible** de la app → "Negocios de Caña" (header, masthead, `<title>`).
- **Instalación PWA** como "Negocios de Caña" (`name` y `short_name` del manifest).
- **EM-CT**: significado oficial *Edgardo Madrigal – Carlos Tijerino*; tooltip
  "Edgardo Madrigal · Carlos Tijerino · Desarrollo"; visualmente sigue mostrando "EM-CT".
- **Isotipos/mini-logos por módulo** (familia gráfica del ecosistema, no pictogramas lineales):
  - Producción: caña + barras + curva de rendimiento (analítica).
  - TCH y Visitas: cámara/lente con hoja de caña + regla de aforo + indicador de dato.
  - Riego Ejecutado: gota con brote de caña + surcos de riego.
  - Seguimiento de Insumos: bidón agrícola + hoja + gota + sello de trazabilidad.
  - Inventario: emblema oficial de **Pansaco** reenmarcado a la familia (identidad conservada).
  - Seguimiento de Labores: tractor + trabajador + caña/surcos (mecanizado + manual).
- Tarjetas del home muestran los mini-logos a sangre; resto del dashboard sin cambios.
### Recursos gráficos creados
- `shared/assets/logos/{produccion,tch,riego,insumos,labores}.svg` (fuente) + `*-512.png`.
- `shared/assets/logos/inventario.png` (Pansaco reenmarcado) + `inventario-512.png`.
### Verificado
- Nombre visible e instalación "Negocios de Caña"; tooltip EM-CT correcto; 6 mini-logos
  cargan (naturalWidth>0); responsive móvil/PC; consola limpia; **Service Worker sin cambios**;
  sin regresiones en iframe, Centro Maestro (contraseña) ni navegación.

## [1.0.0] — 2026-09-03 · Fase 1.1: Branding CASUR y acceso
### Añadido / cambiado
- **Icono oficial de la app**: se adopta el logo oficial "CASUR · Negocios de Caña"
  (círculo con caña, sol, apretón de manos y panel de datos) para todos los iconos PWA
  (192/512, maskable, favicon, apple-touch). El emblema se usa como marca del encabezado.
- **Branding corporativo**: paleta basada en los colores del logo CASUR (verde `#25A63F`,
  azul `#159AD6`, lima `#8CC63F`, sol `#F2C94C`) manteniendo el fondo marino premium.
- **Logo CASUR** (transparente) integrado en el masthead.
- **Encabezado corregido**: eyebrow → "CASUR · Compañía Azucarera del Sur, S.A.";
  título → "Negocios de Caña CASUR".
- **Distintivo EM-CT**: insignia animada (pulso + brillo) junto al encabezado, inspirada en
  la app de Cronológico.
- **Centro Maestro protegido por contraseña** (`15102171011`): al entrar pide contraseña;
  correcta = acceso, incorrecta = bloqueo; botón "Bloquear" para salir; al bloquear vuelve a
  pedirla. Barrera de interfaz (repositorio público aceptado, sin backend de auth).
- **Iconos por módulo específicos**: Producción (caña + análisis de datos), TCH (cámara con
  hoja), Riego (gota con brote), Insumos (saco con hoja), Inventario (bodega con caja, en
  continuidad con Pansaco), Labores (tractor).
### Verificado
- Sin regresiones: navegación, iframe de módulo, SW (preserva cachés ajenas), offline con
  logo cacheado, área privada. Consola limpia. Responsive móvil y PC.

## [1.0.0] — 2026-09-03 · Fase 1: Shell
### Ajustes tras revisión de Fase 1
- **SW · fallback de navegación por módulo:** una navegación offline dentro de
  `modules/<id>/`, `master/<id>/` o `private/<id>/` cae en el `index.html` de ese módulo, no
  en el shell maestro (evita que la App Maestra se cargue dentro de un iframe). Se mantiene la
  regla de que el SW solo elimina cachés `casur_master_*`.
- **Área privada fuera de la navegación normal:** se quitó "Privado" de la barra inferior. El
  acceso al control privado es desde **Centro Maestro**.
- **PIN protegido:** el PIN no puede cambiarse sin desbloquear antes el área privada. Sigue
  siendo solo una barrera de interfaz (repositorio público, sin cifrado, sin Supabase).

### Añadido
- Shell de la App Maestra: home con tarjetas de módulo, navegación inferior, header con estado.
- PWA instalable: `manifest.webmanifest` único, iconos 192/512 + maskable + favicon (identidad
  CASUR basada en el icono de Riego).
- **Service Worker único raíz** con limpieza por *allowlist* (nunca borra cachés de módulos) y
  estrategias por patrón (network-first shell/datos, cache-first assets hasheados, passthrough
  Supabase).
- Registro de módulos declarativo (`core/module-registry`) — la UI se genera desde la config.
- Centro Maestro: mostrar/activar módulos, estado del sistema, versiones, gestión de PIN.
- Área privada con gate por PIN (separación lógica; ver aviso de seguridad).
- Router por hash (compatible con subdirectorio de GitHub Pages) + `404.html` de respaldo.
- Módulos como marcadores de posición (Fases 2–8).
- Documentación: README, ARCHITECTURE, INTEGRATION_AUDIT, MODULES, DEPLOY_GITHUB_PAGES, TEST_PLAN.

### Verificado (Fase 1)
- Carga del shell, navegación, apertura de módulo en iframe, regreso a inicio.
- Instalabilidad PWA (manifest + iconos + SW).
- Modo offline del shell.
- **El SW maestro preserva cachés de otros módulos** (regresión crítica C1/C2 superada).
- Consola sin errores ni warnings. Responsive móvil y PC.

### Pendiente
- Verificación de instalación en dispositivos reales Android/PC (requiere el propietario).
- Integración de módulos reales (Fases 2–8).

## [0.0.0] — 2026-09-03 · Fase 0: Auditoría
### Añadido
- `INTEGRATION_AUDIT.md`: auditoría directa de los 7 repositorios fuente.
- `ARCHITECTURE.md`: propuesta de arquitectura (iframe + SW único), migración, riesgos,
  plan de SW, privacidad y pruebas.
