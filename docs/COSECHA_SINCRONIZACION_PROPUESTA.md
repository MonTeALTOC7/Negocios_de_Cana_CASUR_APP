# Cosecha: sincronización privada entre equipos (propuesta)

> **Reemplazada el 26-Dic-2026 por `docs/COSECHA_2_0.md` § 4 e `infra/cosecha/README.md`**, que traen el código, la migración propuesta y sus
> pruebas. Este documento queda como antecedente del diseño inicial.

**Solo diseño. Nada de esto está creado ni activado.** Requiere autorización expresa del propietario antes de tocar Supabase.

## 1. Qué resuelve

Hoy los datos pasan de un equipo a otro con un archivo. Con la sincronización, lo que se carga en la computadora aparece solo en el teléfono, y al
revés. El archivo se conserva como respaldo.

## 2. Por qué es sencilla

Cosecha guarda registros que **nunca se modifican**: archivos, cargas y decisiones. Sincronizar es copiar los que faltan en cada lado. No hay
edición simultánea que resolver, y la unión ya está probada con el paquete: mismo resultado en cualquier orden.

## 3. Diseño

Una sola tabla nueva, en un esquema propio (`cosecha`), separada de Riego, Inventario y Visitas:

| Columna | Contenido |
|---|---|
| `id` | Identificador del registro; clave primaria. Repetir un envío no duplica |
| `owner` | Cuenta dueña. La pone el servidor (`auth.uid()`), no el teléfono |
| `kind`, `zafra` | Archivo, carga o decisión, y su zafra |
| `seq` | Orden de llegada; cada equipo pide «lo posterior al último que tengo» |
| `payload`, `sha256` | Contenido y su huella |

- **Teléfono:** al guardar, el registro queda en una cola. Con conexión, sube lo pendiente y baja lo nuevo.
- **Sin conexión:** todo funciona igual que hoy; se pone al día al volver la señal. Se ve «Al día», «3 cambios por enviar» o «Sin conexión».
- **Primera vez:** entrar con la misma cuenta en los dos equipos y tocar «Activar» en cada uno.

## 4. Seguridad

- Seguridad por fila: cada cuenta ve solo sus registros. Se permite leer y agregar; **no se otorga permiso para modificar ni borrar**.
- La aplicación es pública, pero sin iniciar sesión no se obtiene ningún dato. Ninguna clave secreta va en el código.
- Tamaño máximo por registro y por cuenta, validado en el servidor.
- Los datos viajan cifrados (HTTPS). El administrador del proyecto de Supabase puede leerlos. Si eso no es aceptable, se cifran en el equipo con una
  clave del propietario; el costo es que perder la clave los hace irrecuperables.

## 5. Capacidad y costo

| Concepto | Estimado para una zafra | Límite gratuito de Supabase |
|---|---|---|
| Espacio en la base | 10 a 20 MB, con unos 21 000 boletos | 500 MB por proyecto, compartidos con lo que ya hay |
| Transferencia | Menos de 100 MB al mes con dos equipos | 5 GB al mes |
| Costo adicional | US$0 | — |

Los límites se consultaron el 25-Dic-2026 en la [documentación de Supabase](https://supabase.com/docs/guides/platform/billing-on-supabase).
**Medido el 25-Dic-2026** con una consulta de solo lectura autorizada, sin leer registros: el proyecto ocupa 26 MB (41 MB con las bases internas).
Quedan unos 460 MB del límite gratuito de 500 MB. No se comprobó qué plan tiene contratado el proyecto.

Un proyecto gratuito se pausa tras una semana sin uso. Con Visitas y Riego activos es poco probable; si pasara, la app sigue con los datos del
equipo. R2 no hace falta: no hay archivos grandes.

## 6. Alternativas

| Opción | A favor | En contra |
|---|---|---|
| **A. Tabla propia en el Supabase actual (recomendada)** | US$0, la misma forma de entrar que Visitas, sin servicios nuevos | Comparte cuota con los demás módulos |
| B. Proyecto de Supabase aparte | Aislamiento total | Ocupa uno de los dos proyectos gratuitos y se pausa si no se usa |
| C. Archivo cifrado en Drive | No toca Supabase | Permisos de Google, más pasos y más fallas posibles en el teléfono |
| D. Seguir solo con el paquete | Ya funciona | Hay que acordarse de enviarlo |

**Proteger el paquete.** Hoy no va cifrado. Ninguna de estas opciones está implementada:

| Opción | Protege si el archivo se comparte por error | Costo para la persona |
|---|---|---|
| **1. Clave escrita al enviar y al recibir (recomendada)**: AES-256 en el navegador, sin servicios nuevos | Sí, si la clave es larga y no va en el mismo mensaje | Escribir una clave en los dos equipos. Si se pierde, se genera otro paquete |
| 2. Clave guardada en los dos equipos al vincularlos una vez | Sí | Vincular una vez; repetirlo si se borran los datos del navegador |
| 3. Carpeta privada de Drive en vez de un chat | Solo mientras la carpeta siga privada | Ninguno nuevo |
| 4. Borrar el archivo después de unir | Reduce el tiempo de exposición | Acordarse |

El respaldo que se guarda por mucho tiempo necesita una regla aparte: con clave perdida no se recupera. Por eso el cifrado debería ser opcional ahí.

## 7. Pasos, cada uno con su autorización

1. Consulta de solo lectura: espacio usado. **Hecha el 25-Dic-2026.**
2. PR con la migración y las pruebas de permisos en un PostgreSQL local. Sin aplicarla.
3. Aplicar la migración: solo crea el esquema `cosecha`. No altera tablas existentes. Se deshace dejando de usarla.
4. PR de la aplicación con la sincronización **apagada**, para activarla por equipo.

Se detiene ante cualquier impacto en Visitas, Riego o Inventario.
