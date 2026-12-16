# Requisitos — App de Ventas y Cuadre de Caja (PWA)

> Fase 1 de Spec-Driven Development. Estado: **borrador para revisión**.
> Los requisitos marcados con `[NUEVO]` no estaban en el documento original y se proponen para cerrar huecos.
> Los criterios de aceptación siguen el formato EARS:
> - Evento: `CUANDO <evento>, EL SISTEMA DEBE <respuesta>`
> - Condición indeseada: `SI <condición>, ENTONCES EL SISTEMA DEBE <respuesta>`
> - Estado: `MIENTRAS <estado>, EL SISTEMA DEBE <respuesta>`
> - Ubicuo: `EL SISTEMA DEBE <respuesta>`

---

## 1. Contexto y alcance

Un emprendimiento en Colombia registra ventas, controla egresos y cuadra la caja por turno durante **un mes**, con presupuesto de infraestructura **$0** (Supabase Free + Cloudflare Pages). Se usa desde celulares y tablets.

### 1.1 Convenciones globales

| Concepto | Regla |
| --- | --- |
| Moneda | Pesos colombianos (COP), enteros sin decimales, guardados como `bigint`. |
| Formato de moneda | `Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })` |
| Zona horaria de negocio | `America/Bogota`. "Hoy" y los cortes por día se calculan en esa zona. |
| Idioma | Interfaz, mensajes y documentación en español. Tablas y columnas en español. |
| Conexión | Se asume estable. Sin modo offline en la versión 1. |

### 1.2 Glosario

| Término | Significado |
| --- | --- |
| Turno | Periodo de trabajo de un usuario con una caja, desde la apertura con base hasta el cierre. |
| Base | Efectivo con el que se abre el turno. |
| Efectivo esperado | Lo que debería haber en caja según el sistema (TURNO-04). |
| Efectivo contado | Lo que el usuario cuenta físicamente al cerrar. |
| Diferencia | `contado − esperado`. Positiva = sobrante; negativa = faltante. |
| Cierre ciego | Cierre en el que el usuario digita el contado sin ver el esperado. |
| Movimiento | Egreso (salida de dinero) o ingreso extra (entrada que no es venta). |
| Solicitud | Egreso pendiente o anulación solicitada que espera revisión de un admin. |
| Precio establecido | El precio del producto definido por el admin (PROD-01). |
| Precio de rebaja | Precio unitario menor que el establecido, con rebaja máxima del 40 %, que el usuario digita al agregar una unidad a la venta (VENTA-08). |
| Aumento | Precio unitario mayor que el establecido, hasta el doble, que el usuario digita al agregar una unidad; solo se permite mientras el superadmin tenga prendido el ajuste (VENTA-09). |
| Ajuste global | Opción de funcionamiento de Kioski que solo el superadmin cambia, desde la pantalla Ajustes (VENTA-09.2). |
| Línea | Grupo de unidades de un mismo producto con el mismo precio cobrado dentro de una venta. |
| Existencias | Unidades disponibles para vender de un producto (INV-01). |
| Movimiento de inventario | Entrada, ajuste, venta o anulación que cambia las existencias de un producto (INV-03). No confundir con "Movimiento" de caja. |
| Entrada | Unidades que el admin suma a las existencias (compra o producción). |
| Ajuste | Conteo físico con el que el admin fija las existencias, con motivo. |
| Promoción | Oferta por cantidad de un producto, configurada por el admin: "Lleva N, paga M" (2x1, 3x2) o "Precio por cantidad" (escala) (PROMO-01). |
| Paquete | Cantidad de unidades con un precio total fijo dentro de una promoción, por ejemplo "3 por $38.000" o las 2 de un 2x1. |
| Notificación | Aviso a un admin de que una solicitud (egreso pendiente o anulación solicitada) espera su revisión. Se ve en la campana de la app y, si el dispositivo lo activó, llega como notificación push (NOTIF). |
| Notificación push | Notificación del sistema operativo (celular o PC) que llega aunque Kioski esté cerrado, mediante el estándar Web Push del navegador. |
| Suscripción push | Permiso que un dispositivo concreto le da a Kioski para enviarle notificaciones push; pertenece a un usuario y a un navegador. |

### 1.3 Roles

Tres roles acumulativos: `cajero` ⊂ `admin` ⊂ `superadmin`. El rol se guarda en `perfiles.rol`.

| Acción | Cajero | Admin | Superadmin |
| --- | --- | --- | --- |
| Abrir y cerrar su propio turno con base | Sí | Sí | Sí |
| Registrar ventas con método de pago | Sí | Sí | Sí |
| Registrar egresos | Sí (quedan pendientes) | Sí (autoaprobados) | Sí (autoaprobados) |
| Solicitar anulación de una venta | Sí | Sí | Sí |
| Registrar ingresos extra a la caja | No | Sí | Sí |
| Aprobar o rechazar egresos | No | Sí | Sí |
| Anular ventas | No | Sí | Sí |
| Ver reportes y turnos de todos | No | Sí | Sí |
| Crear y editar productos, precios y fotos | No | Sí | Sí |
| Ver la pestaña Inventario (existencias por producto) `[NUEVO]` | Sí (solo lectura) | Sí | Sí |
| Registrar entradas y ajustes de inventario y ver su historial `[NUEVO]` | No | Sí | Sí |
| Consultar auditoría `[NUEVO]` | No | Sí | Sí |
| Recibir notificaciones de solicitudes (campana y push) `[NUEVO]` | No | Sí | Sí |
| Crear usuarios, cambiar rol, desactivar, restablecer contraseña | No | No | Sí |

### 1.4 Fuera de alcance (versión 1)

- Modo sin conexión y cola de ventas en IndexedDB (fase 7 opcional).
- Respaldo nocturno automático (fase 7 opcional).
- Facturación electrónica DIAN, impresión de tiquetes y cajón monedero.
- Compras a proveedores, costo de los productos, valorización del inventario y alertas de reorden. (Las existencias por producto, sus entradas y ajustes y el tope de venta sí están en alcance: INV.)
- Descuentos por porcentaje o por total de la venta, propinas e impuestos discriminados. (El precio de rebaja por producto sí está en alcance: VENTA-08; las promociones por cantidad de un producto, también: PROMO.)
- Promociones con fechas de vigencia, varias promociones por producto y combos entre productos distintos ("lleva A y B").
- Varias sedes o varias cajas físicas compartidas por usuarios distintos.
- Notificaciones al cajero (por ejemplo, "tu egreso fue aprobado"), notificaciones de otros eventos (cierres, faltantes, inventario bajo), preferencias de notificación por tipo, y avisos por correo, SMS o WhatsApp. Las notificaciones de esta versión son solo para admins y solo de solicitudes que esperan revisión (NOTIF).

---

## 2. AUTH — Autenticación y sesión

### AUTH-01 — Login con usuario y contraseña
**Historia:** Como usuario, quiero entrar con mi nombre de usuario y contraseña, sin usar correo, para no depender de tener un email.

**Criterios de aceptación:**
1. CUANDO el usuario envía el formulario de login, EL SISTEMA DEBE convertir el usuario a minúsculas, quitar espacios de los extremos y autenticarlo como `<usuario>@negocio.local` en Supabase Auth.
2. CUANDO las credenciales son válidas y el perfil está activo, EL SISTEMA DEBE cargar `perfiles` (rol, nombre, `activo`, `debe_cambiar_clave`) y llevarlo a la pantalla de inicio de su rol.
3. SI las credenciales son inválidas, ENTONCES EL SISTEMA DEBE mostrar "Usuario o contraseña incorrectos", sin indicar cuál de los dos falló.
4. EL SISTEMA DEBE tener desactivada la confirmación por correo en Supabase Auth y desactivado el registro público (signup) desde el cliente `[NUEVO]`.
5. EL SISTEMA NO DEBE mostrar al usuario el dominio interno `@negocio.local` en ninguna pantalla.

### AUTH-02 — Cambio de contraseña obligatorio
**Historia:** Como usuario nuevo o con contraseña restablecida, debo cambiar mi contraseña temporal antes de trabajar, para que solo yo la conozca.

**Criterios de aceptación:**
1. CUANDO un usuario con `debe_cambiar_clave = true` inicia sesión, EL SISTEMA DEBE llevarlo a la pantalla "Cambiar contraseña" y bloquear cualquier otra ruta hasta que la cambie.
2. CUANDO el usuario envía su contraseña actual y una nueva contraseña válida (mínimo 8 caracteres, distinta a la actual, confirmada dos veces), EL SISTEMA DEBE verificar la actual, actualizarla, poner `debe_cambiar_clave = false` y llevarlo a su inicio. Ambas cosas ocurren en el servidor, para que nadie pueda quitar la marca sin cambiar de verdad la contraseña.
6. SI la contraseña actual es incorrecta, ENTONCES EL SISTEMA DEBE rechazar el cambio con `CLAVE_ACTUAL_INCORRECTA` `[NUEVO]`.
3. SI la nueva contraseña tiene menos de 8 caracteres o la confirmación no coincide, ENTONCES EL SISTEMA DEBE mostrar el error junto al campo sin enviar la solicitud.
4. MIENTRAS `debe_cambiar_clave = true`, EL SISTEMA DEBE rechazar en el servidor las funciones de negocio (ventas, turnos, movimientos) con el código `CLAVE_PENDIENTE` `[NUEVO]`.
5. CUANDO el usuario quiere cambiar su contraseña voluntariamente desde el menú, EL SISTEMA DEBE permitírselo con el mismo formulario `[NUEVO]`.

### AUTH-03 — Usuario inactivo
**Historia:** Como superadmin, quiero que un usuario desactivado no pueda usar la app, aunque tenga una sesión abierta.

**Criterios de aceptación:**
1. SI un usuario con `activo = false` intenta iniciar sesión, ENTONCES EL SISTEMA DEBE negar el acceso y mostrar "Tu usuario está desactivado. Habla con el administrador."
2. SI un usuario desactivado con sesión abierta intenta cualquier operación, ENTONCES EL SISTEMA DEBE rechazarla en el servidor (RLS y funciones) con el código `USUARIO_INACTIVO`.
3. CUANDO el frontend recibe `USUARIO_INACTIVO`, EL SISTEMA DEBE cerrar la sesión local y llevar al login con el mensaje de AUTH-03.1.
4. CUANDO el superadmin desactiva a un usuario, EL SISTEMA DEBE invalidar sus sesiones activas (refresh tokens) para que no pueda renovarlas `[NUEVO]`.

### AUTH-04 — Menú y rutas por rol
**Historia:** Como usuario, quiero ver solo las opciones que me corresponden, para no confundirme.

**Criterios de aceptación:**
1. CUANDO se carga el perfil, EL SISTEMA DEBE construir el menú según el rol de la matriz 1.3.
2. SI un usuario navega a una ruta no permitida para su rol, ENTONCES EL SISTEMA DEBE redirigirlo a su inicio.
3. SI un visitante sin sesión navega a cualquier ruta protegida, ENTONCES EL SISTEMA DEBE redirigirlo al login y, tras autenticarse, devolverlo a la ruta que pidió si su rol la permite `[NUEVO]`.
4. EL SISTEMA DEBE tratar el ocultamiento de opciones solo como comodidad; los permisos se aplican en el servidor (NFR-01).

### AUTH-05 — Cerrar sesión `[NUEVO]`
**Historia:** Como usuario en un dispositivo compartido, quiero cerrar sesión para que otro no opere con mi cuenta.

**Criterios de aceptación:**
1. CUANDO el usuario pulsa "Cerrar sesión", EL SISTEMA DEBE terminar la sesión de Supabase, limpiar la caché de datos (TanStack Query) y llevar al login.
2. CUANDO el usuario cierra sesión con un turno abierto, EL SISTEMA DEBE avisarle que el turno sigue abierto y que lo encontrará igual al volver a entrar; el turno no se cierra.

