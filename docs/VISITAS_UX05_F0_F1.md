# Visitas 1.11.0 · UX05 F0 y F1: base segura y campo confiable

**Estado:** candidata para auditoría independiente. **No publicada, sin merge.** App Maestra 1.7.5 · Visitas 1.11.0.
Resuelve la primera etapa autorizada tras `docs/VISITAS_UX05_AUDITORIA.md`. Todo se probó con datos sintéticos; no se
consultó ni modificó producción, el Worker, R2 ni otros módulos.

| | |
|---|---|
| Rama | `claude/affectionate-knuth-0c92m2` |
| Base | `main` `8e0612af1a064e206d236fba99187e541ff0da5d` (App 1.7.4 · Visitas 1.10.0) |
| Base de datos local | IndexedDB `casur-visitas` **v5, sin cambio** |
| Servidor | Sin migraciones ni cambios. Se agrega una consulta de solo lectura (§ 4) |

## 1. Qué cambia para quien usa la app

- **Tu ubicación manda.** Inicio separa tres cosas: «Estás en», «Se registrará en» y «Última suerte atendida». Con GPS reciente y confiable, lo nuevo va a la suerte donde estás.
- **Se pregunta antes de guardar en otro lugar.** Si elegiste una suerte y el GPS indica otra, la app pide confirmar.
- **Un formulario, un registro**, aunque se toque varias veces o el teléfono esté lento.
- **Lo escrito no se pierde.** Los borradores quedan en Inicio, con «Continuar» y «Descartar».
- **Atrás** cierra primero la hoja, el menú o el visor. Las listas y el mapa vuelven como estaban.
- **Fotos sin archivo:** la app dice por qué falta y ofrece «Reintentar».

![Móvil: antes, ahora y confirmación de destino](evidencias-visitas-ux05/f0-f1/movil-gps.jpg)

## 2. Correcciones, una por una

### F0 · Base segura

| Defecto en 1.10.0 | Corrección | Dónde |
|---|---|---|
| Una ficha que describe una copia hace que el teléfono borre su original | El archivo local nunca se descarta. Si la ficha describe otro archivo, los bytes locales conservan su huella en `blobSha` (campo local, no viaja) | `photo-file.js`, `sync.js` |
| Un original podría subirse con la huella de otro archivo | Solo se sube si la huella de los bytes coincide con la declarada | `photo-file.js` `canUpload` |
| Una foto con respuesta 404 se pide en cada ciclo, sin fin | Reintentos por motivo y con final: inexistente (5 intentos), sin permiso (2), archivo dañado (3), error temporal (12). «Reintentar» empieza de nuevo | `photo-file.js`, `sync.js` |
| Seguimientos y fotos eliminados siguen visibles | Lectura tolerante de `deletedAt` en todas las entidades. Quedan fuera de listas, indicadores, PDF, Excel y GeoJSON; siguen en la consulta de eliminados | `rules.js`, `model.js`, `reports.js` |
| «Sin categoría» no quita la categoría de una foto | Se guarda el valor vacío | `views-main.js` |
| Al adoptar la versión del servidor en un conflicto se pierde la instantánea original archivada de la visita | Se conserva | `sync.js` |
| Retirar datos podía ignorar un original que solo existe en el teléfono (formato futuro) | La retirada se bloquea y lo explica | `protection.js` |
| No se sabía qué versión usa cada equipo | Cada envío se identifica (§ 4) | `formats.js` |

### F1 · Campo confiable

