# Visitas 1.18.0 · Comunicar al productor (F3.3)

App Maestra 1.11.0. Parte de Visitas 1.17.0 (`b73b36d`). No cambia IndexedDB (v5), Supabase, el Worker ni R2, y no usa
servicios nuevos. La ficha se genera en el teléfono, también sin conexión, y no se guarda en la nube.

## Qué hace

- **Comunicar al productor**, desde un hallazgo, una visita, una atención o una recomendación. Se elige ficha en PDF, fotos
  etiquetadas, ambas o solo el mensaje.
- **Ficha de atención** en tamaño carta y con texto seleccionable: foto con sus dibujos, observación, diagnóstico y
  recomendación. Cultivo y mapa son opcionales. Lo que no tiene datos no aparece. Lleva hasta cuatro fotos por registro, sin
  recortarlas; se elige cuáles.
- **Mensaje** con las palabras exactas de lo registrado. Se puede editar antes de enviarlo sin cambiar el registro.
- Si el teléfono no permite compartir, la aplicación lo dice y ofrece descargar y copiar. Nunca afirma que se envió.
- **Constancia:** después de compartir pregunta «¿Se lo comunicaste al productor?». Guarda fecha, medio, quién y el texto
  comunicado. Si la recomendación cambia después, lo avisa. «Todavía no» no guarda nada.
- Si una foto no se puede leer o falta el mapa, lo dice antes de compartir. Si editaste el mensaje, aclara que la constancia
  guarda la recomendación registrada.
- **Firma opcional** (nombre, cargo y teléfono) desde Configuración. Apagada por omisión y propia de cada equipo.
- La «Ficha de seguimiento técnico» se llama **«Ficha de seguimiento»** y se conserva como documento interno.

## Datos

La recomendación gana un campo opcional, `communications`: lista de `{at, by, id, rev, via, text}`. Se suma y nunca se
reemplaza; ante un conflicto entre dos equipos se conservan las constancias de ambos. Las versiones anteriores no lo
muestran, pero lo conservan al editar. Los registros existentes no se tocan.

`modules/visitas/vendor` contiene copias idénticas del generador de PDF y las fuentes que ya usa Producción, con sus
licencias. La instalación crece cerca de 575 KB. El módulo de Producción no cambió.

## Pruebas

En entornos aislados y con datos sintéticos.

| Control | Resultado |
|---|---|
| Unitarias | 397 de 397, ninguna omitida |
| Servidor de prueba | 198 de 198 (ver nota) |
| `tools/qa-visitas-f3.cjs`, secciones «ficha» y «sinred» | 16 de 16. El texto se extrae del PDF y se compara carácter por carácter |
| Los demás recorridos de navegador | Todos aprobados |
| Convivencia con 1.10.0 a 1.17.0, y actualización | Todas aprobadas. El control A12 comprueba que las constancias sobreviven a una edición en la versión anterior |

**Prueba adaptada:** dos recorridos buscan el nombre nuevo de la «Ficha de seguimiento».

**Nota sobre el servidor de prueba:** en corridas anteriores no arrancó su PostgreSQL temporal en algunas pruebas. La causa,
reproducida, es que los puertos fijos de las pruebas (543xx a 547xx) están en el rango que Linux da a las conexiones
salientes; si uno está ocupado, PostgreSQL no inicia. Con esos puertos reservados en la máquina de pruebas pasó completa. No
se cambió ninguna prueba ni el código del servidor.

**No comprobado:** compartir desde un Android real, WhatsApp y el tiempo que tarda un teléfono modesto en generar la ficha.
En las pruebas, «compartir» es una función simulada del navegador.

## Reversión

```bash
node tools/preparar-reversion.mjs b73b36d ../reversion-1-11-1 1.11.1 1.18.1
```

Se copia esa carpeta sobre una rama nacida de `main` y se activa con una PR. No toca datos; las constancias quedan guardadas.
