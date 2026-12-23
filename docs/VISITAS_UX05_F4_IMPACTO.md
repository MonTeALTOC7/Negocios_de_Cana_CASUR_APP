# F4 · Impacto técnico para autorizar

**Estado: F4.1 y F4.2 autorizadas y desarrolladas el 23-Dic-2026, apagadas (`docs/VISITAS_UX05_1_19.md`). F4.3 no está
autorizada. Decisión que cambió: si no se elige nada, no se sube nada.** Lo que sigue es la propuesta original. Se basa en el código y las migraciones del repositorio.
No consulté Supabase, R2 ni tus registros.

## Lo principal

**La mayor parte de F4 no necesita cambiar el servidor.** El actual ya acepta una copia optimizada como archivo de la foto.
Solo una opción, guardar la ficha de una foto **sin ningún archivo** en la nube, exige modificar Supabase.

Por eso propongo dividirla:

| Parte | Qué agrega | Servidor |
|---|---|---|
| **F4.1** | Copia optimizada de hasta 2.000.000 bytes para la nube; el original queda intacto en el teléfono | Sin cambios |
| **F4.2** | Elegir, foto por foto, si va a la nube la copia optimizada o solo una miniatura | Sin cambios |
| **F4.3**, opcional | Foto sin ningún archivo en la nube, ni siquiera la miniatura | **Migración M1 en Supabase** |

**Recomiendo autorizar F4.1 y F4.2, y dejar F4.3 fuera.** La miniatura, de unos 30 a 60 KB (estimación), permite que los
demás equipos vean de qué foto se trata, y todos los registros se sincronizan igual.

## Un cambio que tenés que conocer antes de decidir

**Hoy la nube guarda el original completo. Con F4, el original de las fotos nuevas queda solo en el teléfono que las tomó.**
Si ese teléfono se pierde, se daña o se borran los datos de la aplicación, queda la copia optimizada y el original no se
puede recuperar.

- Las fotos ya subidas conservan su original en la nube. F4 no las toca.
- Cada foto diría con claridad si el original está en este teléfono y qué hay en la nube.
- El respaldo que ya existe en Datos sigue siendo la forma de guardar los originales fuera del teléfono.
- Se puede ofrecer «Subir también el original» para fotos importantes. Tampoco necesita cambios en el servidor si se sube
  en lugar de la copia.

## Impacto por componente

| Componente | F4.1 y F4.2 | F4.3 |
|---|---|---|
| **Supabase, estructura** | Ninguno | Se reemplaza la función `visitas.records_guard()`. No cambia tablas ni registros |
| **Supabase, datos existentes** | Ninguno | Ninguno |
| **Worker** | Ninguno. Mantiene su límite de 25 MB por archivo | Ninguno |
| **R2** | Archivos nuevos más chicos. No se borra ni reemplaza ninguno | Igual |
| **Base del teléfono** | Sigue en v5; campos nuevos opcionales en las fotos nuevas | Igual |
| **Cola de envío** | Las fotos ya pendientes se envían como hoy, con su original | Igual |
| **Otros módulos** | Ninguno | Supabase es compartido con Riego e Inventario; M1 solo tocaría el esquema `visitas` |
| **Costo** | US$0 | US$0 |

### Almacenamiento

El servidor se detiene a los 8 GB, por debajo de los 10 GB gratuitos de R2 citados en el proyecto.

| Peso por foto | Fotos que caben en 8 GB |
|---|---|
| 6,9 MB, el promedio histórico que citaste | 1.159 |
| 2 MB, el máximo nuevo | 4.000 |
| 1 MB | 8.000 |

Son capacidades totales, no lo que te queda: el uso real se ve en Datos. En el teléfono, cada foto nueva ocuparía hasta 2 MB
más si se guarda también la copia. Propongo generarla al enviar y no conservarla, para no gastar ese espacio.

### Sincronización

- La foto declara dos huellas: la del original y la del archivo de la nube. La aplicación ya sabe leerlas desde Visitas
  1.11.0, pero todavía no las escribe.
- Los demás equipos reciben la copia y la muestran como copia, nunca como original.
- Etiquetas, dibujos y fichas se siguen haciendo desde el original en el teléfono que lo tiene. En los demás, desde la copia.
- Cambiar después de «miniatura» a «copia optimizada» solo se puede hacer desde el teléfono que tiene el original.

## Riesgos

| Riesgo | Gravedad | Medida |
|---|---|---|
| **Un equipo con Visitas 1.10.0 o anterior** puede perder su original local si recibe una foto que ahora describe una copia | Alta | No activar F4 hasta que todos los equipos tengan 1.11.0 o posterior. Las fotos que ya existen nunca pasan a copia |
| Pérdida del teléfono con originales únicos | Alta | Aviso visible, respaldo, y opción de subir el original |
| La copia pierde detalle | Media | Se prueba calidad y tamaño; el original no se toca |
| Un teléfono modesto tarda o no puede generar la copia | Media | De a una foto. Si falla, la foto queda pendiente y con aviso; no se sube nada distinto de lo elegido |
| M1 pisa una función que en producción puede ser distinta de la del repositorio | Alta, solo F4.3 | Comparar antes la función real y detenerse si difiere |

## Reversión

- **F4.1 y F4.2:** se apagan con un interruptor en una versión nueva. Las fotos vuelven a subirse como hoy y las copias ya
  subidas siguen siendo válidas. La versión a la que se vuelva debe ser 1.11.0 o posterior.
- **F4.3:** M1 solo se puede revertir si no quedó ninguna foto sin archivo. El guion lo comprobaría y se detendría.

## Pruebas previstas

En PostgreSQL, Worker y navegador aislados, con fotos sintéticas: huella del original idéntica antes y después; ninguna
copia de más de 2.000.000 bytes; fotos horizontales, verticales y rotadas; envío interrumpido y retomado; dos equipos con
elecciones distintas; fotos anteriores sin cambios; convivencia con cada versión desde 1.11.0, y el caso peligroso de la
1.10.0. En un Android real no puedo comprobar la memoria ni el tiempo: quedaría escrito como riesgo.

## Lo que necesito que decidas

| # | Pregunta | Recomendación |
|---|---|---|
| **F4-D1** | ¿Autorizás F4.1 y F4.2, sin cambios en el servidor? | Sí |
| **F4-D2** | ¿Qué va a la nube si no elegís nada? | La copia optimizada |
| **F4-D3** | ¿Aceptás que el original de las fotos nuevas quede solo en el teléfono, con aviso y con la opción de subirlo? | Sí. Si preferís no correr ese riesgo, la nube seguiría recibiendo originales y se llenaría antes |
| **F4-D4** | ¿Todos los equipos que usan Visitas ya abrieron la aplicación actualizada? | Es requisito para activar F4 |
| **F4-D5** | ¿Hace falta F4.3, fotos sin ningún archivo en la nube? | No, por ahora |