| Defecto en 1.10.0 | Corrección | Dónde |
|---|---|---|
| Una selección de hace 82 días gana al GPS | Orden: destino propio del formulario → selección fijada (4 h) → GPS confiable → preguntar. Una selección vencida solo se sugiere | `model.js` `resolveTarget` |
| El aviso de GPS distinto no impide guardar | Confirmación previa. Se pregunta una vez por cada combinación de destino y lugar mientras la app sigue abierta | `views-main.js` `confirmPlace` |
| Al reabrir, vale la suerte detectada antes de cerrar | Hace falta una lectura nueva. Lectura imprecisa o en lindero: se ofrecen suertes cercanas, no se asigna | `geo.js` |
| El GPS cambia el destino de un formulario abierto | El destino queda fijo en la dirección del formulario; en fotos, al tocar el botón | `views-requests.js`, `views-main.js` |
| Dos toques crean dos visitas | Identificador estable por formulario, bloqueo mientras guarda y creación que no repite | `drafts.js`, `model.js` |
| Atrás con una hoja abierta cambia la página de fondo | Cada capa ocupa una entrada del historial | `nav.js`, `ui.js` |
| Se pierden búsqueda, filtros, posición y suerte del mapa | Memoria por pantalla y por entrada del historial. Un enlace con filtros propios manda y no reemplaza lo recordado | `nav.js` |
| Se pierde lo escrito | Borradores en visita, atención, solicitud, compromiso, seguimiento, recomendación, estado, reserva, entrega y ficha de seguimiento | `drafts.js` |

![Móvil: borrador recuperado, salir del formulario y borradores en Inicio](evidencias-visitas-ux05/f0-f1/movil-borradores.jpg)

### Segunda revisión: borradores sin espacio e identidad

La auditoría independiente encontró que un borrador que el teléfono **no** pudo guardar se informaba como guardado y
permitía actualizar la app. Se corrigió junto con el aislamiento entre personas. Las pruebas nuevas se ejecutaron
también contra la primera entrega (`286fc18`): **15 fallan allí** y todas pasan ahora.

| Situación | Antes (`286fc18`) | Ahora | Dónde |
|---|---|---|---|
| Sin espacio y se instala una actualización | Se daba por guardado y la app se reiniciaba | La actualización se **cancela** y lo explica. Al liberar espacio, se instala y el texto vuelve | `app.js` `checkpoint` |
| Sin espacio y se cambia de pantalla | «Lo escrito quedó como borrador» | Pregunta antes de salir. «Quedarme» deja el formulario intacto | `app.js` `route` |
| Sin espacio y «Conservar como borrador» | Salía y se perdía | No sale y lo avisa | `drafts.js` `cancelForm` |
| Sin espacio y se cierra una reserva o entrega | Se perdía | Sigue disponible mientras la app esté abierta, con aviso | `drafts.js`, `store.js` |
| Sin espacio, en general | Un aviso de 4 segundos | Aviso fijo con «Reintentar», y se reintenta solo | `drafts.js` `paintAlert` |
| Edición reciente de un hallazgo, sin espacio para la copia de emergencia | Se perdía al salir o actualizar | Se guarda antes. Si tampoco se puede, no se actualiza y se avisa | `views-main.js` |
| Dos personas con el mismo formulario en el mismo equipo | Se pisaban | Cada una tiene su propio espacio | `store.js` `slot` |
| Ventana vieja, con otra persona ya dentro | Podía escribir, leer y borrar borradores | No escribe, no lee y no borra | `store.js` `identityCurrent` |
| Ventana congelada que no recibió el aviso | Seguía operando | Se detecta al volver a la app y se cierra lo que estaba a la vista | `app.js` `recheck` |
| Sesión cerrada en otra ventana, con una hoja abierta | La hoja quedaba a la vista | Se guarda a nombre de su dueño, se cierra y vuelve cuando esa persona entra | `app.js` `lockScreen` |
| Copia de emergencia de otra persona | Se ofrecía «Recuperar» | No se ofrece, no se lee y no se borra | `store.js` |
| Lo escrito antes del primer inicio de sesión | Quedaba sin dueño | Pasa a nombre de quien entra | `store.js` `adoptForms` |
| Atrás mientras un informe todavía carga | El informe volvía a ponerse encima (1 de 20 intentos) | Se respeta Atrás (0 de 37, con procesador normal y 4 veces más lento) | `nav.js` `replaceUrl` |

