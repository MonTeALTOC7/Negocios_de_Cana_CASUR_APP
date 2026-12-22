# Quién puede eliminar, y qué pasa con los equipos antiguos

**Estado (22-Dic-2026):** la corrección propuesta en la sección 2 está hecha en la **1.14.1**. Supabase, el Worker y R2 no cambian.

## Resumen

1. **El control por nombre evita errores, no abusos.** Con un solo usuario operativo alcanza. Antes de sumar técnicos hay que pasar a identificadores y comprobarlos en el servidor.
2. **Ningún equipo reactiva una foto eliminada por su cuenta.** Pero **no puedo confirmar que sea imposible**: una persona sí puede hacerlo sin darse cuenta, con el botón «Conservar la del teléfono».
3. **Desde la 1.14.1 ese botón pregunta**, y si un equipo antiguo reactiva algo, los actualizados lo avisan.
4. **Ningún camino pierde la foto.** Siempre se puede volver a mandar a la papelera, con el mismo archivo.

## 1. Control de eliminación por nombre

### Cómo funciona hoy

La aplicación compara el nombre guardado en el registro con el nombre de la sesión y con el escrito en
Datos → Configuración. Si coincide, o si es administrador, permite eliminar.

### Limitaciones comprobadas

| Caso | Resultado | Consecuencia |
|---|---|---|
| Otra persona, con su propio nombre | No puede | Correcto |
| Otra persona escribe el nombre del autor en Configuración | **Puede** | El control se salta sin dificultad |
| Dos personas con el mismo nombre | **Cada una puede eliminar lo de la otra** | No se distinguen |
| El autor cambia cómo escribe su nombre | **No puede eliminar lo suyo** | Bloqueo injusto; necesita al administrador |
| El registro no tiene autor (fotos viejas) | Puede cualquiera, con aviso | Decisión deliberada, para no bloquear |
| Sin iniciar sesión | Puede | Son datos que solo están en ese teléfono |
| Una app 1.10.0, que no tiene este control | Puede eliminar hallazgos y seguimientos | El servidor lo acepta |

**El servidor no lo comprueba.** Permite modificar cualquier registro que el usuario tenga asignado, y para él eliminar
es una modificación más. Lo que sí hace bien: guarda el usuario que creó cada registro (`owner_id`, que nadie puede
cambiar) y audita quién hizo cada envío.

### Propuesta: identificadores de usuario

**Etapa A. En la aplicación, sin tocar el servidor**

- Los registros nuevos guardan `authorId`, y al eliminar, `deletedById`. Es el identificador de la sesión, no un texto editable.
- Si el registro tiene identificador, **solo** se compara ese. El nombre queda para mostrar.
- Los registros anteriores siguen con la regla del nombre. **No se completan ni corrigen solos.**
- Una visita cargada en la oficina a nombre de otra persona guarda los dos: quién la creó y a nombre de quién.
- Los equipos 1.10.0 conservan los campos que no conocen; se comprobó con una foto.

Resuelve homónimos y cambios de nombre. **No** impide que alguien con conocimientos técnicos altere el dato en su equipo.

**Etapa B. En el servidor, con autorización aparte**

- El servidor compara el usuario de la sesión con `owner_id` cuando un registro **pasa a eliminado o deja de estarlo**. Solo lo permite al creador o a un administrador. Las demás ediciones siguen igual.
- Es la única protección real, y sirve también para los registros viejos y para la 1.10.0, porque `owner_id` ya existe.
- Límite: `owner_id` es quien **subió** el registro por primera vez, que no siempre es quien figura como técnico.
- Requiere comparar antes la función real de Supabase con la del repositorio, reversión escrita y pruebas en base aislada.

**Recomendación:** A en la próxima entrega. B antes de dar acceso a un segundo técnico.

## 2. ¿Puede un equipo antiguo reactivar una foto eliminada?

Se midió con la aplicación antigua y la nueva a la vez, contra el Worker y la base ejecutados en local. Versiones
antiguas: 1.10.0, 1.11.0, 1.12.0 y 1.13.0. El resultado fue el mismo en las cuatro.

