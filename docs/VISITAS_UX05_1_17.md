# Visitas 1.17.0 · Evidencia rápida en una pantalla y «Por ordenar» (F3.2)

App Maestra 1.10.0. Parte de Visitas 1.16.0 (`9590de9`). No cambia IndexedDB (v5), Supabase, el Worker ni R2.
No agrega datos nuevos a ningún registro.

## Evidencia rápida

- La foto se guarda al tomarla. A la vista quedan la suerte, el texto, la categoría, **Dibujar**, **Guardar** y **Guardar y
  compartir**; los dos últimos no se ocultan al desplazar la pantalla.
- **Más** contiene el resto: crear hallazgo, vincular, etiqueta para descargar, original, informe, historial y eliminar. No
  se quitó ninguna función.
- **Varias fotos seguidas** («Otra foto») heredan la suerte y la categoría, sin volver a preguntar. El texto y los dibujos
  son de cada una. Una tira de miniaturas permite pasar de una a otra.
- Al corregir la suerte de una foto, la aplicación **ofrece** corregir las demás de la misma captura. No lo hace sola.
- Las reglas de ubicación no cambian: una foto antigua de la galería no toma la ubicación actual, y si el destino elegido
  contradice al GPS se pregunta antes de guardar.

## Por ordenar

En Evidencias, reúne las fotos sin suerte, sin vínculo o sin descripción, con la cantidad de cada grupo. Solo las muestra.

## Pruebas

En entornos aislados y con datos sintéticos.

| Control | Resultado |
|---|---|
| Unitarias | 387 de 387, ninguna omitida |
| Servidor de prueba | 198 de 198 |
| 23 recorridos de navegador; `tools/qa-visitas-f3.cjs` suma la sección «evidencia» | Todos aprobados |
| Convivencia con 1.10.0 a 1.15.0 y actualización con dos ventanas | Todas aprobadas |

**Pruebas adaptadas** porque cambió la pantalla, sin quitar comprobaciones: cinco recorridos abren «Más» antes de usar la
etiqueta para descargar, el informe, los vínculos, el historial o eliminar.

**No comprobado:** teléfono Android real, su cámara y su galería. Todo corrió en Chromium.

## Reversión

```bash
node tools/preparar-reversion.mjs 9590de9 ../reversion-1-10-1 1.10.1 1.17.1
```

Se copia esa carpeta sobre una rama nacida de `main` y se activa con una PR. No toca datos.