**Cómo se decide que algo quedó guardado:** se escribe y se vuelve a leer. Solo si coincide se informa como guardado.

**Vista previa.** En direcciones `pages.dev` la app muestra «VISTA PREVIA» y rechaza una sesión de producción. No cambia
nada en la aplicación publicada.

![Sin espacio: aviso fijo, pregunta al salir y ventana desactualizada](evidencias-visitas-ux05/f0-f1/movil-sin-espacio.jpg)

## 3. Significado de `sha256` y `originalSha256` (D1)

| | Histórico (hasta 1.10.0) y **lo que 1.11.0 escribe** | Futuro (F3/F4): 1.11.0 lo **lee**, no lo escribe |
|---|---|---|
| `sha256` | Huella del original, que es también el archivo remoto | Huella del **archivo remoto** (copia optimizada) |
| `originalSha256` | No existe | Huella del **original** que entregó la cámara |
| `size` / `originalSize` | `size` es el tamaño del original | `size` del archivo remoto; `originalSize` del original |
| `type` | Formato del original | Formato del archivo remoto; el del original lo dan sus propios bytes |
| Resolución | No se guarda; se lee de la imagen | F3 deberá registrar las dos |
| `cloudPolicy: "local"` | No existe | Por decisión del usuario no hay archivo remoto; la ficha viaja sin `sha256` (requiere M1) |
| `blobSha` | No existe | Solo local: huella de los bytes de este teléfono cuando no son los del original |

**Una ficha histórica no necesita conversión:** sin `originalSha256`, el original es `sha256`.

- **Disponibilidad:** original aquí, copia aquí, por descargar, inexistente, sin permiso, error temporal, agotado, dañado, solo en el teléfono de origen y ficha sin archivo.
- **Respaldo:** el ZIP declara la huella de los bytes que contiene.
- **Restauración:** acepta el original o la copia remota y rechaza cualquier otro contenido.

## 4. Cómo se identifican y controlan los clientes antiguos

1. **Identificación.** Cada envío lleva `dispositivo-UUID;v1.11.0;f1`. La versión 1.10.0 envía solo `dispositivo-UUID`. El Worker y la base ya aceptan ese texto sin cambios (máximo 80 caracteres).
2. **Inventario.** `infra/visitas/operacion/08_clientes.sql`, de solo lectura, cuenta equipos por versión.
3. **Interruptores.** `formats.js` mantiene apagadas las tres escrituras nuevas: copias optimizadas, fotos solo locales y eliminación de todas las entidades. Una prueba verifica que ninguna ruta escriba esos campos.
4. **Regla para encenderlas:** todos los equipos conocidos en formato 1 o superior, confirmado a la vista en cada equipo, y una versión nueva con su propia PR.

> **Límite.** La base guarda el último equipo que escribió cada registro. Un teléfono que solo consulta no aparece en el inventario. Por eso hace falta también la confirmación visual. Si más adelante hay más usuarios, convendría que el servidor rechace escrituras nuevas cuando queden clientes viejos; eso requiere modificar el Worker o la base y no está incluido.

## 5. Pruebas

| Conjunto | Resultado |
|---|---|
| Unitarias e integración de la App (`tests/`) | **335 de 335**, 0 omitidas. Eran 323: se agregan 12 |
| Backend de Visitas (`infra/visitas/tests/`) | **198 de 198** |
| Recorridos de Visitas en Chromium (21 suites) | **448 de 448** comprobaciones |
| · Nueva `qa-visitas-ux05` | 51 de 51: integridad, GPS, navegación, borradores, falta de espacio, identidad y fotos |
| · Nueva `qa-visitas-compat` | 14 de 14: convivencia, formatos futuros, actualización (también sin espacio) y reversión |
| Control de publicación local (`release-gate-local.sh`) | OK |

