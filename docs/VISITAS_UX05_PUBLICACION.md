# Publicación de App 1.7.9 · Visitas 1.14.1

Reúne las PR #85, #86, #87 y #88 y la corrección previa que pidió el propietario el 22-Dic-2026.

## Qué cambia y qué no

| Cambia | No cambia |
|---|---|
| El código de la aplicación (GitHub Pages) | La dirección, la cuenta, la configuración y el servidor |
| | Supabase, el Worker y R2: ni código, ni esquema, ni datos |
| | IndexedDB: sigue en la versión 5, sin migración |
| | Los registros, las colas pendientes y las fotografías originales |

La versión nueva usa las mismas rutas, métodos y cabeceras del servidor que la 1.10.0. Publicar no ejecuta ninguna
limpieza ni conversión de datos.

## Corrección previa: registros eliminados que volvían

**Causa.** Si un equipo eliminaba un registro y otro lo cambiaba, los botones rápidos del conflicto lo resolvían sin decir
que estaba eliminado. «Conservar la del teléfono» lo reactivaba en todos los equipos.

**Ahora:**

1. Los tres botones preguntan: mantenerlo eliminado, recuperarlo con los cambios o ver las dos versiones.
2. Al comparar dato por dato viene marcado «Eliminado».
3. El motor de sincronización rechaza los atajos y, si falta la decisión, conserva la eliminación.
4. Si un equipo con versión anterior reactiva un registro, los actualizados lo avisan y ofrecen «Devolver a la papelera».

Vale para visitas, hallazgos, seguimientos y fotos.

## Reversión sin pérdida de datos

La aplicación instalada rechaza un número de App menor. Revertir es **publicar hacia adelante** el código de la 1.10.0 con
números mayores: App 1.7.10 · Visitas 1.14.2. Ese paquete se prepara y se prueba antes de publicar, en la rama
`claude/visitas-reversion-1-7-10`.

- **No restaura ninguna base.** No toca Supabase, R2 ni IndexedDB: solo cambia el código.
- Los registros creados o editados con la 1.14.1 siguen en el teléfono y en el servidor.
- Limitaciones de la 1.10.0: vuelve a mostrar las fotos que están en la papelera y no muestra los borradores sin terminar. Los datos siguen guardados y reaparecen al volver a una versión nueva.

**Cómo se activa:** abrir una PR de esa rama a `main`, esperar el Release Gate y hacer el merge. Si el defecto es puntual,
conviene más corregirlo y publicar hacia adelante.

## Riesgos que no se pueden comprobar automáticamente

| Riesgo | Qué lo reduce |
|---|---|
| **Teléfono Android real.** Todo se probó en Chromium, no en un teléfono | La actualización la acepta la persona; si se cancela, sigue la 1.10.0 |
| **GPS, cámara y compartir por WhatsApp en el campo** | La ubicación, la cámara y el menú de compartir dependen del equipo. El original se guarda antes que todo lo demás |
| **Equipos que sigan en 1.10.0** pueden reactivar un registro eliminado | Los actualizados lo avisan. Conviene actualizar todos antes de eliminar fotos |
| **Esquema real de Supabase.** No se consultó: se reprodujo según lo documentado | La versión nueva hace las mismas llamadas que la 1.10.0, que ya funciona contra ese servidor |
| **Control de eliminación por nombre**, no por identidad comprobada en el servidor | Suficiente con un solo usuario operativo. Ver `docs/VISITAS_UX05_PERMISOS_Y_EQUIPOS.md` |
| **Consumo real de los planes gratuitos** | No se agregan servicios ni llamadas nuevas. El consumo real solo se ve en los paneles de Cloudflare y Supabase |

