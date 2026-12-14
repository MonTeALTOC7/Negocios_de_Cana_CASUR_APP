# Visitas UX01: rediseño visual empresarial (Visitas 1.7.0)

Rama `claude/visitas-ux01-dashboard`, desde `main` `cfe8f4e` (Visitas 1.6.6). Solo presentación: sin cambios en
modelos de datos, IndexedDB, sincronización, fotografías, respaldos, SQL, Worker ni infraestructura. No toca otros
módulos ni Maestro Central. Formularios, mapas, expedientes e informes quedan para fases posteriores.

## 1. Alcance

| Área | Cambio |
|------|--------|
| Cabecera | Petróleo oscuro (`--p9`) con logotipo, título y subtítulo en blanco. Chips de sincronización, GPS y menú translúcidos con estados legibles sobre fondo oscuro. `theme-color` `#0F2A33`. |
| Indicador de entorno | Sin cambios de visibilidad: franja ámbar bajo la cabecera, siempre visible. |
| Navegación lateral (≥ 1024 px) | Barra petróleo oscuro, grupos Trabajo · Consultas · Sistema, activo con fondo translúcido e indicador dorado, «Registrar» con círculo dorado. |
| Navegación móvil | Barra inferior petróleo oscuro, activo en blanco con indicador dorado, botón Registrar dorado. Contraste alto bajo el sol. |
| Fondo | Gris azulado `#E5EBEE`, en lugar de casi blanco. Las tarjetas blancas se separan con borde y una sombra mínima. |
| Contexto de finca | Banda institucional `--p8` con hacienda y suerte destacadas. Botones translucidos y «Elegir finca» en dorado. |
| Acciones principales | Familias con color semántico: evidencia (petróleo, acción primaria rellena), hallazgo (verde), visita (azul) y seguimiento (ocre). Franja lateral e icono teñido. |
| Indicadores de Gestión | Van **antes** de «Por completar». Cada indicador lleva icono, número protagonista y denominación legible, con un borde superior del color de su familia. Pendientes (seguimientos) en ocre y vencidos en rojo. Tres columnas en el teléfono, cinco en tableta y nueve en escritorio ancho. |
| «Por completar» | Filas compactas con icono de 32 px, en dos columnas desde 900 px. **Todos** los registros siguen visibles y el contador va en un chip ocre. |
| Gestión | Encabezado de página, pestañas con indicador dorado, filtros en petróleo. La búsqueda conserva un ancho útil en pantallas anchas. |
| Anchura | Inicio y Gestión usan hasta 1240 px en escritorio; el resto de pantallas conserva 980 px. |
| Táctil | Objetivos de al menos 44 px en el teléfono: períodos, navegación, indicadores, acciones, pendientes y búsqueda. |

No se usan degradados ni sombras decorativas. Toda la paleta procede de los tokens Petróleo CASUR existentes en
`visitas.css`; se añaden solo `--act-*` (familias), `--pend` y `--pend-bg`.

## 2. Marcado

- `views-main.js` (`viewHome`):
  - clases de familia `vc-act--*` en las acciones;
  - la sección `[data-kpis]` va antes de `[data-pending]`;
  - los indicadores llevan `.vc-stat__ic` y `data-fam`, y el de seguimientos `is-pend` si hay pendientes reales;
  - lista `vc-list--compact` y contador `data-pending-n`;
  - contenedor `vc-main--home`.
- `views-dossier.js` (`viewGestion`): `vc-pagehead` y `vc-main--wide`.

Se conservan todos los enlaces, cálculos, filtros de período (`homePeriod`) y selectores usados por las pruebas
(`.vc-card--pending`, `[data-kpis] .vc-stat`, `.vc-stats`).

## 3. Validación

Herramienta nueva: `node tools/qa-visitas-ux01.cjs BASE_URL OUT_DIR`. Prepara datos reales con el modelo:
- 11 hallazgos, de ellos 8 sin productor;
- 2 fotos sin identificar;
- recomendaciones, solicitud, atención y compromiso vencido;
- una visita formal;
- entorno de pruebas visible.

Comprueba en PC (1536 px) y en el teléfono (390 px, táctil):
1. Los indicadores van antes de «Por completar» y empiezan en la primera pantalla.
2. «Por completar» muestra todos los pendientes.
3. Indicadores con número, icono y denominación, con enlaces y cálculos intactos.
4. Filtros Hoy · 7 días · 30 días, que se recuerdan.
5. Cada acción principal lleva a su pantalla.
6. Navegación con sección activa, y hoja «Más» en el teléfono.
7. Indicador de entorno visible.
8. Gestión con pestañas, filtros y búsqueda.
9. Objetivos táctiles ≥ 44 px sin desborde horizontal.
10. Reapertura sin conexión (PWA) de Inicio y Gestión.

| Ejecución | Resultado |
|-----------|-----------|
| `main` 1.6.6 (antes) | 16/19. Fallan los indicadores después de «Por completar» (PC y teléfono) y los objetivos táctiles menores de 44 px |
| UX01 1.7.0 (después) | **19/19** |

Las capturas antes y después están en `docs/evidencias-visitas-ux01/` (`*-antes.jpg` y `*-despues.jpg`).

Regresión: ver la sección 5.

## 4. Versión

**Visitas 1.7.0 (MINOR).** La convención (`docs/VERSIONADO_Y_ACTUALIZACIONES.md`) reserva PATCH para «visual menor»
y MINOR para una capacidad nueva significativa compatible. UX01 cambia la identidad visual completa de la navegación,
la cabecera, Inicio y Gestión, y reordena el trabajo diario: los indicadores van primero y «Por completar» se compacta.
Es compatible: no cambia datos, almacenamiento ni sincronización. No es MAJOR, porque no hay ruptura ni migración.

Retorno: volver a 1.6.6 no requiere migración (IndexedDB v5 sin cambios).

## 5. Regresión

| Prueba | Resultado |
|--------|-----------|
| Raíz `node --test tests/*.test.mjs` | 280/280 |
| `qa-visitas` | 28/28 |
| `qa-visitas-solicitudes` | 10/10 |
| `qa-visitas-migracion` | 8/8 |
| `qa-visitas-163` | 12/12, sin errores JS |
| `qa-visitas-165` | 10/10 |
| `qa-visitas-166` (10 repeticiones) | 43/43 |
| `qa-visitas-f0` | 17/17, sin errores JS |
| `qa-visitas-sync` | 10/10 |
| `check-release-policy` | shell 1.7.0 → 1.7.1, visitas 1.6.6 → 1.7.0 |
| Release Gate local | OK (PWA 1.7.1 coherente) |

**App Maestra 1.7.1 (PATCH).** La política exige subir la versión de la app cuando cambian `core/versions/*`,
`core/module-registry/registry.js` o `sw.js`. Aquí solo cambia el catálogo de la nueva versión de Visitas y el
manifiesto offline. Se sigue el precedente de 1.6.2 (Producción V1.8.3). Se actualizan las cuatro pruebas que fijan la
versión de la app (`app-version`, `runtime-bundles`, `sw-bundle-transaction`).