### AUTH-06 — Expiración de sesión `[NUEVO]`
**Criterios de aceptación:**
1. CUANDO el token de acceso expira y el refresh es válido, EL SISTEMA DEBE renovarlo sin interrumpir al usuario.
2. SI la sesión no se puede renovar, ENTONCES EL SISTEMA DEBE llevar al login con el mensaje "Tu sesión expiró. Ingresa de nuevo." y conservar el carrito de venta en memoria del dispositivo hasta volver a entrar con el mismo usuario.

---

## 3. USR — Usuarios (superadmin)

### USR-01 — Crear usuario
**Historia:** Como superadmin, quiero crear usuarios con contraseña temporal para que el personal pueda entrar.

**Criterios de aceptación:**
1. CUANDO el superadmin envía usuario, nombre, rol y contraseña temporal válidos, EL SISTEMA DEBE crear la cuenta en Auth y su fila en `perfiles` con `activo = true` y `debe_cambiar_clave = true`, mediante la Edge Function `admin-usuarios`.
2. EL SISTEMA DEBE validar el usuario con el patrón `^[a-z0-9._-]{3,30}$` (minúsculas, sin espacios, de 3 a 30 caracteres) `[NUEVO: longitud y caracteres]`.
3. SI el usuario ya existe, ENTONCES EL SISTEMA DEBE rechazar la creación con "Ese usuario ya existe".
4. SI la contraseña temporal tiene menos de 8 caracteres, ENTONCES EL SISTEMA DEBE rechazar la creación.
5. SI falla la creación del perfil después de crear la cuenta de Auth, ENTONCES EL SISTEMA DEBE borrar la cuenta de Auth recién creada para no dejar datos a medias `[NUEVO]`.
6. CUANDO se crea el usuario, EL SISTEMA DEBE registrar la acción en `auditoria` (sin la contraseña).

### USR-02 — Editar usuario
**Historia:** Como superadmin, quiero cambiar el rol, activar o desactivar y restablecer la contraseña de un usuario.

**Criterios de aceptación:**
1. CUANDO el superadmin cambia el rol de un usuario, EL SISTEMA DEBE actualizar `perfiles.rol` y aplicarlo en la siguiente operación del usuario, sin necesidad de que vuelva a entrar.
2. CUANDO el superadmin desactiva a un usuario, EL SISTEMA DEBE poner `activo = false` y aplicar AUTH-03.
3. CUANDO el superadmin restablece la contraseña, EL SISTEMA DEBE asignar la contraseña temporal digitada (mínimo 8 caracteres) y poner `debe_cambiar_clave = true`.
4. CUANDO el superadmin edita el nombre visible de un usuario, EL SISTEMA DEBE guardarlo `[NUEVO]`.
5. EL SISTEMA NO DEBE permitir cambiar el `usuario` (login) después de creado `[NUEVO]`.
6. CUANDO ocurre cualquiera de estos cambios, EL SISTEMA DEBE registrar en `auditoria` el valor anterior y el nuevo.
7. SI el usuario que se va a desactivar tiene un turno abierto, ENTONCES EL SISTEMA DEBE rechazar la desactivación con `TURNO_ABIERTO` y el mensaje "Este usuario tiene un turno abierto. Debe cerrarlo antes de desactivarlo." La regla aplica a cualquier rol y se valida en la base de datos (no existen cierres forzados, ver TURNO-08) `[NUEVO]`.

### USR-03 — Siempre al menos un superadmin activo
**Criterios de aceptación:**
1. SI una operación (cambio de rol o desactivación) dejaría el sistema sin ningún superadmin activo, ENTONCES EL SISTEMA DEBE rechazarla con el código `ULTIMO_SUPERADMIN` y el mensaje "Debe quedar al menos un superadmin activo".
2. EL SISTEMA DEBE aplicar esta regla en la base de datos (no solo en la Edge Function), de forma segura ante dos operaciones simultáneas.

### USR-04 — Contraseñas nunca visibles
1. EL SISTEMA NO DEBE guardar, mostrar, registrar en auditoría ni en logs ninguna contraseña, incluida la temporal.
2. CUANDO el superadmin crea o restablece una contraseña, EL SISTEMA DEBE mostrarla solo en el campo que él mismo digitó, para que la comunique al usuario.

### USR-05 — Superadmin inicial
1. EL SISTEMA DEBE incluir en `seed.sql` un superadmin local para desarrollo.
2. EL SISTEMA DEBE incluir un script documentado en el README para crear el superadmin inicial en producción, sin guardar la llave `service_role` ni la contraseña en el repositorio.

### USR-06 — Lista de usuarios `[NUEVO]`
1. CUANDO el superadmin abre "Usuarios", EL SISTEMA DEBE listar usuario, nombre, rol, estado (activo/inactivo) y si tiene cambio de contraseña pendiente.
2. EL SISTEMA DEBE permitir filtrar por rol y por estado.

---

## 4. PROD — Productos (admin)

### PROD-01 — Crear y editar productos
**Historia:** Como admin, quiero mantener el catálogo con nombre, categoría, precio y foto.

**Criterios de aceptación:**
1. CUANDO el admin guarda un producto con nombre (1 a 80 caracteres), categoría, precio entero mayor que 0 y estado, EL SISTEMA DEBE crearlo o actualizarlo y fijar `actualizado_en`. Las existencias no se editan en este formulario (INV-01.3) `[CAMBIO: INV]`.
2. SI el precio es 0, negativo o no es entero, ENTONCES EL SISTEMA DEBE rechazarlo en el formulario y en la base de datos.
3. CUANDO cambia el precio, EL SISTEMA DEBE registrar en `auditoria` el precio anterior y el nuevo.
4. CUANDO cambia cualquier otro campo, EL SISTEMA DEBE registrar en `auditoria` los campos modificados.
5. SI un cajero intenta crear o editar un producto, ENTONCES EL SISTEMA DEBE rechazarlo en el servidor.
6. SI ya existe un producto activo con el mismo nombre (sin distinguir mayúsculas), ENTONCES EL SISTEMA DEBE advertir al admin antes de guardar `[NUEVO]`.

### PROD-02 — Desactivar, nunca borrar
1. EL SISTEMA NO DEBE permitir borrar productos a ningún rol.
2. MIENTRAS un producto esté inactivo, EL SISTEMA NO DEBE mostrarlo en la pantalla de venta.
3. SI se intenta vender un producto inactivo (por ejemplo, desactivado mientras estaba en el carrito), ENTONCES EL SISTEMA DEBE rechazar la venta con `PRODUCTO_INACTIVO` e indicar cuál producto quitar.

### PROD-03 — Fotos de productos
1. CUANDO el admin elige una foto, EL SISTEMA DEBE comprimirla en el navegador a WebP con un lado máximo de 800 px, apuntando a unos 100 KB, antes de subirla.
   SI el navegador no puede codificar WebP (Safari en iOS), ENTONCES EL SISTEMA DEBE usar JPEG con el mismo tamaño máximo `[NUEVO]`.
2. EL SISTEMA DEBE subir la foto al bucket público `productos`; solo admin y superadmin pueden escribir en él.
3. CUANDO el admin reemplaza o quita la foto de un producto, EL SISTEMA DEBE borrar el archivo anterior del bucket para no gastar almacenamiento `[NUEVO]`.
4. SI el archivo no es una imagen o supera 10 MB antes de comprimir, ENTONCES EL SISTEMA DEBE rechazarlo con un mensaje claro `[NUEVO]`.
5. SI un producto no tiene foto, ENTONCES EL SISTEMA DEBE mostrar un marcador con la inicial del nombre.

### PROD-04 — Categorías `[NUEVO]`
1. EL SISTEMA DEBE manejar la categoría como texto, sugiriendo en el formulario las categorías ya usadas para evitar duplicados por escritura (ver pregunta abierta P8).

### PROD-05 — Lista de productos `[NUEVO]`
1. CUANDO el admin abre "Productos", EL SISTEMA DEBE listar todos (activos e inactivos) con buscador y filtro por categoría y estado.

---

## 4A. INV — Inventario `[NUEVO]`

### INV-01 — Existencias por producto
**Historia:** Como admin, quiero saber cuántas unidades hay de cada producto, para no vender lo que no tengo.

**Criterios de aceptación:**
1. EL SISTEMA DEBE llevar para cada producto sus existencias como entero mayor o igual a 0 (`productos.existencias`). Todos los productos controlan inventario.
2. CUANDO el admin crea un producto, EL SISTEMA DEBE permitir indicar existencias iniciales (entero de 0 a 99.999, por defecto 0); si son mayores que 0, DEBE registrarlas como una entrada (INV-02.1).
3. EL SISTEMA DEBE cambiar las existencias solo mediante movimientos de inventario (INV-02, INV-04, INV-05), nunca editando el producto ni escribiendo la columna desde la API.
4. CUANDO se despliega esta función, los productos existentes DEBEN quedar con 0 existencias; no se podrán vender hasta que el admin registre una entrada.
5. SI una operación dejaría existencias negativas, ENTONCES EL SISTEMA DEBE rechazarla; la base de datos lo garantiza con una restricción `check (existencias >= 0)`.

### INV-02 — Entradas y ajustes
**Historia:** Como admin, quiero cargar las unidades que llegan y corregir el conteo, dejando constancia.

**Criterios de aceptación:**
1. CUANDO el admin registra una entrada de un producto, con cantidad entera de 1 a 99.999 y nota opcional de hasta 200 caracteres, EL SISTEMA DEBE sumar la cantidad a sus existencias.
2. CUANDO el admin registra un ajuste con el conteo físico (entero de 0 a 99.999) y un motivo obligatorio (3 a 200 caracteres), EL SISTEMA DEBE fijar las existencias en ese conteo y guardar la diferencia con signo.
3. SI el conteo del ajuste es igual a las existencias actuales, ENTONCES EL SISTEMA DEBE rechazarlo con `AJUSTE_SIN_CAMBIO`.
4. SI un cajero intenta registrar una entrada o un ajuste, ENTONCES EL SISTEMA DEBE rechazarlo en el servidor con `SIN_PERMISO`.
5. EL SISTEMA DEBE permitir entradas y ajustes en productos activos e inactivos.
6. EL SISTEMA DEBE registrar entradas y ajustes en funciones del servidor que bloqueen la fila del producto (NFR-07), y escribir en `auditoria` las acciones `inventario_entrada` e `inventario_ajuste` con producto, existencias anteriores y nuevas, y nota o motivo (AUD-01).

### INV-03 — Movimientos de inventario
1. EL SISTEMA DEBE guardar cada cambio de existencias en `inventario_movimientos`: tipo (`entrada`, `ajuste`, `venta`, `anulacion`), producto, cantidad con signo, existencias resultantes, usuario, fecha del servidor, venta relacionada si aplica, y nota o motivo.
2. EL SISTEMA DEBE mantener que las existencias de cada producto sean iguales a la suma de las cantidades de sus movimientos.
3. EL SISTEMA NO DEBE permitir a ningún rol, desde la API, modificar ni borrar movimientos de inventario. La única excepción es el reinicio manual de datos de prueba (NFR-13) `[CAMBIO: NFR-13]`.
4. CUANDO el admin abre el historial de un producto, EL SISTEMA DEBE listar sus movimientos del más reciente al más antiguo, con tipo, cantidad, existencias resultantes, usuario, fecha y nota o "Venta #N".

