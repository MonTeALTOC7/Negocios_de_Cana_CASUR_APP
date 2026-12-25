# Negocios de Caña CASUR

App Maestra (PWA) que integra en una sola aplicación los sistemas de campo de CASUR:
**Producción, TCH y Visitas, Riego, Insumos, Inventario y Seguimiento de Labores**, más un
área privada de **Conciliación** y un **Centro Maestro** de administración.

Se publica en **GitHub Pages** (sin servidor Node) con `index.html` en la raíz, es
**instalable** en Android, Windows y navegadores compatibles, y funciona **offline** en la
medida en que cada módulo lo soporte.

> Versión publicada: **App Maestra 1.14.0 · Visitas 1.21.0 · Producción (Maestro de Suertes) V1.8.3 · datos
> `2026.11.22-aforo.1102`** (aforo oficial 12-Oct-2026, consolidado 22-Nov-2026), del 24-Dic-2026, en
> https://montealtoc7.github.io/Negocios_de_Cana_CASUR_APP/ desde `main` `422b000`. Cambios: `docs/CHANGELOG.md`.
> Arquitectura: `docs/ARCHITECTURE.md`.
>
> **Para retomar el desarrollo** (Claude Code, Codex o una persona): `AGENTS.md` y `docs/VISITAS_CONTINUIDAD.md`.

---

## Módulos

| Módulo | Descripción | Estado |
|---|---|---|
| Maestro de Suertes | Cronológico, Histórico y mapa agrícola de suertes CASUR (VF54.8) | **Integrado VF54.8** · datos vía Adaptador SIAGRI · geometría de solo lectura |

> **⚠️ `modules/produccion/data/` es contenido VERSIONADO de forma independiente del código.**
> `cronologico.json/js`, `historico.json/js` y `version.json/js` cambian con cada publicación de
> datos (Administrador SIAGRI → "Paquete solo datos para GitHub"), a un ritmo distinto del código
> de la app (VF54.8). **Al publicar un ZIP nuevo de la App Maestra (código), NO reemplaces
> `modules/produccion/data/` con una copia antigua** empaquetada por error — eso provocaría un
> downgrade de datos. Desde el **Hotfix 4.4.3**, el propio Service Worker raíz (`sw.js`)
> resuelve una **generación completa y coherente** de los 6 archivos (versión+cronológico+
> histórico) y **nunca activa** una publicación igual, anterior o incoherente a la última
> buena conocida — la protección actúa a nivel de red, antes de que el código de Producción
> llegue a ejecutarse, e incluye migración segura desde cachés de fases anteriores. Por eso
> un downgrade accidental del ZIP de código **no llega a aplicarse** en los dispositivos que
> ya tengan una versión de datos más nueva — pero **verifica igualmente antes de publicar** que
> `modules/produccion/data/` en el ZIP corresponda a la versión de datos más reciente disponible en
> el workspace; si el workspace tiene una versión de datos más nueva que la base del ZIP de código,
> conserva esa más nueva (no la sobrescribas, y no inventes/regeneres datos si no están disponibles).

| Estimador TCH | Estimación TCH, biometría, visitas y fotografías (v2.7.2) | **Integrado v2.7.2 (Fase 3)** · cámara/GPS: validar en dispositivo |
| Riegos Ejecutados | Seguimiento de riegos por productor (v6, Supabase) | **Integrado (Fase 6)** · fuente/backend Supabase propios |
| Insumos Entregados Productores | Fertilizantes, herbicidas e insumos entregados (v1.0) | **Integrado (Fase 5)** · fuente/Maestro propios (conexión al Maestro Central en Fase 5.1) |
| Inventario Pansaco | Kardex, entradas y salidas · Pansaco (v1.4.0, Supabase) | Placeholder → Fase 7 |
| Seguimiento de Labores · Prefacturas | Labores manuales y mecanizadas (operativo, público) | Placeholder → Fase 8 |
| Administrador SIAGRI | Convertidor Cronológico Maestro (en Centro Maestro) | **Integrado v1.1.0 (Fase 2)** |
| Conciliación de Cobros | Área privada (datos económicos) | Placeholder → Fase 8 |

Detalle en `docs/MODULES.md`.

## Instalación (usuario final)

