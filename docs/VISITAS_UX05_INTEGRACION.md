# Integración de las PR #85 a #88

**Estado (22-Dic-2026):** el propietario autorizó publicar todo junto, con una corrección previa (1.14.1). Lo vigente está en
`docs/VISITAS_UX05_PUBLICACION.md`; este documento queda como registro del ensayo. El commit `df2f561` se reemplaza por el
de la PR de integración, que lo contiene.

## Recomendación

**Una sola integración a `main`, con el commit exacto `df2f561` y la opción «Create a merge commit».** Publica una vez,
de Visitas 1.10.0 a 1.14.0. Nunca usar «Squash and merge» ni «Rebase and merge».

## Por qué el árbol final queda garantizado

Las cuatro PR forman una línea recta que nace del `main` actual (`8e0612a`), sin bifurcaciones:

| PR | Entrega | Commit revisado | Árbol | Commits acumulados |
|---|---|---|---|---|
| [#85](https://github.com/MonTeALTOC7/Negocios_de_Cana_CASUR_APP/pull/85) | F0 y F1 · 1.11.0 | `aff6254` | `b94afa62` | 3 |
| [#86](https://github.com/MonTeALTOC7/Negocios_de_Cana_CASUR_APP/pull/86) | F2.1 · 1.12.0 | `3a36ec9` | `0f309a98` | 7 |
| [#87](https://github.com/MonTeALTOC7/Negocios_de_Cana_CASUR_APP/pull/87) | F2.3 · 1.13.0 | `50e1177` | `835afa6c` | 9 |
| [#88](https://github.com/MonTeALTOC7/Negocios_de_Cana_CASUR_APP/pull/88) | F2.2 · 1.14.0 | `df2f561` | **`63a86cde`** | 11 |

El árbol es la huella de todos los archivos. Si el de `main` después del merge es
`63a86cde5ec6a8be8f1102940b16c43ef685d658`, lo publicado es idéntico, byte por byte, a lo revisado.

## Alternativas ensayadas

| Forma | Árbol final | Trazabilidad | Publicaciones | Resultado |
|---|---|---|---|---|
| **A. Un merge de `df2f561`** | Idéntico | 11 commits intactos | **1** | **Recomendada** |
| B. Cuatro merges en orden | Idéntico, también en cada paso | 11 commits intactos | 4 seguidas | Segura, pero los equipos podrían quedarse en una versión intermedia |
| C. «Squash» de la #85 y después la #86 | **Conflictos en 21 archivos** | Se pierde | — | Descartada |

«Rebase and merge» no se ensayó: reescribe los commits, así que ya no serían los revisados.

## Procedimiento

Cada paso requiere el anterior. **Los pasos 3 y 5 necesitan tu autorización expresa.**

1. **Aceptación en Android** con `docs/VISITAS_UX05_ACEPTACION_ANDROID.md`.
2. **Congelar.** Comprobar que `main` sigue en `8e0612a` y las cuatro PR en los commits de la tabla.
3. **Abrir una PR de integración** hacia `main`, desde una rama nueva que apunte a `df2f561`, sin commits agregados. Al abrirse corre el Release Gate completo de GitHub. Cambiar la base de la #88 no serviría: ese cambio no lo dispara, y lanzarlo a mano omite el control de versiones.
4. **Auditoría** de esa PR, con el Release Gate en verde.
5. **Merge** con «Create a merge commit». Antes, cambiar la base de las PR #86, #87 y #88 a `main`, para que GitHub pueda reconocerlas como integradas. Si no lo hace, se cierran con un comentario que apunte a la integración.
6. **Comprobar el árbol** antes de avisar a los usuarios:

   ```bash
   git fetch origin main && git rev-parse origin/main^{tree}
   ```

7. **Comprobar la publicación:** App 1.7.8 y Visitas 1.14.0. Después, actualizar los equipos según `docs/VISITAS_UX05_PERMISOS_Y_EQUIPOS.md`.
8. **Conservar las ramas** y marcar `main` con la etiqueta `visitas-1.14.0`.

### Si `main` cambió en el paso 2

El árbol ya no puede ser el mismo, porque incluirá lo nuevo de `main`. Entonces:

1. Unir `main` en la rama de integración con un merge, sin reescribir commits.
2. Comprobar que la diferencia con `df2f561` contiene **solo** los cambios de `main`.
3. Repetir todas las pruebas y publicar una vista previa del commit nuevo. Ese pasa a ser el árbol revisado.

### Si se autoriza una corrección antes de publicar

`docs/VISITAS_UX05_PERMISOS_Y_EQUIPOS.md` recomienda una. Iría en una PR sobre la #88, con sus pruebas y su vista
previa, y su commit reemplaza a `df2f561` en este plan. Lo demás no cambia.

## Control de funcionalidades

El árbol idéntico garantiza que no falta nada de lo revisado. Lo revisado se comprobó en `df2f561` con: control de
publicación local, 370 pruebas unitarias, 198 del backend, 507 comprobaciones en 20 recorridos de navegador, 18 de
compatibilidad con 1.10.0 y 6 de actualización. Ninguna omitida ni desactivada.

## Volver atrás

La aplicación instalada rechaza un número de App menor. Por eso revertir es **publicar hacia adelante** el código
anterior con App 1.7.9 o superior.

- No se pierden registros, vínculos ni originales. La base local y el servidor no cambian de formato.
- En 1.10.0 vuelven a verse las fotos que estaban en la papelera, porque esa versión no la conoce.
- Los borradores sin terminar quedan guardados, pero 1.10.0 no los muestra.

## Documentos y pruebas posteriores

Esta guía, el diseño de F3 y las pruebas nuevas están en la rama `claude/visitas-ux05-aceptacion-f3`, encima de
`df2f561`. No cambian la aplicación. Se integran después, aparte, para no mover el commit que estás probando.