### INV-04 — Tope de venta
1. EL SISTEMA NO DEBE permitir que el carrito tenga, sumando todas las líneas de un producto (precio establecido y rebajas, VENTA-08.4), más unidades que sus existencias.
2. SI el usuario toca un producto, agrega una rebaja o fija una cantidad que supera las existencias, ENTONCES EL SISTEMA DEBE impedirlo y avisar "Solo quedan N unidades de «X»" o, si hay 0, "No quedan unidades de «X»". La pantalla de venta no muestra el número de existencias en las tarjetas; solo aplica el tope.
3. CUANDO se registra la venta, `registrar_venta` DEBE, en la misma transacción (VENTA-04): bloquear las filas de los productos (`for update`), comprobar que las existencias alcanzan para la suma de unidades por producto, descontarlas y registrar un movimiento `venta` por producto con referencia a la venta.
4. SI en el servidor las existencias no alcanzan (otra venta o un ajuste las cambió), ENTONCES EL SISTEMA DEBE rechazar la venta con `STOCK_INSUFICIENTE` indicando el producto y las unidades disponibles, refrescar las existencias y conservar el carrito para que el usuario lo corrija.
5. MIENTRAS una línea del carrito supere las existencias refrescadas, EL SISTEMA DEBE marcarla indicando cuántas quedan y deshabilitar "Cobrar" (igual que VENTA-08.10).
6. SI llega dos veces el mismo identificador de cobro (VENTA-06.2), ENTONCES EL SISTEMA NO DEBE descontar existencias dos veces.

### INV-05 — Anulaciones y devoluciones
1. CUANDO una venta pasa a `anulada` (aprobación o anulación directa, ANUL-02.3), EL SISTEMA DEBE devolver a las existencias las unidades de sus ítems y registrar un movimiento `anulacion` por producto, en la misma transacción.
2. MIENTRAS una venta esté en `anulacion_solicitada`, EL SISTEMA NO DEBE cambiar las existencias; si la solicitud se rechaza, tampoco.
3. EL SISTEMA NO DEBE cambiar las existencias al registrar una devolución (ANUL-03.2); si el producto regresó, el admin registra una entrada.

### INV-06 — Pestaña Inventario
**Historia:** Como cajero, quiero consultar cuántas unidades quedan de cada producto; como admin, quiero manejar el inventario en el mismo lugar.

**Criterios de aceptación:**
1. EL SISTEMA DEBE ofrecer a todos los roles la pestaña "Inventario" con la lista de productos, sus existencias y su categoría, con buscador por nombre (sin distinguir mayúsculas ni tildes), filtro por categoría y filtro "Agotados", y con los productos en 0 marcados "Agotado" con texto, no solo con color.
2. MIENTRAS el usuario sea cajero, EL SISTEMA DEBE mostrar la pestaña solo en lectura y únicamente con productos activos, sin entradas, ajustes ni historial.
3. MIENTRAS el usuario sea admin o superadmin, EL SISTEMA DEBE mostrar también los productos inactivos (marcados así) y ofrecer en cada producto "Entrada", "Ajuste" e "Historial" en la misma pestaña.
4. CUANDO se registra una entrada, un ajuste o una venta, EL SISTEMA DEBE mostrar las existencias actualizadas al volver a la pestaña o al terminar la operación, sin recargar la página.

---

## 4B. PROMO — Promociones por producto `[NUEVO]`

### PROMO-01 — Tipos de promoción
**Historia:** Como admin, quiero ofrecer promociones por cantidad en un producto (2x1, 3x2 o precios por cantidad), para vender más sin calcular a mano en la caja.

**Criterios de aceptación:**
1. EL SISTEMA DEBE permitir, por producto, como máximo **una** promoción, de uno de estos dos tipos:
   - **"Lleva N, paga M"**: al llevar N unidades se pagan M, con N entero de 2 a 10 y M entero de 1 a N − 1. El formulario ofrece atajos "2x1" y "3x2". El precio del paquete es M × precio establecido, así que sigue al precio del producto si este cambia.
   - **"Precio por cantidad"**: una escala de 1 a 10 filas, cada una con una cantidad (entero de 2 a 99, sin repetir) y el precio total de esa cantidad (entero en pesos). La fila de 1 unidad es siempre el precio establecido y se muestra sin poder editarse.
2. SI el precio total de una fila de la escala no es mayor que 0 y menor que `cantidad × precio establecido`, ENTONCES EL SISTEMA DEBE impedir guardarla indicando el máximo, y el servidor DEBE rechazarla con `PROMOCION_INVALIDA`.
3. SI el admin cambia el precio establecido de un producto y alguna fila de su escala deja de cumplir PROMO-01.2, ENTONCES EL SISTEMA DEBE rechazar el cambio con `PROMOCION_INVALIDA`, indicando qué filas ajustar primero en la pestaña Promoción.

### PROMO-02 — Pestaña Promoción del producto
1. CUANDO el admin o el superadmin abre un producto ya guardado, EL SISTEMA DEBE mostrar dos pestañas, "Datos" y "Promoción". En un producto nuevo, la pestaña Promoción se habilita después de guardarlo.
2. EL SISTEMA DEBE permitir en la pestaña Promoción crear, editar y quitar la promoción, y activarla o desactivarla con un interruptor, sin perder su configuración al desactivarla. CUANDO el admin guarda o quita la promoción, EL SISTEMA DEBE volver a la lista de productos `[CAMBIO tras revisar la fase 13]`.
3. EL SISTEMA DEBE mostrar en la pestaña una vista previa de lo que se cobraría por 1 a 6 unidades con la promoción activa, por ejemplo "4 unidades: $53.000 (ahorra $7.000)".
4. SI un cajero intenta crear, editar, activar, desactivar o quitar una promoción, ENTONCES EL SISTEMA DEBE rechazarlo en el servidor con `SIN_PERMISO`.
5. EL SISTEMA DEBE marcar en la lista de productos los que tienen promoción activa, con texto ("2x1", "3x2" o "Promo"), no solo con color.
6. CUANDO se guarda, activa, desactiva o quita una promoción, EL SISTEMA DEBE escribir en `auditoria` la acción `promocion_cambiada` con el producto y la promoción anterior y nueva (AUD-01).

### PROMO-03 — Cálculo del precio con promoción
1. MIENTRAS un producto tenga promoción activa, EL SISTEMA DEBE cobrar sus unidades a precio establecido con la **combinación más barata** de paquetes de la promoción y unidades sueltas a precio establecido. Por ejemplo:

   | Unidades | Escala 1 = $15.000 · 2 = $28.000 · 3 = $38.000 | 2x1 con precio $15.000 |
   | --- | --- | --- |
   | 1 | $15.000 | $15.000 |
   | 2 | $28.000 | $15.000 |
   | 3 | $38.000 | $30.000 |
   | 4 | $53.000 (3 + 1) | $30.000 |
   | 5 | $66.000 (3 + 2) | $45.000 |
   | 6 | $76.000 (3 + 3) | $45.000 |

2. EL SISTEMA DEBE aplicar la promoción sobre todas las unidades a precio establecido del producto en la venta juntas, no por toque: si se agregan de una en una, el total se recalcula con cada unidad.
3. EL SISTEMA NO DEBE contar para la promoción las unidades con precio de rebaja (VENTA-08); van en sus propias líneas a su precio de rebaja, así que nunca se acumulan rebaja y promoción en la misma unidad.
4. EL SISTEMA DEBE calcular en el servidor, dentro de `registrar_venta` (VENTA-04), el total de cada línea con la promoción leída de la base de datos, no del cliente.
5. SI la promoción de un producto cambió, se activó o se desactivó desde que se cargó la pantalla, de modo que el total esperado por el cliente no coincide, ENTONCES EL SISTEMA DEBE rechazar la venta con `PROMOCION_CAMBIO`, refrescar los productos, conservar las cantidades del carrito y mostrar el nuevo total para que el usuario lo confirme (igual que `PRECIO_CAMBIO`, VENTA-04.5).
6. MIENTRAS la promoción esté desactivada o no exista, EL SISTEMA DEBE cobrar a precio establecido.

### PROMO-04 — Promoción en la pantalla de venta
1. EL SISTEMA DEBE mostrar en la tarjeta de un producto con promoción activa una etiqueta con texto: "2x1", "3x2" o "Lleva N paga M", y en la escala la oferta de mayor cantidad, por ejemplo "3 por $38.000".
2. CUANDO el usuario toca un producto con promoción "Lleva N, paga M", EL SISTEMA DEBE agregar N unidades de una vez (por ejemplo, 2 en un 2x1).
   SI las existencias no alcanzan para las N (INV-04), ENTONCES EL SISTEMA DEBE agregar las que queden y avisar "Solo quedan N unidades de «X»: la promoción no se completa".
3. CUANDO el usuario toca un producto con promoción "Precio por cantidad", EL SISTEMA DEBE sumar 1 unidad y recalcular el total de la línea según PROMO-03.
4. EL SISTEMA DEBE seguir permitiendo editar la cantidad de la línea (VENTA-01.3); el total se recalcula según PROMO-03 con cualquier cantidad.
5. EL SISTEMA DEBE mostrar en la línea del carrito con promoción aplicada:
   - el total de la línea y, tachado, el total a precio establecido;
   - cómo se armó, por ejemplo "3 por $38.000 + 1 × $15.000" o "2x1 × 2";
   - la etiqueta "Promo" con texto.
6. EL SISTEMA DEBE mostrar en el cobro, además del valor rebajado (VENTA-08.8), el valor descontado por promociones.
7. EL SISTEMA DEBE mostrar en el detalle de la venta (Mi turno, Pendientes, Turnos) las líneas con promoción marcadas como tales, con el total cobrado, el total a precio establecido y cómo se armó.

### PROMO-05 — Registro y reportes
1. EL SISTEMA DEBE guardar en `venta_items`, para cada línea con promoción, la cantidad, el precio establecido, el **total cobrado de la línea** (sin redondear a un precio unitario, porque 3 por $38.000 no da un entero por unidad) y una copia de la promoción aplicada y de cómo se armó.
2. CUANDO se anula una venta con promoción, EL SISTEMA DEBE devolver todas sus unidades a las existencias (INV-05) y excluir su valor de los totales, como cualquier otra venta.
3. EL SISTEMA DEBE mostrar en el tablero el valor descontado por promociones en el rango (suma de `cantidad × precio_lista − total de la línea` de ventas no anuladas) y cuántas unidades se vendieron con promoción, aparte del valor rebajado (REP-02.5).
4. EL SISTEMA DEBE incluir en la hoja Ítems del Excel las columnas "Total línea", "Promoción" (descripción, por ejemplo "3 por $38.000 + 1 × $15.000") y "Descuento promoción" (REP-04.5).
5. EL SISTEMA NO DEBE escribir en `auditoria` cada venta con promoción: la promoción la configura el admin y su cambio ya queda auditado (PROMO-02.6). Las ventas con rebaja siguen auditándose (VENTA-08.11).

---

## 5. TURNO — Turno de caja

### TURNO-01 — Turno obligatorio y único
1. SI un usuario sin turno abierto intenta registrar una venta o un movimiento, ENTONCES EL SISTEMA DEBE rechazarlo con `SIN_TURNO` y llevarlo a "Abrir turno".
2. SI un usuario con un turno abierto intenta abrir otro, ENTONCES EL SISTEMA DEBE rechazarlo con `TURNO_YA_ABIERTO`.
3. EL SISTEMA DEBE garantizar en la base de datos (índice único parcial) que cada usuario tiene como máximo un turno `abierto`, incluso con solicitudes simultáneas.
4. CUANDO un usuario con turno abierto entra a la app, EL SISTEMA DEBE llevarlo directamente a la pantalla de venta.

### TURNO-02 — Apertura con base
1. CUANDO el usuario abre un turno con una base entera mayor o igual a 0, EL SISTEMA DEBE crear el turno en estado `abierto` con `abierto_en` = hora del servidor.
2. SI la base es negativa o no es entera, ENTONCES EL SISTEMA DEBE rechazarla.