**Doble toque:** 6 formularios con toques a 0, 30, 80, 150 y 300 ms, con procesador normal y 6 veces más lento: 60
combinaciones, siempre un solo registro. También con la app recargada a 0, 5, 20 y 60 ms de tocar «Guardar».

**Falta de espacio:** las pruebas llenan de verdad el almacenamiento del navegador hasta que rechaza la escritura; no
simulan el error. La actualización cancelada se probó con el service worker real.

**Corridas intermedias del backend.** Tres no terminaron bien por el entorno de pruebas, no por la aplicación: PostgreSQL
tardó en arrancar con otras suites en marcha, o dos pruebas pidieron el mismo puerto. El backend y los recorridos con
servidor real comparten puertos: deben ejecutarse por separado. En la corrida final, solo, pasó completo.

### Antes y después

Mismo guion (`docs/evidencias-visitas-ux05/reproduccion/defectos.cjs`) contra las dos versiones:

| Defecto | 1.10.0 | 1.11.0 |
|---|---|---|
| Destino guardado hace 82 días, GPS confiable en otra hacienda | El hallazgo va a la suerte vieja | Va a la suerte donde está el teléfono |
| Dos toques en «Crear visita» | **2 visitas** | 1 visita |
| Atrás con una hoja abierta | Cambia la página y deja la hoja | Cierra la hoja, misma página |
| Productores: «san», posición 900 | Vuelve vacío y en 0 | Vuelve «san», 17 filas, posición 900 |
| Texto de una atención al salir y volver | Vacío | Completo |
| Suerte abierta en el mapa | Se pierde | Se conserva, con el mismo encuadre |
| Foto con respuesta 404, 4 ciclos | 4 pedidos | 1 pedido |
| Quitar la categoría | Sigue la anterior | Queda sin categoría |
| Seguimiento y foto eliminados por otra versión | Visibles | Ocultos |

![Motivos por los que falta el archivo de una foto](evidencias-visitas-ux05/f0-f1/fotos-motivos.jpg)

Resultados completos: `docs/evidencias-visitas-ux05/reproduccion/antes-y-despues-f0-f1.json`.

### Convivencia con 1.10.0

`tools/qa-visitas-compat.cjs`, con el Worker, la RLS y PostgreSQL reales ejecutados en local:

- **Las dos versiones a la vez:** fotos y seguimientos llegan de un equipo al otro con bytes idénticos. La edición cruzada no repite descargas. Lo que envía 1.11.0 tiene los mismos campos que 1.10.0.
- **Formatos futuros:** 1.11.0 conserva el original; **1.10.0 lo pierde** y pide 8 veces un archivo que no existe. Es la razón para no escribirlos todavía.
- **Actualización 1.10.0 → 1.11.0:** registros idénticos, base v5, original intacto, uso sin conexión y borrador recuperado.

![PC sin GPS: ubicación, destino y última suerte por separado](evidencias-visitas-ux05/f0-f1/pc-inicio-sin-gps.jpg)

![PC: Gestión al volver de un hallazgo, con sus filtros](evidencias-visitas-ux05/f0-f1/pc-gestion-al-volver.jpg)

![PC: visita con borrador recuperado y suertes marcadas](evidencias-visitas-ux05/f0-f1/pc-visita-borrador.jpg)

### Pruebas omitidas en la línea base

La auditoría informó 2 pruebas omitidas en `tests/visitas-f0r1-chromium.test.mjs`: «retorno a 1.6.0» y «actualización
desde 1.5.1». Sirven versiones viejas desde el historial de git y la copia de trabajo era parcial. Se descargaron esos
dos commits y **ambas se ejecutan y pasan**. En esta entrega no hay omisiones locales. En GitHub, el Release Gate no
instala Chromium: allí las suites de navegador se omiten y lo indican, como antes.

### Pruebas existentes que se modificaron