| Situación en el equipo antiguo | Resultado |
|---|---|
| Recibe la eliminación y después edita la foto | Sigue eliminada |
| La había editado sin conexión y sincroniza | El servidor lo rechaza y marca un conflicto. Sigue eliminada |
| Conflicto → «Usar la del servidor» | Sigue eliminada |
| **Conflicto → «Conservar la del teléfono»** | **Se reactiva en todos los equipos** |
| Restaura un respaldo anterior a la eliminación | Sigue eliminada |
| Equipo vacío que restaura ese respaldo e inicia sesión | Sigue eliminada; queda en conflicto hasta que alguien decida |

En todos los casos el archivo conserva la misma huella, y no se sube otra vez.

Además, la 1.10.0 **sigue mostrando** la foto eliminada, porque no conoce la papelera de fotos.

### Qué pasa si ese equipo se actualiza antes de decidir

El conflicto sobrevive a la actualización. En la 1.14.0, «Comparar y elegir» avisa que otro equipo la eliminó y
pregunta; «Mantenerlo eliminado» la deja en la papelera y guarda los cambios. **Por eso el procedimiento pide
actualizar primero y decidir después.**

**Defecto encontrado en la 1.14.0:** el botón rápido «Conservar la del teléfono», al lado de «Comparar y elegir»,
recupera la foto **sin decir que estaba eliminada**. No se pierde nada y queda en el historial, pero no es una decisión
informada.

### Corrección aplicada en la 1.14.1 (sin tocar el servidor)

1. Si una de las dos versiones está eliminada, los tres botones llevan a la pregunta clara.
2. Si llega un registro activo (de cualquier tipo) que este equipo tenía eliminado, y su historial no trae **esa** eliminación, avisar: «Otro equipo la volvió a activar», con «Devolver a la papelera». Se puede distinguir: la copia de un equipo que no se enteró no trae ese dato, y una recuperación normal sí. Hay dos excepciones, en las que no se avisa: registros al límite de tamaño, que se eliminan sin sumar historial, y los eliminados con la 1.10.0, que no guardaba ese dato.

No impide la reactivación desde un equipo antiguo: la hace visible y reversible.

**Impedirla del todo requiere el servidor:** rechazar un registro activo sobre uno eliminado cuando no trae esa
eliminación en su historial. Va junto con la etapa B.

## 3. Actualización de todos los dispositivos

### Antes de publicar

1. **Listar los equipos** que usan Visitas, incluidos computadoras, teléfonos de respaldo y teléfonos en desuso.

   | Equipo | Persona | Versión vista | Pendientes | Conflictos | Respaldo | Actualizado |
   |---|---|---|---|---|---|---|
   | | | | | | | |

2. En cada uno, con internet: abrir Datos y respaldos y esperar a que no queden pendientes.
3. **Si hay un conflicto, no tocar nada todavía.** Se decide después de actualizar.
4. «Exportar todo» y guardar el archivo fuera del teléfono.
5. Terminar o guardar lo que se esté escribiendo.

### Al publicar

6. Actualizar **un** equipo. Abrir la aplicación con internet, aceptar la actualización, cerrar todas sus ventanas y volver a abrir.
7. Comprobar **v1.14.1**, la misma cantidad de registros, una foto original que abre y una sincronización completa.
8. Repetir en los demás. Si algo falla, detenerse: los que faltan siguen funcionando con 1.10.0.
9. Resolver los conflictos con **«Comparar y elegir»**, nunca con los botones rápidos.

### Hasta que todos estén actualizados

10. **No eliminar fotos.** Lo demás se puede usar.
11. Consultar qué versiones siguen enviando con `infra/visitas/operacion/08_clientes.sql`. Es de solo lectura y se ejecuta con tu autorización. **Que un equipo no aparezca no prueba que esté actualizado:** solo registra al último que modificó cada dato. Manda la lista del paso 1.
12. Un equipo perdido o que no se va a actualizar: cerrar su sesión desde el servidor, con autorización aparte. Mientras tenga sesión, puede enviar cambios.

**Criterio para habilitar la eliminación de fotos:** todos los equipos de la lista vistos en v1.14.1 o superior, sin
pendientes ni conflictos.

## 4. Pruebas

`tools/qa-visitas-compat.cjs`, sección `d`: 11 de 11 contra cada versión (1.10.0, 1.11.0, 1.12.0 y 1.13.0). Las filas D4 y
D9 **describen** la reactivación, no la aprueban: «PASS» significa que se midió y que el archivo quedó intacto.

```bash
node tools/qa-visitas-compat.cjs /tmp/salida 8e0612af1a064e206d236fba99187e541ff0da5d d
```