### TURNO-03 — Cierre ciego
**Historia:** Como dueño, quiero que el cajero cuente el efectivo sin saber cuánto debería haber, para detectar faltantes reales.

**Criterios de aceptación:**
1. MIENTRAS el turno esté abierto, EL SISTEMA DEBE mostrar al usuario solo la lista de sus ventas y el total general vendido, y NO DEBE mostrarle el efectivo esperado, el total en efectivo ni totales por método de pago. El servidor tampoco debe exponer esos totales al dueño del turno mientras esté abierto.
2. CUANDO el usuario confirma el cierre con un efectivo contado entero mayor o igual a 0, EL SISTEMA DEBE calcular en el servidor esperado y diferencia, guardar `efectivo_contado`, `efectivo_esperado`, `diferencia` y `cerrado_en`, y cambiar el estado según TURNO-05.
3. CUANDO el cierre se completa, EL SISTEMA DEBE mostrar el resumen final: base, ventas por método, ingresos, egresos, esperado, contado y diferencia, indicando "Sobrante" o "Faltante".
4. EL SISTEMA DEBE pedir una confirmación antes de cerrar ("¿Confirmas que contaste $X?"), porque el cierre no se puede deshacer `[NUEVO]`.
5. SI el usuario intenta cerrar un turno que no es suyo o que no está abierto, ENTONCES EL SISTEMA DEBE rechazarlo con `TURNO_NO_PERMITIDO`.

### TURNO-04 — Fórmula del esperado (en el servidor)
1. EL SISTEMA DEBE calcular, solo en Postgres:
   `esperado = base + ventas_efectivo_no_anuladas + ingresos_efectivo_aprobados − egresos_efectivo_(pendientes + aprobados)`
   `diferencia = contado − esperado`
2. EL SISTEMA DEBE contar como "ventas en efectivo" la suma de los pagos con método `efectivo` de ventas en estado `activa` o `anulacion_solicitada` (es decir, no `anulada`). El cambio entregado no forma parte de esa suma.
3. EL SISTEMA DEBE excluir de la fórmula los pagos y movimientos con método `transferencia` o `datafono`.
4. EL SISTEMA DEBE excluir los egresos `rechazados`.

### TURNO-05 — Estado tras el cierre y recálculo
1. CUANDO se cierra un turno con egresos pendientes o ventas en `anulacion_solicitada`, EL SISTEMA DEBE dejarlo en `cerrado_pendiente`.
2. CUANDO se cierra un turno sin solicitudes pendientes, EL SISTEMA DEBE dejarlo en `cerrado`.
3. CUANDO se aprueba o rechaza un egreso, o se resuelve o ejecuta una anulación, de un turno `cerrado_pendiente`, EL SISTEMA DEBE recalcular `efectivo_esperado` y `diferencia` (con el `efectivo_contado` original) en la misma transacción.
4. CUANDO se resuelve la última solicitud de un turno `cerrado_pendiente`, EL SISTEMA DEBE pasarlo a `cerrado`.
5. MIENTRAS un turno esté `cerrado`, EL SISTEMA NO DEBE permitir cambios en sus ventas, pagos ni movimientos.
6. CUANDO se recalcula un turno, EL SISTEMA DEBE registrar en `auditoria` el esperado y la diferencia anteriores y nuevos `[NUEVO]`.

### TURNO-06 — Totales por método
1. EL SISTEMA DEBE mostrar en el resumen del turno los totales de `transferencia` (desglosados por subtipo: Nequi, Daviplata, Bancolombia, otro) y de `datafono`, para cruzarlos con el banco y el voucher del datáfono.

### TURNO-07 — Turnos abiertos de días anteriores `[NUEVO]`
1. CUANDO un usuario entra con un turno abierto desde antes del día actual (hora Bogotá), EL SISTEMA DEBE mostrarle un aviso para que lo cierre.
2. EL SISTEMA DEBE mostrar al admin, en "Turnos", los turnos abiertos y su antigüedad, para que le pida al dueño del turno que lo cierre.

### TURNO-08 — Solo el dueño cierra su turno `[NUEVO]`
1. EL SISTEMA DEBE permitir cerrar un turno únicamente a su dueño, sin importar el rol de quien lo intente.
2. SI un admin o superadmin intenta cerrar el turno de otro usuario, ENTONCES EL SISTEMA DEBE rechazarlo con `TURNO_NO_PERMITIDO`. No existen cierres forzados.

---

## 6. VENTA — Ventas y pagos

### VENTA-01 — Pantalla de venta
1. EL SISTEMA DEBE mostrar una cuadrícula de productos activos con foto, nombre y precio, con buscador por nombre (sin distinguir mayúsculas ni tildes) y filtro por categoría.
2. CUANDO el usuario toca un producto, EL SISTEMA DEBE agregarlo al carrito con el precio establecido o sumar 1 a esa línea; la rebaja se maneja según VENTA-08 y las promociones según PROMO-04 (un 2x1 agrega 2) `[CAMBIO: PROMO]`.
3. EL SISTEMA DEBE permitir editar la cantidad (entero de 1 a 999, sin superar las existencias según INV-04), quitar ítems y vaciar el carrito, y mostrar el total en todo momento `[CAMBIO: INV]`.
4. EL SISTEMA DEBE mostrar los botones con un área táctil de al menos 44 × 44 px.
5. SI el carrito está vacío, ENTONCES EL SISTEMA DEBE deshabilitar el botón "Cobrar".

### VENTA-02 — Métodos de pago
1. EL SISTEMA DEBE aceptar los métodos `efectivo`, `transferencia` y `datafono`.
2. CUANDO el método es `efectivo`, EL SISTEMA DEBE pedir el monto recibido y mostrar el cambio (`recibido − porción en efectivo`), con atajos de billetes comunes ($2.000, $5.000, $10.000, $20.000, $50.000, $100.000 y "Exacto") `[NUEVO: atajos]`.
3. SI el monto recibido es menor que la porción en efectivo, ENTONCES EL SISTEMA DEBE impedir confirmar y mostrar cuánto falta.
4. CUANDO el método es `transferencia`, EL SISTEMA DEBE exigir el subtipo (Nequi, Daviplata, Bancolombia u otro) y permitir una referencia opcional de hasta 50 caracteres.
5. CUANDO el método es `datafono`, EL SISTEMA DEBE permitir un número de aprobación opcional de hasta 50 caracteres.

### VENTA-03 — Pago mixto
1. EL SISTEMA DEBE permitir varios pagos en una venta, con un máximo de uno por cada combinación método/subtipo `[NUEVO: límite]`.
2. SI la suma de los pagos no es exactamente igual al total, ENTONCES EL SISTEMA DEBE impedir confirmar y mostrar cuánto falta o sobra, y el servidor DEBE rechazarlo con `PAGOS_NO_CUADRAN`.
3. EL SISTEMA DEBE calcular el cambio solo sobre la porción en efectivo y NO DEBE guardar el cambio como pago.
4. CUANDO el usuario agrega un segundo método, EL SISTEMA DEBE proponer como monto el saldo que falta.
5. SI algún pago tiene monto 0 o negativo, ENTONCES EL SISTEMA DEBE rechazarlo.

### VENTA-04 — Transacción única
1. CUANDO el usuario confirma el cobro, EL SISTEMA DEBE guardar la venta, sus ítems y sus pagos, y descontar las existencias (INV-04.3), en una sola transacción mediante la función SQL `registrar_venta` `[CAMBIO: INV]`.
2. EL SISTEMA DEBE copiar en `venta_items` el nombre y el precio establecido del producto vigentes en ese momento, leídos de la base de datos (no del cliente) `[CAMBIO: VENTA-08]`.
3. EL SISTEMA DEBE calcular el total en el servidor como la suma de `cantidad × precio_unitario`, donde `precio_unitario` es el precio establecido leído de la base o, si el ítem lleva rebaja, el precio de rebaja validado según VENTA-08 `[CAMBIO: VENTA-08]`; las líneas con promoción suman su total calculado según PROMO-03 `[CAMBIO: PROMO]`.
4. SI cualquier validación falla, ENTONCES EL SISTEMA DEBE revertir todo, sin dejar ventas, ítems ni pagos a medias.
5. SI el precio de un producto cambió desde que se cargó la pantalla, ENTONCES EL SISTEMA DEBE rechazar con `PRECIO_CAMBIO`, refrescar los precios y pedir al usuario confirmar el nuevo total `[NUEVO]`.

### VENTA-05 — Rapidez
1. EL SISTEMA DEBE permitir completar un cobro típico (1 a 3 productos, un método) en menos de 15 segundos en un celular de gama media, con no más de 4 toques después de elegir los productos.
2. CUANDO la venta se guarda, EL SISTEMA DEBE mostrar una confirmación breve con el total y el cambio, vaciar el carrito y quedar listo para la siguiente venta.

### VENTA-06 — Evitar ventas duplicadas `[NUEVO]`
1. EL SISTEMA DEBE generar en el cliente un identificador único por intento de cobro y enviarlo a `registrar_venta`.
2. SI llega dos veces el mismo identificador (doble toque, reintento por red), ENTONCES EL SISTEMA DEBE devolver la venta ya creada sin duplicarla.
3. MIENTRAS se envía el cobro, EL SISTEMA DEBE deshabilitar el botón de confirmar.

### VENTA-07 — Número de venta legible `[NUEVO]`
1. EL SISTEMA DEBE asignar a cada venta un número consecutivo (`numero`) para referirse a ella en solicitudes, devoluciones y reportes (por ejemplo, "Venta #152").

### VENTA-08 — Precio de rebaja `[NUEVO]`
1. CUANDO el usuario toca un producto, EL SISTEMA DEBE agregar una unidad con el precio establecido (o sumarla a la línea de ese producto con precio establecido), sin pasos extra (VENTA-05).
2. EL SISTEMA DEBE ofrecer siempre, en cada tarjeta de producto, la opción de agregar una unidad con precio de rebaja; al elegirla, EL SISTEMA DEBE pedir el precio unitario de rebaja, indicando el mínimo permitido, y agregar esa unidad.
3. EL SISTEMA DEBE aplicar el precio de rebaja solo a la unidad que se agrega; NO DEBE cambiar el precio de otras unidades del mismo producto ni de otros productos.
4. EL SISTEMA DEBE agrupar las unidades en líneas por producto y precio cobrado:
   - unidades del mismo producto con el mismo precio (establecido, o la misma rebaja) se suman en una sola línea;
   - unidades con precios de rebaja distintos van en líneas separadas, por ejemplo "Arepa (rebaja $4.000)" y "Arepa (rebaja $3.500)";
   - las unidades con precio establecido van en una línea aparte de las rebajadas, por ejemplo "Arepa" y "Arepa (rebaja $4.000)".
