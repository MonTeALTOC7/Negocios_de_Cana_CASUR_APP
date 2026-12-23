# Visitas 1.16.0 · Dibujos sobre la foto y etiqueta por datos (F3.1)

App Maestra 1.9.0. Parte de Visitas 1.15.0 (`3e4e0f0`). No cambia IndexedDB (v5), Supabase, el Worker ni R2.
Diseño: `docs/VISITAS_UX05_F3_DISENO.md`, secciones 1 y 2.

## Dibujar

- Flecha, círculo, trazo libre y texto corto, con el dedo. Se mueven, cambian de tamaño, se quitan y se deshacen.
- **La foto original no cambia.** Los dibujos se guardan aparte, como datos de la foto (`annotations`), en proporciones.
  Por eso caen en el mismo punto en la pantalla, la etiqueta y el informe, también en fotos giradas.
- Salir a mitad deja un borrador. Cancelar no crea ni cambia nada.
- Se sincronizan con el registro de la foto. No se vuelve a subir ni a descargar el archivo.
- Límite: 30 figuras y 16 KB por foto. Si el historial de la foto creciera demasiado, se compactan solo los dibujos
  anteriores; los textos no.

## Etiquetar y compartir

- Doce datos que se encienden y apagan, con vista previa. Dos plantillas: **Productor** (sin diagnóstico, coordenadas ni
  responsable) e **Interna**. Un dato vacío no deja título ni espacio.
- **Compacta, Técnica y Sin mapa** se conservan y salen idénticas a 1.15.0. Quien ya había elegido una, la mantiene.
- Con varias recomendaciones, la aplicación pregunta. No las une ni escoge una en silencio.
- Tamaños: **Liviana**, **Resolución original** (JPEG de calidad alta) y **Sin pérdida** (PNG). También se comparte el
  archivo original, con los mismos bytes de la cámara.

## Las diez condiciones de publicación

Autorizadas el 22-Dic-2026 y vigentes para F3: (1) no reaparece un registro eliminado; (2) pruebas automáticas completas;
(3) Release Gate en verde; (4) conservar Supabase, R2, IndexedDB y colas; (5) misma dirección, cuenta y servidor; (6) no
limpiar ni borrar datos de producción; (7) reversión sin pérdida; (8) sin pruebas manuales, documentando los riesgos; (9)
detenerse ante un riesgo material; (10) presupuesto adicional US$0.

## Pruebas

En entornos aislados y con datos sintéticos.

| Control | Resultado |
|---|---|
| Unitarias | 387 pruebas, sin fallos ni omitidas |
| Servidor de prueba (PostgreSQL, permisos, Worker y R2 locales) | 198 de 198 |
| 23 recorridos de navegador, incluido el nuevo `tools/qa-visitas-f3.cjs` | Todos aprobados |
| Variantes fijas frente a 1.15.0 | 12 combinaciones, byte por byte idénticas |
| Convivencia con 1.10.0, 1.11.0, 1.12.0, 1.13.0, 1.14.0, 1.14.1 y 1.15.0 | Editan la foto y conservan los dibujos; original intacto |
| Actualización con dos ventanas abiertas | 6 de 6 |

**No comprobado:** teléfono Android real, aplicaciones de mensajería y el esquema real de Supabase. Todo corrió en Chromium.
Un equipo con una versión anterior no muestra los dibujos, pero los conserva. Si ese equipo resuelve un conflicto de la
misma foto, puede quedar la versión del servidor sin el dibujo más reciente.

## Reversión

El código anterior se vuelve a publicar con un número mayor. No toca datos ni restaura ninguna base:

```bash
node tools/preparar-reversion.mjs 3e4e0f0 ../reversion-1-9-1 1.9.1 1.16.1
```

Se copia esa carpeta sobre una rama nacida de `main` y se activa con una PR. Los dibujos dejan de verse, pero siguen
guardados en cada foto. Reemplaza a `claude/visitas-reversion-1-8-1`, cuyo número ya es menor.
