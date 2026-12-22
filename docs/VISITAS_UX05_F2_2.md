# Visitas UX05 · F2.2: vincular desde los dos extremos

**Candidata:** Visitas 1.14.0 · App Maestra 1.7.8. **Sin merge y sin publicar.**
**Base:** F2.3 (Visitas 1.13.0). Rama: `claude/visitas-ux05-f2-2-vincular`.

## 1. Qué podés hacer ahora

Cada ficha tiene un bloque **«Relacionados»**.

| Ficha | Pertenece a | Se le puede agregar |
|---|---|---|
| Visita | — | Hallazgos, recomendaciones y seguimientos, fotos |
| Hallazgo | Visita | Recomendaciones y seguimientos, fotos |
| Recomendación, solicitud, compromiso | Visita, hallazgo, atención | Fotos |
| Atención | Visita | Solicitudes, compromisos, recomendaciones, fotos |
| Foto | Visita, hallazgo y seguimiento, los tres a la vez | — |

«Agregar existente» abre un buscador: escribís parte del texto, la suerte o la fecha, marcás uno o varios y confirmás.

## 2. Cómo funciona

1. **No se copia nada.** Solo cambia a qué pertenece cada registro. Una foto en tres lugares es un solo archivo.
2. **Todo o nada.** Si algo falla, no se vincula ninguno. Vincular dos veces lo mismo no escribe nada.
3. **Se puede deshacer** desde el aviso, y cada paso queda en el historial del registro.
4. **El buscador recorre todos** los registros del productor. Antes se cortaba en 40 sin avisar.
5. Si algo ya pertenece a otra visita, lo dice antes de moverlo («Ahora en: Visita del…»).
6. Lo que está en la papelera no se ofrece. Entre productores distintos sigue sin permitirse.

**Si las suertes no coinciden, la app pregunta:**

| Respuesta | Qué hace |
|---|---|
| Agregar la suerte a la visita y vincular | La visita suma esa suerte, con su dato del Maestro |
| Vincular igual | Cada registro conserva su suerte |
| Corregir la suerte del registro | Abre «Corregir ubicación» (F2.1) |
| Cerrar | No cambia nada |

## 3. Defectos encontrados y corregidos

**Vínculo perdido al comparar.** Si un teléfono vinculaba un registro mientras otro lo editaba, la comparación traía marcado «Sin vínculos» y no decía con
qué visita era. Con «Guardar así» el vínculo se perdía. Ahora nombra el registro y viene marcado el cambio más reciente.

**Lo escrito caía en otro campo.** Al abrir una hoja, la app enfocaba el primer campo 60 ms después, aunque ya estuvieras en
otro. Existe también en la versión publicada. Lo mostró una falla intermitente de la suite de F2: la cantidad «3» se agregó
al número de reserva. En un teléfono lento podría pasarle a una persona. Ahora la hoja respeta el campo elegido.

## 4. Límites

- «Deshacer» devuelve los vínculos, pero la visita conserva la suerte agregada y la foto sin identificar conserva la finca
  que tomó. El aviso lo dice en el caso de la suerte.
- Vincular un hallazgo a una visita no vincula sus recomendaciones a la visita: siguen en el hallazgo. Sus fotos sí salen en
  el informe de la visita, como antes.
- La relación entre visitas (visita de seguimiento) no cambia en esta entrega.

## 5. Verificación

| Prueba | Resultado |
|---|---|
| Release Gate local (mismos pasos que GitHub), contra `main` | Aprobado |
| Pruebas unitarias y de la App Maestra | 370 de 370, ninguna omitida |
| Servidor aislado: Worker, permisos y PostgreSQL locales | 198 de 198, ninguna omitida |
| 20 suites de navegador | 507 de 507. `qa-visitas-ux05-f2` pasó de 67 a 79 |
| Convivencia, actualización y reversión con 1.10.0 (publicada) | 18 de 18 |
| Convivencia, actualización y reversión con 1.11.0, 1.12.0 y 1.13.0 | 16 de 16 en cada una. Las 2 restantes solo aplican a 1.10.0 |
| Actualización de la app instalada | 6 de 6 |

Todo se ejecutó con el código final de esta entrega, que incluye F2.1 y F2.3. El Release Gate de GitHub solo se activa en PR
hacia `main`; por eso aquí se informa el local.

**Prueba que cambió de expectativa:** `qa-visitas-ux02` compara la lista exacta de secciones de la visita. Las seis anteriores
siguen iguales y en el mismo orden; se agrega «Relacionados» al final.

**Lo que estas pruebas no demuestran.** Todo se ejecutó en Chromium con pantalla de teléfono emulada y datos sintéticos.
No se probó en un teléfono real ni se midió el consumo de producción.

Capturas: `docs/evidencias-visitas-ux05-f2-2/`.

## 6. Compatibilidad, costo y reversión

- Usa los mismos campos de vínculo que 1.10.0: los equipos sin actualizar ven las relaciones y pueden cambiarlas.
- La base local sigue en v5. Sin cambios en Supabase, Worker, R2 ni otros módulos. Sin costos nuevos.
- Vincular 20 registros envía 20 fichas pequeñas; no vuelve a subir fotos.
- Para revertir se publica el código anterior con un número de App mayor. Los vínculos se conservan.

## 7. Prueba en Android

Con datos de prueba, unos 8 minutos.

| # | Qué hacer | Debe pasar |
|---|---|---|
| V1 | Crear una visita y tres hallazgos sueltos de la misma suerte. En la visita: «Relacionados», «Agregar existente», marcar los tres | Aparecen en la visita; el total en Gestión no cambia |
| V2 | Abrir uno de esos hallazgos | Muestra la visita |
| V3 | Tocar «Deshacer» o «Quitar vínculo» | Los hallazgos siguen en Gestión, sin visita |
| V4 | Vincular un hallazgo de otra suerte | Pregunta qué hacer |
| V5 | Agregar la misma foto a la visita, al hallazgo y a la recomendación | Se ve en los tres; en Evidencias hay una sola |
| V6 | En modo avión, repetir V1 | Funciona igual |

**V1, V3, V4 y V5 son imprescindibles.**
