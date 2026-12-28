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

## Datos que llegan solos (sin activar)

`core/harvest/sync-config.js` está vacío: la app no llama a ningún servidor y trabaja como en la 2.8.0. Arquitectura, puesta en marcha y reversión: `infra/cosecha/README.md`.

- `sync.js`: consulta pública, descarga incremental, cadena de verificación y aplicación en una sola transacción. Publicar exige una cuenta dada de alta.
- `official.js`: un equipo que no administra calcula solo con lo publicado; lo propio queda guardado aparte. `db.js` lo aplica también para la ficha del Maestro.
- `auto.js`: comprueba al abrir la app, aunque no se entre a Cosecha.
- Primera publicación: muestra qué se va a publicar y no deja hacerlo sin un respaldo que la app volvió a leer y comparó.
- Un administrador con la sesión vencida sigue viendo y guardando lo suyo; se publica al volver a entrar.
- Una revisión independiente encontró, antes de activar, carreras entre ventanas al entrar, publicar o salir, y que una publicación en varias tandas podía verse a medias. Corregido y con pruebas.

## Pruebas

Unitarias 630, `qa-cosecha` 93, `qa-cosecha-app` 20, `qa-cosecha-generacion` 11, `backend-cosecha` 62 y `qa-cosecha-maestro` 35. Esta última levanta una computadora que administra, un teléfono y una tableta
sin cuenta y otro equipo con datos propios, contra PostgreSQL local. No se probó contra el Supabase real, en teléfonos reales, en Microsoft Excel ni en papel.

## Reversión

`node tools/preparar-reversion.mjs 734690b CARPETA 1.28.0 1.22.2`. Los datos se conservan.