1. Abre la app en el navegador (Chrome/Edge en Android o PC).
2. Menú del navegador → **Instalar app** / **Añadir a pantalla de inicio**.
3. Se instala **una sola** PWA (no seis). El icono es el de Negocios de Caña CASUR.

## Funcionamiento offline

- El **shell** (inicio, navegación, Centro Maestro) funciona sin conexión.
- La referencia geográfica mínima (manifest y cuatro zonas) se prepara automáticamente con red;
  offline conserva polígonos, etiquetas y controles locales aunque no haya tiles satelitales/OSM.
- Cada módulo es offline según su propia naturaleza: los locales (Producción, TCH, Insumos,
  Labores) funcionan offline; los que usan **Supabase** (Riego, Inventario) requieren red para
  sincronizar, con cola offline donde ya existe.
- Un único **Service Worker raíz** administra la caché del shell y **nunca borra** la caché de
  los módulos (ver `docs/ARCHITECTURE.md` §4).

## Publicar (propietario)

Ver `docs/DEPLOY_GITHUB_PAGES.md`. En resumen: subir el contenido de este proyecto a la raíz
del repositorio `Negocios_de_Cana_CASUR`, activar GitHub Pages, y quedará en
`https://<usuario>.github.io/Negocios_de_Cana_CASUR/`.

## Qué es privado

- El home normal muestra solo módulos públicos.
- **Conciliación** (montos, tarifas, prefacturas) está en el **área privada**, tras desbloqueo
  con PIN desde la pestaña *Privado*.
- **Aviso:** en v1.0 el PIN evita accesos accidentales, **no** es cifrado. La separación real
  de datos económicos llega con Supabase + RLS (Fase 8+). Ver `docs/ARCHITECTURE.md` §5.

## Actualizar la versión

- App Maestra: mantener sincronizados `APP_VERSION` en `core/versions/versions.js`, `sw.js` y el
  fallback visible de `index.html`; el test de consistencia valida los tres valores.
- Módulos: cada uno tiene su versión en `core/versions/versions.js` (independiente).
- Al desplegar una versión nueva del SW, la app avisa "Nueva versión disponible" y el usuario
  decide cuándo actualizar (sin recargas que descarten trabajo).

## Estructura

```
index.html · manifest.webmanifest · sw.js   → PWA (raíz)
core/       → registro de módulos, navegación, permisos, versiones, almacenamiento, estado
modules/    → módulos públicos (iframe aislado)
private/    → área privada (conciliación)
master/     → centro maestro + convertidor SIAGRI + datos oficiales
shared/     → estilos, componentes, iconos, utilidades
docs/       → auditoría, arquitectura, módulos, despliegue, pruebas, changelog
```

## Tecnología

HTML + CSS + JavaScript **vanilla** (módulos ES), **sin bundler ni paso de build**. Elegido
así a propósito para que funcione directo en GitHub Pages y sea fácil de mantener desde
distintas herramientas (Claude, ChatGPT Codex) sin dependencias frágiles.

## Desarrollo: informes PDF/PNG (norma obligatoria)

Todo cambio a un exportador de informes debe cumplir el **estándar editorial permanente**
[`docs/ESTANDAR_EDITORIAL_INFORMES.md`](docs/ESTANDAR_EDITORIAL_INFORMES.md): minimalismo informativo ejecutivo.
Sus reglas son:
- Los KPI muestran solo etiqueta, valor y unidad.
- No se imprimen columnas de Excel, archivos fuente, versiones, fórmulas ni textos metodológicos.
- El pie lleva solo «Negocios de Caña · CASUR» y la numeración.
- La trazabilidad se queda en el código, las pruebas y la documentación técnica.

La prueba editorial de `tools/qa-informes.cjs` debe quedar en verde.

## Documentación

- `docs/INTEGRATION_AUDIT.md` — auditoría técnica de los 7 sistemas.
- `docs/ARCHITECTURE.md` — arquitectura, migración, riesgos, SW, privacidad, pruebas.
- `docs/MODULES.md` — detalle por módulo.
- `docs/DEPLOY_GITHUB_PAGES.md` — cómo publicar.
- `docs/TEST_PLAN.md` — plan de pruebas y checklist.
- `docs/ESTANDAR_EDITORIAL_INFORMES.md` — norma editorial permanente de los informes PDF/PNG.
- `docs/CHANGELOG.md` — historial de versiones.