5. SI el precio de rebaja no es un entero menor que el precio establecido y mayor o igual al 60 % de él (rebaja máxima del 40 %, mínimo `⌈precio × 0,6⌉`), ENTONCES EL SISTEMA DEBE impedir agregarlo mostrando el rango permitido, y el servidor DEBE rechazar la venta con `REBAJA_INVALIDA`.
6. EL SISTEMA DEBE permitir la rebaja a cualquier usuario con turno abierto (cajero, admin o superadmin), sin aprobación ni motivo, dentro del límite de VENTA-08.5.
7. EL SISTEMA DEBE permitir cambiar la cantidad y quitar cada línea del carrito por separado (VENTA-01.3).
8. EL SISTEMA DEBE mostrar en el carrito y en el detalle de la venta las líneas con rebaja marcadas como tales, con el precio establecido tachado junto al de rebaja; en el cobro, DEBE mostrar el total a precio establecido tachado y el valor total rebajado.
9. EL SISTEMA DEBE guardar en `venta_items` una fila por línea, con el precio establecido (`precio_lista`) y el precio cobrado (`precio_unitario`).
10. SI el precio establecido de un producto cambió desde que se cargó la pantalla, ENTONCES EL SISTEMA DEBE responder con `PRECIO_CAMBIO` (VENTA-04.5); las líneas con rebaja se conservan si su precio sigue dentro del rango nuevo y, si no, EL SISTEMA DEBE marcarlas para que el usuario las corrija antes de cobrar.
11. CUANDO se registra una venta con al menos una línea con rebaja, EL SISTEMA DEBE escribir en `auditoria` la acción `venta_con_rebaja` con el número de venta, el usuario, el turno y, por cada línea rebajada, producto, cantidad, precio establecido, precio cobrado y porcentaje de rebaja (AUD-01).

### VENTA-09 — Cobrar por encima del precio establecido `[NUEVO tras desplegar la fase 14]`
**Historia:** Como superadmin, quiero poder permitir que se cobre un producto por encima de su precio establecido (por ejemplo, $18.000 → $20.000) y apagarlo cuando ya no lo necesite, sin cambiar el precio del producto.

**Criterios de aceptación:**
1. EL SISTEMA DEBE guardar un ajuste global "Permitir cobrar por encima del precio establecido", apagado por defecto. Con el ajuste apagado, la venta funciona exactamente como en VENTA-08.
2. EL SISTEMA DEBE ofrecer al superadmin una pantalla **Ajustes** en el menú, con un interruptor para prender y apagar este ajuste. EL SISTEMA NO DEBE mostrar la pantalla a admins ni cajeros, y el servidor DEBE rechazar el cambio con `SIN_PERMISO` si no lo pide un superadmin activo.
3. CUANDO el superadmin cambia el ajuste, EL SISTEMA DEBE escribir en `auditoria` la acción `ajuste_cambiado` con el valor anterior y el nuevo (AUD-01), que en la consulta de auditoría se lee "Cambio de ajustes".
4. MIENTRAS el ajuste esté prendido, EL SISTEMA DEBE permitir a cualquier usuario con turno abierto (cajero, admin o superadmin), sin aprobación ni motivo, agregar una unidad con un precio mayor que el establecido desde el mismo botón de la tarjeta (VENTA-08.2). En ese caso:
   - el botón dice **Precio** en lugar de "Rebaja" y el diálogo se titula **Cambiar precio**;
   - el campo se llama "Precio a cobrar" e indica el rango completo, por ejemplo "Entre $ 10.800 y $ 36.000 · rebaja máxima 40 % · aumento máximo 100 %";
   - el diálogo muestra, según el precio digitado, "Rebaja de $ X (N %)" o "Aumento de $ X (N %)".
5. EL SISTEMA DEBE aceptar como precio mayor solo un entero mayor que el precio establecido y menor o igual al doble de él (aumento máximo del 100 %). SI está fuera de rango, o es mayor que el establecido con el ajuste apagado, ENTONCES EL SISTEMA DEBE impedir agregarlo y el servidor DEBE rechazar la venta con `REBAJA_INVALIDA`. Las rebajas siguen con el límite de VENTA-08.5.
6. EL SISTEMA DEBE tratar las unidades con precio mayor igual que las rebajadas: van en su propia línea por producto y precio cobrado (VENTA-08.4), por ejemplo "Arepa (precio $ 20.000)", y no cuentan para promociones (PROMO-03.3).
7. EL SISTEMA DEBE marcar esas líneas con la insignia **Aumento** en el carrito y en el detalle de la venta, con el precio establecido tachado junto al cobrado; en el cobro, DEBE mostrar el valor total aumentado ("Aumentos +$ X") aparte del rebajado, y el total a precio establecido tachado solo si es distinto del total a cobrar.
8. SI el superadmin apaga el ajuste mientras un carrito tiene líneas con precio mayor, ENTONCES EL SISTEMA DEBE rechazar el cobro con `REBAJA_INVALIDA`, marcar esas líneas con "Ya no se permite cobrar por encima del precio establecido. Quítala." y deshabilitar "Cobrar" hasta que se quiten (igual que VENTA-08.10). Las ventas ya registradas no cambian.
9. CUANDO se registra una venta con al menos una línea con precio mayor, EL SISTEMA DEBE escribir en `auditoria` la acción `venta_con_aumento` con el número de venta, el usuario, el turno y, por cada línea aumentada, producto, cantidad, precio establecido, precio cobrado y porcentaje de aumento (AUD-01). Una venta con rebajas y aumentos deja las dos filas.

---

## 7. MOV — Egresos e ingresos

### MOV-01 — Registrar egreso
1. CUANDO el usuario registra un egreso con concepto (3 a 120 caracteres), monto entero mayor que 0 y método, EL SISTEMA DEBE guardarlo en su turno abierto.
2. EL SISTEMA DEBE aceptar como métodos de egreso `efectivo`, `transferencia` y `datafono` `[NUEVO: se confirma que usan los mismos métodos de venta]`; solo los de `efectivo` afectan el esperado.
3. CUANDO el usuario adjunta una foto de recibo, EL SISTEMA DEBE comprimirla igual que en PROD-03 y subirla al bucket privado `recibos`.
4. SI la subida de la foto falla, ENTONCES EL SISTEMA DEBE avisar y permitir guardar el egreso sin foto o reintentar.

### MOV-02 — Estado inicial según rol
1. CUANDO un cajero registra un egreso, EL SISTEMA DEBE guardarlo como `pendiente`.
2. CUANDO un admin o superadmin registra un egreso, EL SISTEMA DEBE guardarlo como `aprobado`, con `revisado_por` = él mismo, y registrarlo en `auditoria`.

### MOV-03 — Revisión de egresos
1. CUANDO un admin aprueba un egreso pendiente, EL SISTEMA DEBE marcarlo `aprobado` con `revisado_por` y `revisado_en`.
2. CUANDO un admin rechaza un egreso, EL SISTEMA DEBE exigir un motivo (3 a 200 caracteres), marcarlo `rechazado` y dejar de restarlo del esperado.
3. SI el egreso ya fue revisado, ENTONCES EL SISTEMA DEBE rechazar una segunda revisión con `YA_REVISADO` (por ejemplo, dos admins al mismo tiempo).
4. SI un cajero intenta aprobar o rechazar un egreso, ENTONCES EL SISTEMA DEBE rechazarlo en el servidor.
5. CUANDO se revisa un egreso de un turno `cerrado_pendiente`, EL SISTEMA DEBE aplicar TURNO-05.3.

### MOV-04 — Ingresos extra
1. CUANDO un admin o superadmin registra un ingreso extra con concepto, monto mayor que 0 y método, EL SISTEMA DEBE guardarlo como `aprobado` y registrarlo en `auditoria`.
2. SI un cajero intenta registrar un ingreso, ENTONCES EL SISTEMA DEBE rechazarlo en el servidor.
3. EL SISTEMA DEBE registrar todo movimiento (ingreso o egreso) únicamente en el turno abierto de quien lo registra; nadie puede registrar movimientos en el turno de otro usuario. Para dejar sencillo en una caja, se cambia el efectivo de la base de ese turno, fuera del sistema.
4. SI un admin intenta registrar un ingreso o egreso sin tener un turno abierto propio, ENTONCES EL SISTEMA DEBE rechazarlo con `SIN_TURNO` (TURNO-01.1).

### MOV-05 — Ver recibos `[NUEVO]`
1. CUANDO un admin, o el usuario que subió el recibo, lo abre, EL SISTEMA DEBE servirlo con una URL firmada que caduque en 10 minutos o menos.
2. SI otro usuario intenta leer un recibo, ENTONCES EL SISTEMA DEBE negar el acceso.

---

## 8. ANUL — Anulaciones

### ANUL-01 — Estados
1. EL SISTEMA DEBE manejar los estados de venta `activa`, `anulacion_solicitada` y `anulada`, con estas transiciones únicamente:
   - `activa` → `anulacion_solicitada` (solicitud)
   - `anulacion_solicitada` → `anulada` (aprobación)
   - `anulacion_solicitada` → `activa` (rechazo, con `motivo_rechazo`)
   - `activa` → `anulada` (anulación directa de admin)
2. SI se intenta cualquier otra transición, ENTONCES EL SISTEMA DEBE rechazarla con `ESTADO_INVALIDO`.

### ANUL-02 — Quién solicita y quién anula
1. CUANDO un usuario solicita anular una venta con un motivo (3 a 200 caracteres), EL SISTEMA DEBE pasarla a `anulacion_solicitada` y guardar `motivo_solicitud` y `solicitada_por`.
2. EL SISTEMA DEBE permitir al cajero solicitar anulaciones solo de ventas de sus propios turnos (ver pregunta abierta P3).
3. CUANDO un admin aprueba una solicitud o anula directamente (con motivo obligatorio), EL SISTEMA DEBE pasarla a `anulada` con `anulada_por` y `anulada_en`, y registrarlo en `auditoria`.
4. CUANDO un admin rechaza una solicitud, EL SISTEMA DEBE exigir motivo y volver la venta a `activa`. Debe conservar `motivo_solicitud`, `solicitada_por` y `motivo_rechazo` para que el solicitante vea el resultado (REP-05.2). Si se vuelve a solicitar, se reemplazan esos campos, y el historial completo queda en `auditoria`.
5. SI un cajero intenta anular o resolver una solicitud, ENTONCES EL SISTEMA DEBE rechazarlo en el servidor.

### ANUL-03 — Turnos cerrados
1. SI la venta pertenece a un turno `cerrado`, ENTONCES EL SISTEMA DEBE rechazar la solicitud y la anulación con `TURNO_CERRADO` y sugerir registrar una devolución.
2. CUANDO el usuario registra una devolución, EL SISTEMA DEBE crearla como egreso en su turno abierto actual, con concepto "Devolución venta #N" y referencia a la venta original (`venta_id`) `[NUEVO: referencia]`, sujeta a las reglas de MOV-02.
3. CUANDO se anula una venta de un turno `cerrado_pendiente`, EL SISTEMA DEBE aplicar TURNO-05.3.

### ANUL-04 — Anulación completa, nada se borra
1. EL SISTEMA DEBE anular siempre la venta completa (no ítems sueltos), devolviendo sus unidades al inventario (INV-05) `[CAMBIO: INV]`.
2. EL SISTEMA NO DEBE borrar ventas, ítems, pagos ni movimientos; no existen políticas `DELETE` para esas tablas. La única excepción es el reinicio manual de datos de prueba (NFR-13) `[CAMBIO: NFR-13]`.

---

## 9. REP — Reportes y exportación

### REP-01 — Bandeja de pendientes
1. CUANDO el admin abre "Pendientes", EL SISTEMA DEBE listar juntos los egresos pendientes y las solicitudes de anulación, del más antiguo al más reciente, mostrando tipo, usuario, monto, concepto o motivo, fecha y estado del turno.
2. EL SISTEMA DEBE mostrar en el menú un contador con el número de pendientes, actualizado al menos cada 60 segundos y tras cada aprobación o rechazo.
3. CUANDO el admin aprueba o rechaza desde la bandeja, EL SISTEMA DEBE quitar el elemento de la lista sin recargar la pantalla.
4. EL SISTEMA DEBE permitir ver la foto del recibo y el detalle de la venta (ítems y pagos) desde la bandeja.

