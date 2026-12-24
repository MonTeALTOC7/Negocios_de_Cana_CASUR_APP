# Visitas 1.19.0 · Subida selectiva de fotografías (F4.1 y F4.2)

App Maestra 1.12.0. Parte de Visitas 1.18.0 (`df984d9`).

**Estado: publicada el 23-Dic-2026 (PR #94, `main` `62b142c`), con la subida selectiva apagada.** Publicar esta versión no la enciende. No cambia IndexedDB
(v5), Supabase, el Worker ni R2, no necesita migraciones y no usa servicios nuevos. Costo adicional: US$0. F4.3 no está incluida.

## 1. Dictamen técnico

**Es viable sin tocar el servidor, y es seguro publicarla apagada.** Encenderla exige que todos los equipos tengan esta versión.

El servidor no acepta la ficha de una foto sin un archivo ya subido. Por eso una foto que no se eligió subir queda entera en el
teléfono: ni el archivo, ni una miniatura, ni la ficha. Los demás equipos no la ven hasta que se elija algo. Visitas,
hallazgos, seguimientos y demás textos se sincronizan igual.

**El riesgo que no desaparece:** si se pierde el teléfono, se pierden los originales que no se subieron ni se exportaron. La
aplicación lo avisa y ofrece exportarlos, pero no puede recuperarlos.

## 2. Qué cambia para quien la usa

**Con la subida selectiva encendida**

- Una foto nueva queda **solo en el teléfono** hasta que se elige qué subir, desde la foto o seleccionando varias en Evidencias.
- Opciones: **miniatura** (hasta 60 KB), **copia optimizada** (hasta 2.000.000 bytes) u **original**. El original pide
  confirmación y muestra cuánto ocupa y, si se conoce, cuánto queda en el servidor.
- Se puede cancelar mientras el servidor no la confirme, y mejorar después: miniatura, copia, original. Nunca al revés.
- Solo elige el teléfono que tiene el original.

**Desde que se publique, aunque esté apagada**

- Cada foto dice qué hay de ella en la nube, separado del respaldo ZIP.
- Datos avisa cuántos originales existen solo en el teléfono y los exporta. También se exporta una foto o una selección.
- Un ZIP comprobado devuelve el original a un teléfono que solo tenía la copia.

| Estado | Qué significa |
|---|---|
| Solo en este teléfono | Nadie eligió subirla |
| Pendiente de subir | Se eligió y el servidor todavía no la confirmó |
| Miniatura sincronizada | El servidor confirmó una miniatura |
| Copia optimizada sincronizada | El servidor confirmó una copia |
| Original respaldado en la nube | El servidor confirmó el original |

**Antes de etiquetar, descargar o compartir** se usa el original. Si este teléfono solo tiene una copia y el original está en la
nube, primero intenta traerlo. Si no puede, avisa y pregunta; nada se envía sin esa respuesta. Los informes llevan el mismo aviso.

## 3. Cómo se protege el original

- La copia es otro archivo. El original no se recorta, gira ni comprime.
- La ficha guarda dos huellas: la del archivo de la nube y la del original. Antes de subir se recalcula la del original; si no
  coincide, no se sube nada.
- Una descarga nunca se guarda sobre un original. Solo puede reemplazar una copia, y después de comprobar su huella.
- La elección, la cola y la copia se guardan en una sola operación. La copia se conserva hasta que el servidor la confirma,
  para reenviar exactamente el mismo archivo tras un corte.
- En un conflicto, las huellas viajan juntas y, al combinar o conservar la del teléfono, gana el archivo de mejor calidad.
  «Usar la del servidor» respeta esa elección; el original local no cambia.
- «Retirar datos del equipo» queda bloqueado mientras haya una foto solo local o un original sin copia idéntica en la nube. Un
  ZIP no lo desbloquea: es una decisión conservadora. Para retirar el equipo hay que subir esos originales.

## 4. Lo que no se toca

Las fotos anteriores y las que ya estaban en cola se envían como siempre, con su original, y no ofrecen convertirse. Con la
subida selectiva apagada, una foto nueva se guarda y se envía igual que en 1.18.0.

## 5. Pruebas

En entornos aislados, con datos sintéticos. No consulté Supabase, R2 ni registros reales.

| Control | Resultado |
|---|---|
| Unitarias | 410 de 410, ninguna omitida |
| Servidor de prueba | 198 de 198 |
| `tools/qa-visitas-f4.cjs`, nueva | 30 de 30 |
| Los demás recorridos de navegador | Todos aprobados |
| Convivencia con 1.10.0 a 1.18.0, y actualización desde 1.18.0 | Todas aprobadas |

**Corrección incluida: arranque colgado en «Cargando…».** Las dos causas estaban en `sw.js`, ya existían en 1.18.0 y no pierden datos.

| Causa | Antes | Ahora |
|---|---|---|
| Primera instalación: el service worker tomaba el control a mitad de la carga y rechazaba archivos del módulo aún sin preparar | 4 de 69 en 1.18.0 | 0 de 69 |
| Al recargar, algunos archivos llegaban cortados: se entregaba el flujo de la caché después de duplicarlo para calcular su huella | 6 de 781 | 0 de 731 |

- En el primer caso se trae solo el archivo pedido y se entrega si su SHA-256 es el de la versión instalada. No se guarda ni se da
  el módulo por preparado. Vale únicamente para páginas de Visitas.
- En el segundo se entregan los mismos bytes que se verificaron. **Alcanza a todos los módulos**, porque comparten esa entrega.
  La causa exacta dentro del navegador es una inferencia; la mejora está medida.
- Sin conexión, o si el servidor ya tiene otra versión, un archivo sin preparar se sigue rechazando y hay que recargar.
- Pruebas nuevas: `tests/sw-first-install.test.mjs`, y `tools/qa-visitas-instalacion.cjs`, que provoca la primera falla siempre en
  1.18.0 (8 de 12 controles) y pasa en esta versión (12 de 12).
- `tests/geo-cache.test.mjs` recibe el global `Headers`, que existe en todo navegador; sus controles no cambian.
- Cuatro guiones antiguos de actualización (`qa-pwa-updates`, `qa-pwa-notifications`, `qa-pwa-recovery` y `qa-bundle-update`) no
  terminan: esperan versiones o datos de entonces. Fallan en el mismo punto con 1.18.0.

`tools/qa-visitas-f4.cjs` usa el Worker, los permisos, PostgreSQL y R2 locales. Cubre: cero subidas sin elegir; textos que
siguen sincronizando; copia derecha y dentro del límite; corte a mitad de la subida; respuesta perdida seguida de cancelación o
eliminación; conflictos resueltos desde ambos equipos; archivo alterado; formato ilegible; ZIP y recuperación; y las dos reversiones.

**Pruebas adaptadas, ninguna omitida:** la que exigía que nadie escribiera los formatos nuevos ahora permite solo las dos rutas
previstas y exige que estén apagadas. Las de identificación del equipo esperan el formato 2 en lugar del 1.

### Riesgos que no pude comprobar

| Riesgo | Medida |
|---|---|
| Memoria y tiempo en un Android modesto al preparar copias | Una foto a la vez. Si falla, queda solo local y lo dice |
| Fotos HEIC que el navegador no puede leer | No se genera copia; se puede subir el original |
| Calidad percibida de la copia con fotos reales de caña | Hasta 2560 px. El original sigue en el teléfono |
| Un equipo que solo consulta no aparece en el inventario | Por eso se declara cuántos equipos hay |
| Un equipo viejo que se conecta después de activar | Con 1.18.0 no pierde datos, pero muestra y comparte la copia sin avisar |
| Un ZIP con copias en la nube, restaurado en 1.18.0 o anterior | Esa versión rechaza esas fotos como dañadas. Restaurar con 1.19.0 o posterior |

## 6. Activación

Está apagada en `modules/visitas/js/f4-activation.js`. Tres controles impiden encenderla mal: la herramienta se niega, el Release
Gate rechaza la PR y la aplicación ignora una activación inválida.

1. Publicar 1.19.0, apagada. **Hecho.**
2. Abrir Visitas en **todos** los equipos, comprobar que diga 1.19.0 y guardar algún cambio en cada uno, para que aparezca en el
   inventario.
3. Sacar el inventario con `tools/f4-inventario.sql`. Es de solo lectura, pero consulta producción: **necesita tu autorización**.
4. Ejecutar la herramienta con la cantidad real de equipos:

   ```bash
   node tools/activar-f4.mjs inventario.csv --equipos N --fecha AAAA-MM-DDTHH:MM:SSZ --escribir
   ```

5. Subir los números de versión y publicar por PR.

Se niega si hay un equipo incompatible, si se declararon más equipos de los que aparecen, o si el inventario tiene más de 7 días.
Un equipo que ya no se usa se excluye con `--retirado "Equipo 2=motivo"`; el motivo queda publicado, así que no debe llevar nombres.
El inventario y la activación nombran «Equipo 1», «Equipo 2»…: nunca salen identificadores de equipos ni de personas.

**Inventario del 23-Dic-2026 (13:05 UTC, solo lectura).** Ninguno de los dos equipos que han enviado registros es compatible:

| Equipo | Visitas | Formato | Registros | Último envío (Nicaragua) |
|---|---|---|---|---|
| Equipo 1 | 1.14.1 | 1 | 59 | 22-Dic-2026 · 18:17 |
| Equipo 2 | 1.10.0 o anterior | 0 | 1 | 19-Dic-2026 · 13:49 |

**Inventario del 24-Dic-2026 (17:12 UTC, solo lectura).** El Equipo 1 ya es compatible:

| Equipo | Visitas | Formato | Registros | Último envío (Nicaragua) |
|---|---|---|---|---|
| Equipo 1 | 1.19.0 | 2 | 70 | 24-Dic-2026 · 09:19 |
| Equipo 2 | 1.10.0 o anterior | 0 | 1 | 19-Dic-2026 · 13:49 |

La activación sigue pendiente: falta que el Equipo 2 envíe un cambio con 1.19.0 o posterior, o declararlo retirado, y la cantidad
real de equipos en uso.

## 7. Reversión

**Primera opción, apagar:** `node tools/activar-f4.mjs --apagar --escribir`, subir versión y publicar. Las fotos nuevas vuelven a
subirse solas con su original. Las que estaban solo en el teléfono **siguen ahí y no se suben solas**; se pueden subir como
original. Las copias ya subidas siguen siendo válidas.

**Segunda opción, volver a 1.18.0:** `tools/preparar-reversion.mjs df984d9 …`. No se pierde nada y lo retenido no se sube, pero esa
versión no avisa cuando usa una copia ni permite elegir. Conviene solo si falla algo ajeno a F4.

Ninguna restaura una base antigua ni borra registros o archivos.