| Prueba | Cambio | Motivo |
|---|---|---|
| `app-version`, `sw-bundle-transaction`, `runtime-bundles` | 1.7.4 → 1.7.5 | Versión publicada esperada |
| `visitas-f0-proteccion` | La lista de campos locales de una foto incluye `blobSha` | Campo nuevo que no debe viajar |
| `qa-visitas` | Un paso más: confirmar el destino que contradice al GPS | D4: antes se guardaba sin preguntar |
| `qa-visitas-consolidacion` | Reloj del navegador fijo en 11-Dic-2026 | Usa datos de diciembre y **caducó el 21-Dic-2026**. También fallaba en 1.10.0 sin cambios; con el reloj fijo pasan las dos versiones |

## 6. Riesgos y limitaciones

- **Sin prueba en teléfonos reales.** Todo se ejecutó en Chromium. Falta un Android de gama media: GPS en movimiento, botón Atrás físico, cámara, cierre de la app por el sistema y poca memoria.
- **Cuota de la nube agotada.** Los demás registros se envían, pero la ficha de esa foto **sigue esperando su archivo**. Enviarla antes haría que cada 1.10.0 pidiera ese archivo sin fin. Se resuelve en F4.
- **Las fotos elegidas en un formulario no van en el borrador.** Los borradores guardan textos y selecciones. Las fotos se guardan como registros en cuanto se toman, sin depender de un formulario.
- **Teléfono sin espacio.** Lo escrito se conserva solo mientras la app siga abierta. Android puede cerrarla sin avisar: por eso el aviso pide guardar el registro o liberar espacio.
- **Edición simultánea de un hallazgo.** Si otro equipo lo cambia mientras se escribe, se recarga la otra versión y se pierde lo escrito. Ya ocurre en 1.10.0. Se corrige en F2.1.
- **Borradores e identidad.** Viven en el teléfono, no se sincronizan ni entran en el ZIP. Cuentan como datos pendientes: impiden retirar los datos del equipo hasta terminarlos o descartarlos.
- **La memoria de pantallas** dura mientras la ventana sigue abierta.
- **El cambio de hacienda dentro de un formulario** abierto es siempre manual.
- **Costo.** No se agregan servicios ni solicitudes periódicas, y los reintentos bajan. En teoría reduce el consumo; **el consumo real de producción no se midió** y no se garantiza US$0.

## 7. Reversión

1. **Antes de publicar:** basta con no hacer el merge.
2. **Después de publicar:** el service worker rechaza una App con número menor. Revertir es **publicar hacia adelante** el código de Visitas 1.10.0 con App 1.7.6 o superior. Se ensayó: los registros quedan idénticos y los borradores de 1.11.0 permanecen guardados, aunque 1.10.0 no los muestra.
3. **Datos:** no hay nada que revertir. No cambian la base local, el servidor ni el formato enviado.

Terminar o descartar los borradores antes de revertir evita que queden ocultos.

## 8. F2: edición, eliminación, recuperación y vínculos

Plan definitivo en `docs/VISITAS_UX05_F2_PLAN.md`. Esta versión ya deja listo lo que F2 necesita: lectura de eliminados en
todas las entidades, guardado que no duplica y borradores con identidad.

## 9. Decisiones del propietario

| | Resolución | En esta entrega |
|---|---|---|
| D1 | Aprobada | § 3 |
| D2 | Aprobada para diseño y pruebas aisladas | Diseño en la auditoría § 11. La migración y sus pruebas van con F4; antes se compara la función real |
| D3 | Teléfono y nube por defecto, configurable | F4 |
| D4 | Aprobada con modificaciones: el GPS tiene prioridad | Implementada |
| D5 | «Ficha de atención» | F5 |
| D6 | Etapa sin expresiones redundantes en fichas y etiquetas | F5; los textos agronómicos no cambian aquí |
| D7 | Alcance y fecha en informes internos | F6 |
| D8 | Períodos de zafra configurables por el administrador | F6; no bloquea estas fases |
| D9 | Retiro de copias de R2 | F7, con autorización específica |