### REP-02 — Tablero
1. CUANDO el admin elige un rango de fechas (por defecto "hoy" en hora Bogotá), EL SISTEMA DEBE mostrar: ventas por método de pago, por usuario y por producto; egresos aprobados y pendientes; ingresos; número de ventas y ticket promedio.
2. EL SISTEMA DEBE excluir las ventas `anuladas` de los totales y mostrarlas aparte como conteo y valor.
3. EL SISTEMA DEBE agrupar las ventas por la fecha de `creada_en` en hora Bogotá (ver pregunta abierta P10).
4. EL SISTEMA DEBE ofrecer atajos de rango: hoy, ayer, últimos 7 días, este mes `[NUEVO]`.
5. EL SISTEMA DEBE mostrar en el tablero el valor total rebajado en el rango (suma de `(precio_lista − precio_unitario) × cantidad` de ventas no anuladas) y cuántos ítems llevaron rebaja `[NUEVO: VENTA-08]`.
6. EL SISTEMA DEBE mostrar el valor descontado por promociones y las unidades vendidas con promoción (PROMO-05.3) `[NUEVO: PROMO]`.
7. EL SISTEMA DEBE mostrar aparte el valor total aumentado en el rango (suma de `(precio_unitario − precio_lista) × cantidad` de ventas no anuladas con precio mayor) y cuántos ítems llevaron aumento; las rebajas de REP-02.5 no incluyen los aumentos `[NUEVO: VENTA-09]`.

### REP-03 — Historial de turnos
1. EL SISTEMA DEBE listar los turnos con usuario, apertura, cierre, base, esperado, contado, diferencia y estado, filtrables por fecha, usuario y estado.
2. CUANDO el admin abre un turno, EL SISTEMA DEBE mostrar su resumen completo (TURNO-06), sus ventas y sus movimientos.
3. EL SISTEMA DEBE resaltar las diferencias distintas de 0 (faltante en rojo, sobrante en ámbar) con texto, no solo con color.

### REP-04 — Exportar a Excel
1. CUANDO el admin exporta un rango de fechas, EL SISTEMA DEBE generar un archivo `.xlsx` con `exceljs` y una hoja por tabla: Ventas, Ítems, Pagos, Movimientos y Turnos.
2. EL SISTEMA DEBE escribir los montos como números enteros con formato de pesos y las fechas en hora Bogotá.
3. EL SISTEMA DEBE nombrar el archivo `kioski_<desde>_<hasta>.xlsx` `[CAMBIO: nombre Kioski]`.
4. SI el rango no tiene datos, ENTONCES EL SISTEMA DEBE avisar en lugar de descargar un archivo vacío.
5. EL SISTEMA DEBE incluir en la hoja Ítems las columnas "Precio establecido", "Precio cobrado", "Rebaja" (`precio_lista − precio_unitario` por unidad, 0 si no hubo) `[NUEVO: VENTA-08]` y "Aumento" (`precio_unitario − precio_lista` por unidad, 0 si no hubo) `[NUEVO: VENTA-09]`, más "Total línea", "Promoción" y "Descuento promoción" (PROMO-05.4) `[NUEVO: PROMO]`.
6. EL SISTEMA DEBE agregar la hoja "Inventario" con los movimientos de inventario del rango (fecha, producto, tipo, cantidad, existencias resultantes, usuario, nota o venta) y la hoja "Existencias" con las existencias actuales de cada producto `[NUEVO: INV]`.

### REP-05 — Vista del cajero
1. EL SISTEMA DEBE mostrar al cajero, en "Mi turno", sus ventas con el total general, sus egresos y sus solicitudes del turno actual con su estado, sin el esperado ni totales por método (TURNO-03.1).
2. EL SISTEMA DEBE mostrar al cajero el estado de sus solicitudes (pendiente, aprobada, rechazada con motivo), incluidas las de turnos ya cerrados.
3. SI un cajero intenta leer turnos, ventas o movimientos de otros usuarios, ENTONCES EL SISTEMA DEBE negarlo por RLS.

---

## 9A. NOTIF — Notificaciones a los admins `[NUEVO]`

**Historia:** Como admin, quiero enterarme en el momento en que un cajero registra un egreso o pide anular una venta, y llegar con un toque a la solicitud en Pendientes, para revisarla de una vez sin estar pendiente de la bandeja.

### NOTIF-01 — Qué se notifica y a quién
1. CUANDO se crea un egreso en estado `pendiente` (MOV-02.1), EL SISTEMA DEBE crear una notificación para cada admin y superadmin activo.
2. CUANDO una venta pasa a `anulacion_solicitada` (ANUL-02.1), EL SISTEMA DEBE crear una notificación para cada admin y superadmin activo, excepto quien hizo la solicitud.
3. EL SISTEMA NO DEBE notificar lo que no espera revisión: egresos e ingresos autoaprobados de un admin (MOV-02.2, MOV-04.1), anulaciones directas (ANUL-02.3), devoluciones autoaprobadas ni aprobaciones o rechazos.
4. EL SISTEMA DEBE crear las notificaciones en el servidor, en la misma transacción que el egreso o la solicitud (NFR-01): si la solicitud falla, no queda ninguna notificación, y el cliente no puede crear, enviar ni modificar notificaciones de otros.
5. EL SISTEMA DEBE guardar en cada notificación el tipo, la solicitud a la que apunta, quién la originó y un texto legible, por ejemplo:
   - "Egreso pendiente · $25.000 · Bolsa de hielo · Andrés Ríos"
   - "Solicitud de anulación · Venta #42 · $41.000 · Cliente pagó dos veces · Andrés Ríos"
6. SI una solicitud se vuelve a pedir después de un rechazo (ANUL-02.4), ENTONCES EL SISTEMA DEBE notificarla otra vez, como una solicitud nueva.

### NOTIF-02 — Campana en la app
1. EL SISTEMA DEBE mostrar a admins y superadmins, en el encabezado de todas las pantallas y junto al selector de tema (en el celular, en un mismo grupo con él, NFR-14.3), una campana con nombre accesible y el número de notificaciones no leídas (por ejemplo, "Notificaciones, 3 sin leer"); con 0 no muestra número. El cajero no ve la campana.
2. EL SISTEMA DEBE actualizar el número al menos cada 60 segundos, al volver a la app y al recibir una notificación push con la app abierta.
3. CUANDO el admin abre la campana, EL SISTEMA DEBE listar sus notificaciones de la más reciente a la más antigua (las últimas 30), con el texto, hace cuánto llegó ("hace 5 min"), una marca de no leída y el estado actual de la solicitud: "Pendiente", o "Ya revisada" con el resultado si la resolvió él u otro admin.
4. CUANDO el admin toca una notificación, EL SISTEMA DEBE marcarla como leída y llevarlo a la solicitud en Pendientes (NOTIF-04).
5. EL SISTEMA DEBE ofrecer "Marcar todas como leídas".
6. CUANDO cualquier admin resuelve una solicitud, EL SISTEMA DEBE marcar como leídas las notificaciones de esa solicitud para todos los admins, porque ya no requieren acción.
7. MIENTRAS no haya notificaciones, EL SISTEMA DEBE mostrar "No tienes notificaciones".

### NOTIF-03 — Notificaciones push en el dispositivo
1. EL SISTEMA DEBE ofrecer al admin, dentro de la campana, "Activar notificaciones en este dispositivo". CUANDO lo toca, EL SISTEMA DEBE pedir el permiso del navegador y, si lo concede, registrar la suscripción de ese dispositivo a su nombre.
2. EL SISTEMA NO DEBE pedir el permiso del navegador sin que el admin toque una opción para activarlas (ni al entrar ni al cargar la app).
10. CUANDO un admin abre la app en un dispositivo donde las notificaciones están inactivas y se pueden activar (hay soporte, no están bloqueadas y el servidor tiene llaves), EL SISTEMA DEBE mostrar una ventana "Activa las notificaciones" que explique para qué sirven, con "Activar" (pide el permiso en ese toque) y "Ahora no". CUANDO elige "Ahora no", EL SISTEMA NO DEBE volver a mostrarla en ese dispositivo durante 7 días; la campana sigue ofreciendo activarlas. EL SISTEMA NO DEBE mostrarla durante un cobro en curso `[NUEVO tras desplegar la fase 14]`.
3. CUANDO se crea una notificación (NOTIF-01), EL SISTEMA DEBE enviar una notificación push a cada dispositivo suscrito de cada destinatario, con el título ("Egreso pendiente" o "Solicitud de anulación") y el texto de NOTIF-01.5.
4. EL SISTEMA DEBE agrupar las notificaciones push por solicitud, de modo que un reenvío no muestre dos avisos iguales en el mismo dispositivo.
5. SI el envío push falla o tarda, ENTONCES EL SISTEMA NO DEBE hacer fallar ni demorar el registro del egreso o de la solicitud; la notificación igual queda en la campana.
6. SI el servicio push del navegador responde que la suscripción ya no existe (expiró o el usuario revocó el permiso), ENTONCES EL SISTEMA DEBE borrar esa suscripción.
7. EL SISTEMA DEBE mostrar en la campana el estado del dispositivo y la acción que corresponda:
   - "Notificaciones activas en este dispositivo" con la opción "Desactivar";
   - "Bloqueadas en el navegador" con instrucciones para habilitarlas en los ajustes;
   - en iPhone o iPad sin instalar, "Instala Kioski en la pantalla de inicio para recibir notificaciones" (Safari solo permite push a apps instaladas, iOS 16.4 o posterior);
   - "Este navegador no admite notificaciones" cuando no hay soporte.
8. CUANDO el admin cierra sesión, o su cuenta pasa a cajero o se desactiva (USR-02), EL SISTEMA DEBE borrar sus suscripciones de ese dispositivo o de todos, respectivamente, para que un celular compartido no siga recibiendo avisos de admin.
9. CUANDO llega una notificación push con Kioski abierto y visible, EL SISTEMA DEBE actualizar la campana y la bandeja de Pendientes en ese momento, además de mostrar el aviso del sistema.

### NOTIF-04 — Al tocar la notificación
1. CUANDO el admin toca una notificación (en la campana o la notificación push), EL SISTEMA DEBE abrir Kioski en "Pendientes" con esa solicitud resaltada (borde de acento y etiqueta "Nueva" con texto, no solo color), desplazada a la vista y con el foco del teclado en ella, lista para aprobar, rechazar, ver el recibo o el detalle de la venta (REP-01.4).
2. CUANDO la notificación push se toca con Kioski ya abierto en el dispositivo, EL SISTEMA DEBE usar esa ventana en lugar de abrir otra.
3. SI la sesión expiró, ENTONCES EL SISTEMA DEBE pedir el ingreso y, después, llevarlo a la solicitud resaltada.
4. SI la solicitud ya fue revisada cuando se abre, ENTONCES EL SISTEMA DEBE avisar "Esta solicitud ya fue revisada por <nombre>: <aprobada | rechazada>" y mostrar la bandeja con el resto de pendientes.
5. SI quien toca la notificación ya no es admin o está inactivo, ENTONCES EL SISTEMA DEBE aplicar las guardas de ruta de AUTH-04 y no mostrar la solicitud.
6. EL SISTEMA DEBE quitar el resaltado cuando la solicitud se resuelve o al salir de Pendientes.

### NOTIF-05 — Privacidad, seguridad y costo
1. EL SISTEMA DEBE permitir a cada usuario leer y marcar solo sus propias notificaciones y gestionar solo sus propias suscripciones (RLS). SI un cajero intenta leer notificaciones o registrar una suscripción, ENTONCES EL SISTEMA DEBE rechazarlo con `SIN_PERMISO`.
2. EL SISTEMA NO DEBE entregar al cliente las suscripciones push de otros usuarios en ninguna respuesta.
3. EL SISTEMA DEBE firmar los envíos push con un par de llaves VAPID cuya llave privada vive solo como secreto del microservicio (NFR-06); el frontend obtiene la llave pública desde la API, sin variables de entorno nuevas.
4. EL SISTEMA NO DEBE registrar en los logs de la API los endpoints ni las llaves de las suscripciones (NFR-11.8).
5. EL SISTEMA DEBE borrar las notificaciones de más de 30 días para mantenerse dentro del plan Free (NFR-03).
6. EL SISTEMA DEBE usar solo servicios gratuitos: Web Push estándar desde el Worker, sin servicios de mensajería de pago.
7. EL SISTEMA NO DEBE escribir en `auditoria` las notificaciones ni las suscripciones: la solicitud que las origina ya queda auditada (AUD-01).

