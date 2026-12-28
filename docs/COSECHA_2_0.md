# Cosecha 2.0.0 · integrada al Maestro de Suertes

**App Maestra 1.17.0 · Maestro V1.10.0 · Cosecha 2.0.0.** Visitas, Riego, Inventario y los demás módulos no cambian.
**Publicada el 26-Dic-2026** (PR #103, `main` `367e13f`). La sincronización sigue sin activar.

## 1. Qué cambia para quien la usa

| Antes (1.0.0) | Ahora (2.0.0) |
|---|---|
| Tarjeta «Cosecha» en el menú principal | Cosecha es una vista del Maestro de Suertes, junto a Resumen, Cronológico, Histórico, Zonas y Análisis |
| Pantalla inicial «Empezá cargando tus archivos» | Sin datos, la pantalla dice qué falta según el caso: iniciar sesión, esperar la primera sincronización o, solo para quien administra, cargar las fuentes |
| Datos de un equipo a otro con un archivo | Sincronización automática entre equipos, **preparada y sin activar** (§ 4). El archivo queda como respaldo |
| Sin mapa | Mapa de cosecha con los polígonos del Maestro, por semana, estado, frente, tipo de corte o avance |
| Imagen del avance y Excel | Se agregan el PDF del avance, un gráfico de caña recibida por día o semana, y la **programación para productores** en imagen y PDF |
| Dos equipos que deciden distinto: valía la decisión más reciente | La app detecta la contradicción, no aplica ninguna de las dos y pide que una persona elija |

La dirección anterior (`#/modulo/cosecha`) sigue funcionando: abre el Maestro en la vista Cosecha. Recargar la página estando en Cosecha vuelve a
la misma pantalla.

## 2. Arquitectura

- **Registro** (`core/module-registry/registry.js`): Cosecha conserva su identificador, su versión y su carpeta, con `within: 'produccion'` y
  `visible: false`. El contenedor (`app.js`) lleva cualquier módulo con `within` a su módulo anfitrión y le entrega el contexto
  `{kind: 'view', view: 'cosecha'}`.
- **Maestro** (`modules/produccion/js/maestro-ux.js`, `cosecha-panel.js`): la vista «Cosecha» monta `modules/cosecha/index.html?en=maestro`
  dentro del Maestro. La sección queda fuera de la impresión y del HTML exportado. El monolito del Maestro, sus motores y sus informes no cambian.
- **Puente** entre ambos, en la misma página y sin red:
  - `CASUR_COSECHA.open(ruta)`: de la ficha del lote o de la finca a su cosecha.
  - `CASUR_COSECHA_HOST`: de Cosecha a la ficha del lote, a la ficha de la finca y al histórico del lote.
  - El control de «cambios sin guardar» del Maestro consulta también a Cosecha antes de salir o actualizar.
- **Datos reutilizados del Maestro:** fincas, productores, lotes, zonas, históricos y geometrías (`shared/geo/`). Cosecha no copia nada de eso.
  Los polígonos son los publicados; un lote sin polígono (por ejemplo 09A) aparece en las listas y se informa «sin polígono»: no se dibuja nada inventado.
- **Datos propios de Cosecha:** base local `casur-cosecha` v1, sin cambio de esquema. Las decisiones nuevas llevan un campo `prev` (la decisión que
  reemplazan); las anteriores siguen valiendo. La versión 1.0.0 lee estos registros: ignora el campo.
- **Paquete offline:** el Maestro depende ahora del paquete de Cosecha, y Cosecha del de mapas. Funciona sin conexión con lo último recibido.

## 3. Datos base: qué archivos hacen falta y quién los carga

Los Excel originales **no están en el repositorio ni se usaron para esta entrega**, y no se reconstruyeron. Todas las pruebas usan datos inventados.
Por eso los totales de referencia del plan oficial y de diciembre **no se comprobaron contra los archivos reales** en esta entrega; las reglas
que los producen son las de 1.0.0 y no cambiaron.

Con la sincronización activada (§ 4), los datos base se distribuyen solos:

1. Quien administra carga **una sola vez, en un solo equipo**, los tres archivos: el plan oficial de cosecha 26/27, la estimación de diciembre
   (hoja Cronológico) y el reporte de báscula (hoja REPORTE).
2. La app los valida como hasta ahora y los envía al servicio privado.
3. Cualquier otro equipo que inicie sesión los recibe y los guarda para trabajar sin conexión. Nadie más carga archivos.
4. Cada báscula nueva se carga igual, en un solo equipo. Los boletos repetidos no se duplican.

Quedan registrados quién cargó cada fuente, cuándo y con qué huella. Esa trazabilidad se ve en «Datos», no en las pantallas principales.

**Mientras la sincronización no esté activada**, el primer equipo carga los archivos y los demás los reciben con el respaldo, como en 1.0.0.
Publicar un derivado de los Excel dentro del repositorio se descartó: el repositorio es público.

## 4. Sincronización entre la computadora y el teléfono

**Estado: código y pruebas listos; nada creado en Supabase; desactivada en la app** (`core/harvest/sync-config.js` está vacío y, así, la app no
llama a ningún servidor).

### Diseño

- Esquema propio `cosecha` (tablas) y `cosecha_api` (tres funciones: `estado`, `traer`, `enviar`). No comparte tablas con Visitas, Riego ni Inventario.
- Las tablas tienen RLS activada **sin políticas** y sin permisos para `anon` ni `authenticated`: no se leen por la API. Todo pasa por las tres funciones.
- Entra la misma cuenta de la persona (Supabase Auth). Además hace falta un alta en `cosecha.miembros`. Sin alta, una cuenta válida no obtiene nada.
- Roles: `administrador` (fuentes, báscula y decisiones), `operador` (solo decisiones) y `consulta` (solo lectura).
- La app usa únicamente la clave pública del proyecto. Ninguna clave privilegiada sale del servidor.
- Los registros solo se agregan. Un disparador impide modificarlos o borrarlos. El servidor verifica la huella SHA-256 de cada uno.
- Topes: 3 MB por registro, 6 MB y 200 registros por envío, 80 MB en total.

### Qué pasa en cada caso

| Caso | Resultado |
|---|---|
| El mismo envío se repite | No duplica nada |
| Boleto ya recibido | Se reconoce por su guía; no se suma dos veces |
| Boleto corregido en un reporte posterior | Vale el del reporte con fecha de corte más reciente; el anterior se conserva en el histórico |
| Sin conexión | Se trabaja con lo guardado. Lo pendiente sale solo al volver la señal |
| Dos equipos deciden lo mismo | Sin conflicto |
| Dos equipos deciden distinto sobre el área cosechada, el estado o cierre, la aptitud, una división, un tramo o un boleto | **No vale ninguna.** Aparece en «Por revisar»; una persona elige y esa elección reemplaza a las dos |
| Un equipo corrige una decisión que ya había visto | Reemplaza a la anterior sin conflicto, aunque su reloj esté atrasado |
| Cerrar sesión | No borra nada del equipo |
| Deshacer una decisión | Es una decisión nueva; la anterior queda en el histórico |

No se usa «el último cambio gana» para esas decisiones. Solo el nombre y la lista de un bloque conservan el más reciente, y aun así se avisa.

### Operación de infraestructura que requiere autorización

El orden vigente es el de `infra/cosecha/README.md`: el alta y la verificación van **antes** de exponer la API. Resumen:

1. Aplicar `infra/cosecha/supabase/propuestas/20261226000100_cosecha_sync.sql` en el proyecto compartido. Es aditiva y se detiene si los esquemas ya existen.
2. Dar de alta a quien administra con `provision/01_miembro.sql`.
3. Verificar con `provision/02_verificacion.sql` (solo lectura, sin identificadores).
4. Agregar `cosecha_api` a los esquemas expuestos por la API, **conservando los actuales**, y comprobar los otros módulos.
5. Completar `core/harvest/sync-config.js` con la dirección del proyecto y su clave pública, y publicar esa versión.

| Aspecto | Detalle |
|---|---|
| Costo | US$0. Usa el plan gratuito actual; tope propio de 80 MB sobre 500 MB |
| Efecto en otros módulos | Ninguno en sus tablas, funciones o permisos. El paso 4 cambia un ajuste del proyecto que comparten todos: si al editarlo se quita un esquema existente, o se expone uno que no existe, Visitas, Riego o Inventario dejan de responder. Por eso se agrega, no se reemplaza, y se verifica después |
| Riesgo de espacio | La base es compartida. El tope de 80 MB evita que Cosecha la llene |
| Reversión | `…cosecha_sync.rollback.sql` elimina solo esos dos esquemas y se niega a hacerlo si hay registros, salvo confirmación expresa. Los datos de cada equipo siguen en el equipo. Vaciar `sync-config.js` apaga la sincronización sin tocar el servidor |
| Sin verificar | El servicio real de Supabase. Las pruebas usan PostgreSQL 16 local y un emulador de la API |

## 5. Seguimiento, mapa y reportes

- **Avance:** productores o CASUR, por finca y por lote; toneladas del plan oficial, de diciembre y recibidas; cumplimiento; área cosechada;
  TCH real provisional o final; boletos, toneladas por boleto, jaulas y cargas estimadas. Nada de esto cambió sus cuentas respecto de 1.0.0.
- **Mapa:** capas Semana, Estado, Frente, Corte y Avance. Tocar un polígono abre su resumen; «Elegir lotes» arma una selección; el mapa responde al
  filtro de finca y se acerca a lo elegido. Sin conexión usa los polígonos guardados.
- **Programación para productores** (imagen y PDF, 1240 × 1754): general o de una finca, por semana o por finca, o solo los lotes elegidos. Mapa
  coloreado por semana con el número de cada lote, leyenda con fechas, frente, tipo de corte, área, TCH, toneladas y totales. Usa diciembre donde es
  válido y el plan oficial donde no; un lote no apto no figura con toneladas. Nota al pie: «Programación sujeta a cambios según clima y operación».
  Cabe en una página hasta donde es legible; después, pagina.
- **Avance ejecutivo:** imagen, PDF y Excel, con barras de cumplimiento y gráfico de caña recibida.
- Todos tienen vista previa, descarga y «Compartir».

## 6. Lo que esta entrega no hace

| Pendiente | Motivo |
|---|---|
| Diciembre en los informes impresos del Maestro (PDF y Excel) | No desarrollado. La ficha del lote y de la finca ya lo muestran desde V1.9.0; los informes siguen con octubre y lo dicen |
| Sincronización activa | Requiere las autorizaciones del § 4 |
| Totales de referencia contra los Excel reales | Los archivos no estuvieron disponibles (§ 3) |
| Geometría de lotes sin polígono | No se inventa |
| Rótulo fijo de cada lote sobre el mapa interactivo | El número aparece al tocar o pasar por el polígono. En la programación impresa sí va rotulado |
| Teléfonos reales, aplicaciones de mensajería y Microsoft Excel | No se verifican automáticamente |

## 7. Pruebas

Datos sintéticos y servidores locales. Resultado de la batería completa en § 9.

| Suite | Comprobaciones | Qué cubre |
|---|---|---|
| `tests/cosecha-integracion.test.mjs` (dentro de `unit`, 553) | 22 | Decisiones contradictorias, capas del mapa, modelo de la programación, registro del módulo, ausencia de direcciones y claves en el código |
| `backend-cosecha` (`infra/cosecha/tests/`) | 50 | Migración aditiva y su reversión, permisos por rol, cuentas sin alta, solo agregar, huellas, topes, idempotencia |
| `qa-cosecha-maestro` | 24 | Recorrido completo en teléfono (390) y computadora (1280): menú sin tarjeta, dirección anterior, recarga, sesión, carga única y distribución, sin conexión, decisiones distintas y su resolución, mapa, programación, avance, fichas en ambos sentidos, cambios sin guardar, rol de consulta, tema oscuro, sin errores ni pedidos externos |
| `qa-cosecha` | 60 | La de 1.0.0. Cambia un texto esperado: la pantalla inicial |
| `qa-cosecha-app-390` y `-1280` | 17 y 17 | La de 1.0.0. Una comprobación pasa de «el menú ofrece Cosecha» a «se abre desde el Maestro» |

Dos pruebas de paquetes offline (`runtime-bundles`, `sw-bundle-transaction`) esperan ahora que el Maestro incluya el paquete de Cosecha.
Ninguna prueba se omitió ni se relajó; ningún total bajó.

- **Actualización** (`tools/qa-modulos-actualizacion.cjs`, de 1.16.0 a 1.17.0): 35 de 35. Espera permiso, conserva todos los datos del equipo y abre
  los módulos con y sin conexión; la dirección anterior de Cosecha abre el Maestro.
- **Reversión** (`tools/preparar-reversion.mjs`, código de 1.16.0 publicado como 1.18.0): 35 de 35 sobre los datos de 1.17.0.
- **Release Gate local** (`tools/release-gate-local.sh origin/main`): aprobado. No tiene Chromium y no reemplaza a la batería.

Evidencias con datos inventados en `docs/evidencias-cosecha-2-0/`: pantallas de teléfono (`tel-*`) y computadora (`pc-*`), y reportes de ejemplo
(`reporte-*`, en imagen y PDF). La navegación menú principal → Maestro → Cosecha está en `tel-01-menu-maestro` y `pc-01-maestro`.

## 8. Riesgos y reversión

| Riesgo | Mitigación |
|---|---|
| Alguien busca la tarjeta de Cosecha | La dirección anterior lleva sola al lugar nuevo; el Maestro la ofrece en su menú y en su resumen |
| El Maestro descarga más archivos la primera vez | Unos 0,7 MB adicionales del paquete de Cosecha, una sola vez |
| Una decisión contradictoria deja un lote sin área o sin estado hasta resolverla | Es deliberado: se ve en «Por revisar» y en la ficha del lote |
| Datos locales | La base `casur-cosecha` no cambia de versión ni de esquema. No se borra ni migra nada |

**Reversión:** `node tools/preparar-reversion.mjs <commit anterior> <carpeta> 1.18.0 1.22.2`. Los teléfonos solo avanzan: el código anterior se
publica con un número mayor. Los datos creados con 2.0.0 se conservan y 1.0.0 los lee.

## 9. Resultado de la batería completa

Clon limpio y completo, con `npm ci --prefix infra/visitas`, 62 grupos y 1864 comprobaciones esperadas.

| Corrida | Commit | Aprobadas | Fallidas | No ejecutadas | No aplicables |
|---|---|---|---|---|---|
| Primera, 26-Dic-2026 | `360baddb` | 61 (1863 comprobaciones) | 1 | 0 | 0 |
| Segunda, 26-Dic-2026 | `77e9399d` | 61 (1863 comprobaciones) | 1 | 0 | 0 |

La fallida fue `qa-visitas-ux06`, 23 de 24: «Foto por ordenar: se le asigna finca y suerte desde el lote…» no encontró a tiempo el resultado de la
búsqueda de finca. Visitas y `shared/` son idénticos a `main` en esta entrega. Se guardó el registro antes de repetir; la suite sola pasó 7 de 7
veces seguidas. Queda anotada como intermitencia abierta en `docs/VISITAS_CONTINUIDAD.md` § 6: **no se da por resuelta**.

En la segunda falló `qa-cosecha-maestro`, 23 de 24: «consulta recibe todo…» leyó las toneladas un instante antes de que la pantalla terminara de
dibujarse tras iniciar sesión, y obtuvo un texto vacío. `qa-visitas-ux06` pasó. Era un defecto de la prueba: la comprobación gemela del rol operador
ya esperaba la pantalla y esta no. Se agregó la misma espera; lo que se comprueba no cambió. Sola pasó 4 de 4 veces después del cambio.

| Tercera, 26-Dic-2026 | `ebe5330d` (autorizado) | 62 (1864 comprobaciones) | 0 | 0 | 0 |

La tercera es la del commit que se fusionó: «BATERÍA COMPLETA APROBADA».

## 10. Publicación

- Fusionada en `main` `367e13f` con el commit autorizado `ebe5330d`; Release Gate de GitHub aprobado.
- `tools/verificar-publicacion.py`: 413 archivos del sitio idénticos a `main`.
- `tools/qa-modulos-actualizacion.cjs --sitio`: 35 de 35. Instalada 1.16.0, la 1.17.0 esperó permiso, se aceptó, se conservaron los datos del
  equipo y abrieron todos los módulos con y sin conexión. Los pedidos fuera del sitio se bloquearon.
- No se consultaron ni escribieron datos de producción: la huella de los registros del servidor no se comparó (no estaba autorizada).
