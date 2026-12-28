# Cosecha 2.9.0 · Resumen de la zafra, lotes por confirmar y datos que llegan solos

**App Maestra 1.27.0 · Cosecha 2.9.0 · Maestro V1.13.2.** Publicada el 28-Dic-2026 (PR #121, `main` `ce28496`). Ninguna fórmula, decisión guardada ni dato oficial cambia. La base local conserva su versión y su contenido.

## Resumen de Avance (`views-avance.js`)

Reemplaza el cuadro azul. Las cifras son las de `results.js`, las mismas de las tablas y los informes, y responden al ámbito y al filtro de entregas.

| Grupo | Qué dice | De dónde sale |
|---|---|---|
| Avance de la zafra | Toneladas ingresadas de las estimadas; hectáreas cosechadas de las programadas; lotes finalizados, en cosecha y pendientes | Las hectáreas son las confirmadas al finalizar un lote. No se deducen de las toneladas ni se cuenta el área de un lote que sigue en cosecha |
| Resultado de lo finalizado | TCH y toneladas: estimado, real, diferencia y variación | Solo finalizados con área confirmada, contra la estimación de esos mismos lotes. El TCH es toneladas ÷ hectáreas del conjunto, nunca un promedio |
| Seguimiento | Lo ingresado de lotes en cosecha; lotes, área y toneladas estimadas pendientes; saldo; reestimado de diciembre | «Pendientes» es lo estimado de los lotes sin empezar. «Saldo» es la estimación total menos lo ingresado: no coinciden, y por eso van aparte |

Un lote cosechado fuera del plan no entra en el porcentaje de área: se dice al lado. En CASUR general, las toneladas ingresadas incluyen los boletos sin conciliar, como antes.

## Lotes por confirmar para cosecha

Es la misma regla de `program.js`: un lote del plan oficial que diciembre clasificó fuera de molienda o dejó con área cero. La alerta muestra productor, finca, lote, área, TCH y toneladas estimadas,
clasificación de diciembre, motivo y las dos opciones que ya existían. No excluye nada, no cambia el plan y se puede volver atrás.

## Datos que llegan solos

En la App 1.27.0 vienen sin activar: la app no llama a ningún servidor y trabaja como en la 2.8.0. La App 1.28.0 los activa (abajo). Arquitectura, puesta en marcha y reversión: `infra/cosecha/README.md`.

- `sync.js`: consulta pública, descarga incremental, cadena de verificación y aplicación en una sola transacción. Publicar exige una cuenta dada de alta.
- `official.js`: un equipo que no administra calcula solo con lo publicado; lo propio queda guardado aparte. `db.js` lo aplica también para la ficha del Maestro.
- `auto.js`: comprueba al abrir la app, aunque no se entre a Cosecha.
- Primera publicación: muestra qué se va a publicar y no deja hacerlo sin un respaldo que la app volvió a leer y comparó.
- Un administrador con la sesión vencida sigue viendo y guardando lo suyo; se publica al volver a entrar.
- Una revisión independiente encontró, antes de activar, carreras entre ventanas al entrar, publicar o salir, y que una publicación en varias tandas podía verse a medias. Corregido y con pruebas.

### Activación (App 1.28.0 · Cosecha 2.9.1, publicada el 28-Dic-2026, PR #123)

`core/harvest/sync-config.js` lleva la dirección del proyecto y su clave pública, la misma que ya usa Riego. **Solo funciona en la dirección publicada:** una copia local, de prueba o de otro sitio
trabaja sin servicio, así que ninguna prueba puede leer ni escribir los datos reales. Se publicó después de provisionar el servidor con autorización expresa. Ocho verificaciones positivas, un administrador existente, lectura pública de estado y traer HTTP 200, y huellas de las 32 tablas anteriores intactas. Solo se agregó cosecha_api a los esquemas expuestos. PR #123 fusionada en main 1ecbd285; 427 archivos idénticos y actualización 35/35 en el sitio real (run 52363085256). No se escribió ningún pesaje de prueba. El propietario hizo la primera publicación el 28-Dic-2026 desde su computadora principal e informó que un teléfono mostró las mismas cifras.

Antes de tocar el servidor se verificó la migración con PostgREST auténtico (13.0.7 y 14.12) y PostgreSQL 15, 16 y 17, con los permisos limitados del panel. El SQL de la migración no cambió. Se
corrigió lo que lo acompaña: la reversión usaba órdenes que el panel no entiende y su orden dejaba sin API a todos los módulos; el alta no avisaba si el correo estaba mal; la verificación no
detectaba un pegado sin la última línea.

Una segunda revisión, sobre esta versión, encontró y se corrigió:

- «Dejar de administrar» cerraba todas las sesiones de la cuenta, también la de Visitas en otros equipos. Ahora cierra solo la de ese equipo.
- Con el servicio activo y nada publicado, Avance decía «Datos actualizados» y dejaba de avisar que el equipo tenía datos sin publicar. Ahora dice «Todavía no hay datos publicados» y cuántos datos
  están solo ahí; un equipo de consulta con registros propios sin uso también lo dice en Avance.
- En un equipo que nunca había abierto el Maestro, la comprobación al abrir la app no llegaba a hacerse: dependía de un archivo de Cosecha todavía sin preparar. Ese archivo pasó a `core/harvest/valid.js`.
- La pantalla de primera publicación avisa que lo publicado es público, incluidos los textos que se escriben.
- El apagado de emergencia no pasaba las pruebas. Ahora se prueban siempre los dos estados, activo y apagado.

Consumo estimado: 20 equipos abiertos 10 horas por día hacen unas 144,000 consultas al mes, entre 0.2 y 0.4 GB de los 5 GB del plan.

Pruebas de la 1.28.0: unitarias 632, `backend-cosecha` 66 y `qa-cosecha-maestro` 37, que ahora recorre la configuración real con el servicio atendido por un servidor local. Reversión:
`node tools/preparar-reversion.mjs aa78acb CARPETA 1.29.0 1.22.2`.

## Pruebas

De la 1.27.0: unitarias 630, `qa-cosecha` 93, `qa-cosecha-app` 20, `qa-cosecha-generacion` 11, `backend-cosecha` 62 y `qa-cosecha-maestro` 35. Esta última levanta una computadora que administra, un teléfono y una tableta
sin cuenta y otro equipo con datos propios, contra PostgreSQL local. En la 1.28.0 se verificó la lectura pública contra Supabase real vacío; después el propietario publicó los datos reales y confirmó su recepción en un teléfono. No se probó sin conexión en un teléfono real, en Microsoft Excel ni en papel.

## Reversión

La vigente es la de la sección «Activación». Mientras lo publicado era la 1.27.0 valía `node tools/preparar-reversion.mjs 734690b CARPETA 1.28.0 1.22.2`; con la 1.28.0 publicada ese número ya no sirve. Los datos se conservan.