---

## 10. AUD — Auditoría

### AUD-01 — Qué se registra
1. EL SISTEMA DEBE registrar en `auditoria` (usuario, acción, entidad, id, detalle `jsonb` con valores anteriores y nuevos, fecha): ventas con precio de rebaja (VENTA-08.11) `[NUEVO]`, ventas con aumento y cambios de ajustes (VENTA-09.3, VENTA-09.9) `[NUEVO]`, entradas y ajustes de inventario (INV-02.6) `[NUEVO]`, cambios de promociones (PROMO-02.6) `[NUEVO]`, cambios de precio, cambios de producto, anulaciones y sus solicitudes y rechazos, aprobaciones y rechazos de egresos, egresos e ingresos autoaprobados, creación y cambios de usuarios, y recálculos de turnos.
2. EL SISTEMA DEBE escribir la auditoría desde triggers o funciones del servidor, no desde el cliente.

### AUD-02 — Auditoría inmutable `[NUEVO]`
1. EL SISTEMA NO DEBE permitir a ningún rol, desde la API, modificar ni borrar registros de `auditoria`.
2. EL SISTEMA DEBE permitir leer la auditoría solo a admin y superadmin.

### AUD-03 — Consulta de auditoría `[NUEVO]`
1. CUANDO el admin abre "Auditoría", EL SISTEMA DEBE listar los registros recientes con filtro por fecha, usuario y tipo de acción, y mostrar el detalle en lenguaje legible.

---

## 11. Requisitos no funcionales

### NFR-01 — Permisos en el servidor
1. EL SISTEMA DEBE aplicar todos los permisos de la matriz 1.3 con RLS y funciones SQL `security definer` que validen rol, `activo`, propiedad del turno y estado.
2. EL SISTEMA DEBE incluir pruebas pgTAP que demuestren que un cajero **no** puede: leer turnos ajenos, aprobar egresos, anular ventas, editar productos ni cambiar roles.
3. EL SISTEMA DEBE impedir que el cliente inserte o actualice directamente `ventas`, `venta_items`, `pagos`, `movimientos` y `turnos`; solo se modifican mediante funciones SQL `[NUEVO]`.
4. EL SISTEMA DEBE impedir que un usuario cambie su propio `rol` o `activo` mediante `update` a `perfiles` `[NUEVO]`.

### NFR-02 — PWA y dispositivos
1. EL SISTEMA DEBE llamarse **Kioski** (título, manifiesto, nombre al instalar y encabezados) y ser instalable en Android (Chrome) e iOS (Safari, "Agregar a inicio"), con manifiesto, iconos (192, 512 y maskable; `apple-touch-icon`) y `display: standalone`.
2. EL SISTEMA DEBE verse y funcionar bien desde 360 px de ancho, en vertical y horizontal.
3. CUANDO hay una nueva versión desplegada, EL SISTEMA DEBE avisar "Hay una nueva versión" y actualizar al tocar el aviso, sin interrumpir un cobro en curso `[NUEVO]`.

### NFR-03 — Consumo dentro del plan Free
1. EL SISTEMA DEBE mantenerse dentro de 1 GB de almacenamiento de archivos y 5 GB de ancho de banda al mes en Supabase Free.
2. EL SISTEMA DEBE dejar las fotos alrededor de 100 KB y servir las de productos con cabeceras de caché largas.
3. EL SISTEMA DEBE pedir solo las columnas necesarias y paginar las listas largas (50 filas por página) `[NUEVO]`.

### NFR-04 — Mensajes de error
1. EL SISTEMA DEBE traducir cada código de error del servidor a un mensaje en español comprensible para el usuario.
2. SI llega un error desconocido o de red, ENTONCES EL SISTEMA DEBE mostrar "Algo salió mal. Intenta de nuevo." y registrar el detalle técnico solo en la consola.

### NFR-05 — Accesibilidad
1. EL SISTEMA DEBE cumplir contraste WCAG 2.1 AA (4,5:1 para texto normal).
2. EL SISTEMA DEBE asociar etiquetas visibles a cada campo de formulario y anunciar los errores con `aria-live`.
3. EL SISTEMA DEBE permitir usar todas las pantallas con teclado en escritorio, con foco visible.
4. EL SISTEMA DEBE usar teclado numérico en móvil (`inputmode="numeric"`) para los montos `[NUEVO]`.

### NFR-06 — Seguridad de llaves `[NUEVO; modificado por NFR-11]`
1. EL SISTEMA DEBE usar en el frontend una sola variable de entorno, `VITE_API_URL`. El frontend no conoce ninguna llave de Supabase.
2. EL SISTEMA NO DEBE incluir las llaves de Supabase (`anon` ni `service_role`) en el frontend ni en el repositorio; viven solo como secretos del microservicio (Cloudflare Worker).
3. EL SISTEMA DEBE incluir `.env*` y `.dev.vars` en `.gitignore`, y archivos de ejemplo sin valores reales.

### NFR-11 — Microservicio de acceso a datos `[NUEVO]`
**Historia:** Como dueño del sistema, quiero que un único microservicio atienda todas las peticiones a la base de datos, para que el frontend no dependa directamente de Supabase y haya un solo punto de control.

**Criterios de aceptación:**
1. EL SISTEMA DEBE enrutar todas las peticiones del frontend (autenticación, lecturas, escrituras y subida de archivos) a través de una API HTTP/JSON versionada (`/v1`) desplegada en Cloudflare Workers (plan gratuito).
2. EL SISTEMA DEBE permitir una sola excepción: el frontend descarga directamente del CDN de Supabase Storage las fotos públicas de productos, cuyas URLs le entrega la API, para no gastar peticiones del Worker.
3. EL SISTEMA DEBE mantener las operaciones de caja como funciones SQL transaccionales y RLS como segunda defensa. La API reenvía el JWT del usuario a Supabase, así los permisos se aplican en Postgres aunque la API tuviera un error (NFR-01).
4. EL SISTEMA DEBE usar la llave `service_role` en la API solo para la gestión de usuarios, el cambio de contraseña y la lectura de las suscripciones push de los destinatarios al enviar una notificación (NOTIF-03.3), siempre después de verificar al llamador `[CAMBIO: NOTIF]`.
5. SI la API recibe una petición desde un origen no autorizado, ENTONCES EL SISTEMA DEBE rechazarla por CORS.
6. EL SISTEMA DEBE responder los errores siempre como `{ codigo, mensaje }`, con el mensaje en español y el código HTTP adecuado.
7. EL SISTEMA DEBE validar la forma de cada petición en la API antes de llamar a la base de datos.
8. EL SISTEMA NO DEBE registrar en los logs de la API contraseñas, tokens ni cuerpos de petición con datos sensibles.

### NFR-07 — Concurrencia e integridad `[NUEVO]`
1. EL SISTEMA DEBE bloquear las filas involucradas (`select … for update`) al cerrar turnos, revisar movimientos, resolver anulaciones, registrar ventas y mover existencias (INV) `[CAMBIO: INV]`, para que dos operaciones simultáneas no dejen estados inconsistentes.
2. EL SISTEMA DEBE usar la hora del servidor para todas las fechas de negocio, nunca la del dispositivo.

### NFR-08 — Rendimiento `[NUEVO]`
1. EL SISTEMA DEBE cargar la pantalla de venta en menos de 3 segundos en 4G en la primera visita y en menos de 1 segundo en visitas siguientes (recursos en caché del service worker).
2. EL SISTEMA DEBE mantener el bundle inicial de JavaScript por debajo de 300 KB comprimido, cargando aparte las pantallas de admin y `exceljs`.

### NFR-09 — Calidad y pruebas `[NUEVO: consolida la sección 9 del documento original]`
1. EL SISTEMA DEBE pasar pgTAP con al menos 6 escenarios del cálculo de esperado y diferencia: sin movimientos; con egreso pendiente; con egreso rechazado; con venta anulada; con pago mixto; con ingreso extra.
2. EL SISTEMA DEBE pasar pgTAP de cada permiso negativo de NFR-01.2.
3. EL SISTEMA DEBE pasar pgTAP que muestre que `registrar_venta` rechaza pagos que no cuadran sin dejar datos a medias.
4. EL SISTEMA DEBE pasar pgTAP que muestre que no se puede quedar sin superadmin activo.
5. EL SISTEMA DEBE pasar Vitest de: formato COP, cálculo del cambio, validación del pago mixto y mapeo de usuario a correo.
6. EL SISTEMA DEBE pasar el E2E en Playwright del "día completo" descrito en la sección 9 del documento original.
7. EL SISTEMA DEBE compilar con `npm run build` sin errores ni advertencias de TypeScript en modo estricto.

### NFR-10 — Operación en plan Free `[NUEVO]`
1. EL SISTEMA DEBE documentar en el README que Supabase Free pausa los proyectos tras 7 días sin actividad y no incluye respaldos descargables, y cómo reactivarlo.
2. EL SISTEMA DEBE permitir usar la exportación de REP-04 como respaldo manual (ver pregunta abierta P11).

### NFR-12 — Despliegue continuo `[NUEVO, pedido después de la fase 6]`
**Historia:** Como dueño, quiero que al subir cambios a `main` se desplieguen solos, para no tener que correr comandos de despliegue a mano.

**Criterios de aceptación:**
1. CUANDO se hace push a `main`, EL SISTEMA DEBE correr las pruebas (tipos, lint, Vitest, pgTAP y build) y NO DEBE desplegar nada si alguna falla.
2. CUANDO el push cambia archivos en `supabase/migrations/`, EL SISTEMA DEBE aplicar las migraciones pendientes a Supabase de producción antes de desplegar la API.
3. CUANDO el push cambia `api/` o `shared/`, EL SISTEMA DEBE desplegar el Worker `caja-api` en Cloudflare.
4. CUANDO el push cambia `web/` o `shared/`, EL SISTEMA DEBE compilar la app y desplegarla en Cloudflare Pages, después de la API.
5. CUANDO se abre o actualiza un pull request hacia `main`, EL SISTEMA DEBE correr las pruebas sin desplegar.
6. EL SISTEMA DEBE leer las llaves de Cloudflare y Supabase solo desde los secretos de GitHub; ningún secreto va en el repositorio.
7. EL SISTEMA DEBE permitir lanzar un despliegue completo a mano (`workflow_dispatch`).
8. SI dos despliegues coinciden, ENTONCES EL SISTEMA DEBE ejecutarlos uno después del otro, sin cancelar el que está en curso.

### NFR-14 — Tema claro y oscuro, acento morado `[NUEVO, pedido después de la fase 11]`
**Historia:** Como usuario, quiero que la app se vea en modo claro o en modo oscuro según mi dispositivo, y poder cambiarlo, para usarla cómoda con cualquier luz.

