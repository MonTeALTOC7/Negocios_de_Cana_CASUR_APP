# Instrucciones para agentes (Claude Code, Codex)

App Maestra CASUR: PWA en JavaScript sin compilación, con nueve módulos. **GitHub Pages publica `main`: fusionar es publicar.**
La usan personas con datos reales en sus teléfonos.

**Antes de tocar nada, leé `docs/VISITAS_CONTINUIDAD.md`**: § 1 dice qué está publicado y § 6 qué falta y qué necesita autorización.
Respondé en español. El repositorio es público: no escribas nombres, correos, claves ni identificadores de equipos o usuarios.

## Límites

Sin autorización expresa del propietario **para esa acción concreta**, no se puede:

- fusionar una PR ni publicar. La autorización vale solo para la PR y el commit nombrados;
- cambiar Supabase, el Worker, R2 o el esquema de IndexedDB (`casur-visitas` v5). Supabase lo comparten Riego e Inventario;
- escribir en producción. Las consultas también se piden, van en `begin transaction read only` y no devuelven identificadores;
- borrar, comprimir, reemplazar o migrar fotografías, o liberar espacio;
- activar F4 (`modules/visitas/js/f4-activation.js`);
- contratar servicios o generar costos: el presupuesto adicional es US$0.

Las diez condiciones de publicación vigentes:

1. Un registro eliminado no reaparece por la resolución de conflictos.
2. Se ejecutan todas las pruebas: regresión, compatibilidad, sincronización, actualización y conservación de originales.
3. El Release Gate de GitHub está aprobado.
4. Se conservan los registros de Supabase, R2, IndexedDB y las colas pendientes.
5. No cambian la dirección de la aplicación, la cuenta, la configuración ni el servidor.
6. No se limpia, formatea, reinicia ni elimina ningún dato de producción.
7. Hay una reversión que no pierde datos ni restaura una base antigua sobre los registros actuales.
8. No se piden pruebas manuales ni previews al propietario. Se documenta lo que no se pudo verificar automáticamente.
9. Ante un riesgo material para los datos, se detiene la publicación.
10. Presupuesto adicional: US$0.

Nunca se omite, desactiva ni relaja una prueba para que pase, ni se baja su total esperado. Una suite NO EJECUTADA no está aprobada, y los
resultados se informan separados: aprobadas, fallidas, no ejecutadas y no aplicables. Las pruebas usan datos sintéticos y servidores locales.

## Cómo se trabaja

1. `git fetch origin main` y rama nueva desde ahí (`claude/…` o `codex/…`). Mirá las PR abiertas: no trabajes sobre la rama de otro
   agente. Las PR #18 y #23 a #45 son antiguas y de otros módulos; no se tocan sin pedido.
2. Cambios acotados al módulo pedido, conservando funciones, opciones y formatos.
3. Versión, solo si cambia la aplicación: `node tools/subir-version.mjs APP VISITAS cambios.json`.
4. `git add` de los archivos nuevos y después `node tools/runtime-assets.mjs --write` y `node tools/sync-versions.mjs`. Sin esto, el
   service worker no reparte los cambios. Hay que repetirlo tras cada edición de JS o CSS.
5. Pruebas: `python3 tools/bateria-visitas.py /tmp/qa`. Requisitos y estados en `docs/VISITAS_CONTINUIDAD.md` § 5. Si se agregan o quitan
   comprobaciones, se actualiza su total en `tools/bateria-visitas.json`. Para pedir una publicación solo sirve «BATERÍA COMPLETA APROBADA»,
   desde un clon limpio del commit que se propone (completo, sin `--depth`, y con `npm ci --prefix infra/visitas`).
6. Documento `docs/VISITAS_UX05_<versión>.md` (qué cambia, pruebas, riesgos, reversión), `docs/CHANGELOG.md` y § 1, 6 y 7 de la
   continuidad.
7. PR a `main` y pedido de autorización con el número de PR y el commit completo.

## Cómo se publica (ya autorizado)

1. Comprobar que el HEAD es el autorizado, que la base es `main` y que el Release Gate está aprobado.
2. Dejar esperando la prueba sobre el sitio real: `node tools/qa-modulos-actualizacion.cjs SALIDA --sitio URL SENAL`.
3. Fusionar (squash) indicando el `sha` autorizado. Esperar a que termine el despliegue de Pages.
4. `python3 tools/verificar-publicacion.py`: todos los archivos idénticos a `main`.
5. Crear el archivo SENAL: la prueba acepta la actualización y revisa los nueve módulos, con y sin conexión.
6. Si está autorizada la lectura, comparar la huella de los registros del servidor de antes y después.
7. Actualizar la continuidad e informar versión, commits, pruebas e integridad. Ese cambio va en otra PR, con su propia autorización.

Si la PR solo cambia documentación o herramientas, `releaseId` no cambia y no hay actualización que aceptar: los pasos 2 y 5 no aplican.
Antes de fusionar se comprueba que `core/`, `modules/`, `shared/`, `master/`, `private/` y la raíz publicada son idénticos a `main`.

**Reversión:** `tools/preparar-reversion.mjs`. Los teléfonos solo avanzan: el código anterior se publica con un número mayor.

## Trampas conocidas

- **Fallo intermitente abierto:** `compat-1.20.0-c` (C4b), sin causa identificada. Si aparece, seguí la continuidad § 6: guardar el registro
  antes de repetir. No lo des por resuelto porque la repetición pase.
- El Release Gate no tiene Chromium y omite las pruebas que lo usan: no reemplaza a la batería completa.
- `sha256` de una foto es la huella del archivo de la nube; `originalSha256`, la del original. Confundirlas puede borrar un original.
- Las versiones 1.10.0 en adelante conviven: un formato nuevo exige que todos los equipos sepan leerlo (`formats.js`).
- `modules/produccion/data/` tiene su propio ciclo de publicación: no reemplazarlo con una copia vieja.
- El Worker `casur-visitas-14-qa` y el bucket `casur-visitas-originales-desarrollo` **son los de producción**, pese al nombre.
- Los informes siguen `docs/ESTANDAR_EDITORIAL_INFORMES.md`, obligatorio. Fechas en DD-MMM-AAAA.