**Criterios de aceptación:**
1. EL SISTEMA DEBE ofrecer un tema claro y un tema oscuro con los mismos componentes, jerarquía y estados en los dos.
2. MIENTRAS el usuario no haya elegido un tema, EL SISTEMA DEBE usar el del dispositivo (`prefers-color-scheme`) y, SI el dispositivo cambia de tema con la app abierta, ENTONCES DEBE cambiar en ese momento, sin recargar.
3. EL SISTEMA DEBE ofrecer en la esquina superior derecha de todas las pantallas, también en la de ingreso, un selector solo con íconos (monitor = "Sistema", por defecto; sol = "Claro"; luna = "Oscuro"), con nombre accesible y descripción emergente en cada opción `[CAMBIO: antes en el menú]`.
   En la barra del celular (menos de 1024 px) dentro de la app, el selector DEBE ser un solo botón con el ícono del tema elegido que abre esas tres opciones, agrupado con la campana de notificaciones (NOTIF-02.1), para que la marca "Kioski" no se corte `[CAMBIO tras desplegar la fase 14]`.
4. CUANDO el usuario elige una opción, EL SISTEMA DEBE aplicarla de inmediato y recordarla en ese dispositivo (no en la cuenta), también para la pantalla de ingreso.
5. EL SISTEMA DEBE aplicar el tema guardado antes de mostrar la primera pantalla, sin un destello del otro tema al abrir la app.
6. EL SISTEMA DEBE usar como color de acento un morado pastel en lugar del verde menta: botones principales, elementos activos, enlaces, foco y cantidades destacadas, en los dos temas.
7. EL SISTEMA DEBE conservar los colores de estado con su significado: verde para éxito o cuadre, rojo para peligro o faltante y ámbar para alerta o sobrante (REP-03.3).
8. EL SISTEMA DEBE cumplir NFR-05.1 en los dos temas: cada par texto/fondo ≥ 4,5:1 y los bordes de los controles ≥ 3:1, con la prueba de contraste para ambos.
9. EL SISTEMA DEBE ajustar a cada tema el color de la barra del sistema (`theme-color`) y los controles nativos del navegador (`color-scheme`); el icono de la app DEBE usar el acento morado (imagen de marca Kioski sobre azul noche, sin esquinas blancas).

### NFR-13 — Reinicio de datos de prueba `[NUEVO, pedido después de la fase 10]`
**Historia:** Como dueño, quiero borrar los datos de prueba de producción conservando los usuarios, para empezar a operar con tableros, reportes y catálogo limpios.

**Criterios de aceptación:**
1. EL SISTEMA DEBE ofrecer un workflow de GitHub Actions aparte del despliegue que solo se lance a mano (`workflow_dispatch`), nunca con un push ni un pull request.
2. SI quien lo lanza no escribe exactamente `REINICIAR` en el campo de confirmación, ENTONCES EL SISTEMA NO DEBE borrar nada.
3. EL SISTEMA DEBE exigir, antes de borrar, la aprobación del dueño del repositorio en GitHub (entorno protegido de GitHub Actions).
4. ANTES de borrar, EL SISTEMA DEBE sacar un respaldo de los datos de producción, cifrarlo con una clave guardada como secreto de GitHub y adjuntarlo a la corrida por 7 días. El respaldo nunca se publica sin cifrar, porque el repositorio es público.
5. SI el respaldo falla, ENTONCES EL SISTEMA NO DEBE borrar nada.
6. CUANDO se confirma, EL SISTEMA DEBE borrar en una sola transacción:
   - ventas, ítems, pagos, turnos y movimientos de caja;
   - productos y movimientos de inventario;
   - notificaciones (NOTIF) `[CAMBIO: NOTIF]`. Las suscripciones push se conservan, porque pertenecen a los dispositivos de los usuarios. Los ajustes globales (VENTA-09) también se conservan `[CAMBIO: VENTA-09]`.

   También DEBE reiniciar los consecutivos, de modo que la siguiente venta sea la #1.
7. EL SISTEMA NO DEBE borrar ni modificar `perfiles`, los usuarios de autenticación ni la `auditoria`: nombres, roles, estado, contraseñas y todo el historial de auditoría se conservan (AUD-02).
8. EL SISTEMA DEBE borrar los archivos de los buckets `productos` (fotos) y `recibos` (soportes de egresos).
9. SI cualquier paso del borrado de tablas falla, ENTONCES EL SISTEMA DEBE revertirlo todo, sin dejar datos a medias.
10. CUANDO el borrado se confirma, EL SISTEMA DEBE insertar en `auditoria`, en la misma transacción, un registro `datos_reiniciados` con el usuario de GitHub que lo lanzó, la fecha, el enlace a la corrida y cuántas filas se borraron de cada tabla. En la consulta de auditoría (AUD-03) DEBE leerse como "Reinicio completo de datos".
11. EL SISTEMA DEBE dejar activa otra vez, al terminar, la protección de inmutabilidad de `inventario_movimientos` (INV-03.3), aunque el reinicio falle.
12. EL SISTEMA NO DEBE permitir que ningún rol de la API (`anon`, `authenticated`, `service_role`) ejecute el reinicio.

---

## 12. Trazabilidad con las pantallas

| Pantalla | Requisitos |
| --- | --- |
| Login | AUTH-01, AUTH-03, AUTH-06 |
| Cambiar contraseña | AUTH-02 |
| Abrir turno | TURNO-01, TURNO-02, TURNO-07 |
| Venta | VENTA-01, PROD-02, VENTA-05, VENTA-08, VENTA-09, INV-04, PROMO-03, PROMO-04 |
| Cobrar | VENTA-02, VENTA-03, VENTA-04, VENTA-06, PROMO-03.5, PROMO-04.6 |
| Mi turno | REP-05, MOV-01, ANUL-02, ANUL-03 |
| Cerrar turno | TURNO-03, TURNO-04, TURNO-05, TURNO-06 |
| Pendientes (admin) | REP-01, MOV-03, ANUL-02, NOTIF-04 |
| Campana de notificaciones (admin) `[NUEVO]` | NOTIF-02, NOTIF-03, NOTIF-05 |
| Tablero (admin) | REP-02 |
| Turnos (admin) | REP-03, TURNO-07 |
| Productos (admin) | PROD-01 a PROD-05, INV-01.2, PROMO-01, PROMO-02 |
| Inventario (todos; edición solo admin) `[NUEVO]` | INV-01 a INV-06 |
| Exportar (admin) | REP-04 |
| Auditoría (admin) `[NUEVO]` | AUD-03 |
| Usuarios (superadmin) | USR-01 a USR-06 |
| Ajustes (superadmin) `[NUEVO]` | VENTA-09.1 a VENTA-09.3 |

---

## 13. Preguntas abiertas

### 13.1 Resueltas

| # | Pregunta | Decisión | Requisitos afectados |
| --- | --- | --- | --- |
| P1 | ¿Puede un admin cerrar el turno que dejó abierto otro usuario? | **No.** Solo el dueño del turno lo cierra; no hay cierres forzados. Tampoco se puede desactivar a un usuario con turno abierto. | TURNO-07, TURNO-08, USR-02.7 |
| P2 | ¿Qué ve el cajero durante el turno? | Solo sus ventas y el total general. Ni efectivo esperado ni totales por método. | TURNO-03.1, REP-05.1 |
| P9 | ¿Se necesitan descuentos o precio editable en caja? | **Sí, precio de rebaja por unidad:** sin aprobación, cualquier usuario con turno abierto, rebaja máxima del 40 %; queda en auditoría. Propinas y descuentos sobre el total siguen fuera de alcance. | VENTA-01.2, VENTA-04, VENTA-08, REP-02.5, REP-04.5, AUD-01 |
| P13 | ¿Qué nombre y colores usa la app? | **Kioski.** Tema claro y oscuro (por defecto el del dispositivo, con selector de íconos arriba a la derecha) y acento morado pastel; los estados conservan verde, rojo y ámbar. | NFR-14, NFR-02.1, REP-04.3 |
| P15 | ¿Se pueden borrar los datos de prueba de producción? | **Sí, con un workflow manual:** confirmación escrita, aprobación del dueño, respaldo cifrado previo; se borra todo (incluidos productos y archivos) menos perfiles, usuarios y auditoría; la auditoría recibe un registro `datos_reiniciados` como constancia. | NFR-13, ANUL-04.2, INV-03.3 |
| P14 | ¿Se lleva inventario? | **Sí:** todos los productos controlan existencias (los existentes empiezan en 0); el admin registra entradas y ajustes con historial y auditoría; la venta no puede superar las existencias; la anulación devuelve unidades y la devolución no; el cajero ve el inventario en solo lectura; las tarjetas de venta no muestran el número, solo aplican el tope. | INV-01 a INV-06, VENTA-01.3, VENTA-04.1, ANUL-04.1, REP-04.6, AUD-01, NFR-07 |
| P16 | ¿Se pueden configurar promociones? | **Sí, una por producto, con interruptor y sin fechas:** "Lleva N, paga M" (2x1, 3x2) o escala de precios por cantidad (por ejemplo, pulseras: 1 = $15.000, 2 = $28.000, 3 = $38.000; la fila de 1 es el precio establecido). Se cobra la combinación más barata; un toque en un 2x1 agrega 2; las unidades con rebaja van aparte y no cuentan para la promoción. | PROMO-01 a PROMO-05, VENTA-01.2, VENTA-04.3, REP-02.6, REP-04.5, AUD-01 |
| P17 | ¿Se notifica a los admins de egresos y anulaciones? | **Sí, push del sistema más campana en la app**, solo de lo que espera revisión (egresos pendientes y solicitudes de anulación). Cada admin activa el push en cada dispositivo. Al tocar, se abre Pendientes con la solicitud resaltada. Las notificaciones al cajero quedan para después. | NOTIF-01 a NOTIF-05, NFR-11.4, NFR-13.6, REP-01 |
| P18 | ¿Se puede cobrar un producto por encima de su precio establecido? | **Sí, con un ajuste global que solo el superadmin prende o apaga** (apagado por defecto). Mientras está prendido, cualquier usuario con turno abierto puede cobrar hasta el doble del precio establecido desde el botón de la tarjeta, sin aprobación; queda en auditoría y en el tablero aparte de las rebajas. | VENTA-09, REP-02.7, REP-04.5, AUD-01, NFR-13.6 |
| P4 | ¿Un admin puede registrar ingresos o egresos en el turno de otro usuario? | **No.** Cada movimiento va al turno abierto de quien lo registra. El sencillo se cambia del efectivo de la base. | MOV-04.3, MOV-04.4 |

### 13.2 Pendientes

Para cada una indico la **suposición por defecto** que usaré en el diseño si no me dices otra cosa.

| # | Pregunta | Suposición por defecto |
| --- | --- | --- |
| P3 | ¿El cajero puede solicitar la anulación de ventas de otro cajero? | No, solo de ventas de sus propios turnos. Admin puede solicitar o anular cualquiera. |
| P5 | ¿Una devolución (venta de turno cerrado) siempre se devuelve en efectivo y por el total? | El usuario elige el monto (hasta el total de la venta) y el método. |
| P6 | ¿Hay más de una caja física en el mismo turno de tiempo (varios cajeros a la vez)? | Sí, puede haber varios turnos abiertos a la vez, uno por usuario. Cada uno cuadra su propio efectivo. |
| P7 | ¿El subtipo "otro" de transferencia requiere escribir cuál es? | No es obligatorio; la referencia puede usarse para eso. |
| P8 | ¿Las categorías son una lista fija o texto libre? | Texto libre con autocompletado de las existentes (PROD-04). |
| P10 | Un turno que pasa la medianoche: ¿los reportes por día cuentan la venta por la hora de la venta o por el día del turno? | Por la hora de la venta (`creada_en`) en el tablero; por `abierto_en` en el historial de turnos. |
| P11 | ¿Basta con la exportación manual a Excel como respaldo durante el mes, o quieres el respaldo automático de la fase 7? | Basta la exportación manual; la fase 7 queda opcional. |
| P12 | ¿Un admin puede aprobar sus propias solicitudes de anulación? | No aplica: el admin anula directamente. Las anulaciones directas quedan en auditoría. |
