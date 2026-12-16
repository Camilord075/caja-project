# Tareas — App de Ventas y Cuadre de Caja (PWA)

> Fase 3 de Spec-Driven Development. Estado: **borrador para revisión**.
> Fuentes: `requirements.md` y `design.md` (aprobados).

## Reglas de ejecución

- Cada tarea dura de 30 a 90 minutos y se hace en orden; una tarea depende de las anteriores salvo que se diga otra cosa.
- Por cada tarea: **primero las pruebas**, luego el código, correr las pruebas, marcar `- [x]` y hacer un commit `T<fase>.<nn>: <resumen>`.
- No se marca una tarea si alguna prueba falla.
- Si una especificación está mal o incompleta, se actualiza primero el spec y se avisa.
- Al final de cada fase: **alto**, resumen, cómo probarlo y espera de visto bueno.
- Comandos de verificación usados abajo:
  - `npm test`: Vitest de `shared`, `web` y `api`
  - `npm run test:db`: pgTAP
  - `npm run test:e2e`: Playwright
  - `npm run build`
- Contexto de uso: por ahora habrá **un solo cajero**. El diseño soporta varios sin cambios.

---

## Fase 1 — Base

Repositorio, Supabase local, esquema, RLS, microservicio, login, cambio de contraseña obligatorio y guardas por rol.

- [x] **T1.01 — Inicializar el repositorio y los workspaces**
  - Requisitos: NFR-06.3, NFR-09.7
  - Archivos: `package.json` (workspaces `shared`, `api`, `web`), `tsconfig.base.json`, `.gitignore` (`node_modules`, `.env*`, `.dev.vars`, `dist`, `.wrangler`, `supabase/.temp`), `eslint.config.js`, `.editorconfig`, `README.md` (esqueleto)
  - Terminado cuando: existe `git init` con el primer commit; `npm install` y `npm run lint` terminan sin errores; `.gitignore` excluye los archivos de secretos (se verifica con `git check-ignore api/.dev.vars web/.env.local`).

- [x] **T1.02 — `shared`: formato COP y usuario → correo**
  - Requisitos: AUTH-01.1, USR-01.2, NFR-09.5
  - Archivos: `shared/package.json`, `shared/tsconfig.json`, `shared/vitest.config.ts`, `shared/src/cop.ts`, `shared/src/usuario.ts`, `shared/src/normalizar.ts` y sus `*.test.ts`
  - Terminado cuando: hay pruebas que pasan para `formatoCOP` (0, 1.500, 1.234.567 y negativos), `parseMonto`, `normalizarUsuario`, `usuarioACorreo(' Maria ')` → `maria@negocio.local`, `USUARIO_REGEX` (casos válidos e inválidos) y `sinTildes`.

- [x] **T1.03 — `shared`: validación de pagos y cambio**
  - Requisitos: VENTA-02.2, VENTA-02.3, VENTA-03, NFR-09.5
  - Archivos: `shared/src/pagos.ts`, `shared/src/pagos.test.ts`
  - Terminado cuando: hay pruebas que pasan para `calcularCambio` (exacto, con cambio, insuficiente → `null`), `validarPagos` (cuadra, falta, sobra, método duplicado, monto 0, mixto efectivo + Nequi, transferencia sin subtipo) y `saldoPendiente`.

- [x] **T1.04 — `shared`: catálogo de errores, esquemas zod y tipos del contrato**
  - Requisitos: NFR-04, NFR-11.6, NFR-11.7
  - Archivos: `shared/src/errores.ts`, `shared/src/esquemas.ts` (login, cambiar clave, abrir y cerrar turno, venta, movimiento, motivo, producto, usuario), `shared/src/tipos.ts` y sus `*.test.ts`
  - Terminado cuando: el catálogo contiene todos los códigos de la sección 9 del diseño con su HTTP y su mensaje, y las pruebas de los esquemas (casos válidos e inválidos de cada uno) pasan.

- [x] **T1.05 — Supabase local y configuración de Auth**
  - Requisitos: AUTH-01.4, NFR-10
  - Archivos: `supabase/config.toml`, `scripts/probar-dominio.mjs` (temporal; se borra al cerrar la tarea)
  - Terminado cuando: `supabase start` levanta los servicios; `config.toml` tiene `enable_signup = false`, `enable_confirmations = false`, `minimum_password_length = 8` y `max_rows = 1000`; el script confirma que `auth.admin.createUser` acepta `x@negocio.local`. Si no lo acepta, se actualizan `design.md` y `shared/usuario.ts` a `negocio.invalid` y se avisa.

- [x] **T1.06 — Migración: tipos, tablas e índices**
  - Requisitos: modelo de datos, TURNO-01.3, VENTA-03.1, VENTA-06, VENTA-07
  - Archivos: `supabase/migrations/20261201000100_esquema.sql`, `supabase/tests/_ayudas.psql`, `supabase/tests/01_esquema.test.sql`
  - Terminado cuando: `npm run test:db` pasa con pruebas de: existencia de tablas y enums; el índice único impide dos turnos abiertos del mismo usuario; los checks rechazan precio 0, subtotal incoherente, transferencia sin subtipo e ingreso pendiente.

- [x] **T1.07 — Migración: esquema `interno` y funciones auxiliares**
  - Requisitos: AUTH-02.4, AUTH-03.2, TURNO-04, AUD-01.2, REP-02.3
  - Archivos: `supabase/migrations/20261201000200_interno.sql`, `supabase/tests/01_esquema.test.sql` (se amplía)
  - Terminado cuando: hay pgTAP que pasa para `usuario_operativo` (lanza `NO_AUTENTICADO`, `USUARIO_INACTIVO` y `CLAVE_PENDIENTE`), `es_admin`, `perfil_activo`, `calcular_esperado` (un caso simple con inserción directa), `rango_bogota` (límites a la medianoche de Bogotá y `RANGO_INVALIDO`) y `auditar`.

- [x] **T1.08 — Migración: triggers de perfiles, productos, `auth.users` y auditoría**
  - Requisitos: USR-01.1, USR-01.5, USR-02.5, USR-02.7, USR-03, PROD-01.3, PROD-01.4, AUD-01, AUD-02.1
  - Archivos: `supabase/migrations/20261201000300_triggers.sql`, `supabase/tests/08_superadmin.test.sql`, `supabase/tests/09_auditoria.test.sql`
  - Terminado cuando: hay pgTAP que pasa para: crear un usuario en `auth.users` con `app_metadata` crea el perfil, y sin metadata falla; `ULTIMO_SUPERADMIN` (degradar y desactivar); con dos superadmins sí se puede quitar uno; `TURNO_ABIERTO` (con un turno insertado directamente); `USUARIO_INMUTABLE`; cambio de precio auditado con antes y después; `AUDITORIA_INMUTABLE`.

- [x] **T1.09 — Migración: grants y políticas RLS**
  - Requisitos: NFR-01.1, NFR-01.2 (lecturas y escrituras directas), NFR-01.3, NFR-01.4, PROD-02.1, AUD-02.2, TURNO-03.1
  - Archivos: `supabase/migrations/20261201000400_rls.sql`, `supabase/tests/02_permisos_cajero.test.sql`
  - Terminado cuando: hay pgTAP que pasa para: el cajero no lee turnos, ventas ni movimientos ajenos; no lee `pagos` ni `auditoria`; `update productos` afecta 0 filas e `insert` → 42501; `update perfiles set rol` → 42501; no hay `delete` en ninguna tabla; `anon` no lee nada; un usuario inactivo ve 0 filas; RLS está activado en todas las tablas. Los casos negativos de RPC (`revisar_movimiento`, `anular_venta`) se agregan en T4.01 y T4.02.

- [x] **T1.10 — Migración: funciones solo para `service_role`**
  - Requisitos: USR-02, AUD-01
  - Archivos: `supabase/migrations/20261201000800_admin_usuarios.sql`, `supabase/tests/08_superadmin.test.sql` (se amplía)
  - Terminado cuando: hay pgTAP que pasa para: `admin_actualizar_perfil` y `admin_marcar_clave` funcionan como `service_role`, auditan con `p_actor`, y `authenticated` recibe "permission denied" al llamarlas.

- [x] **T1.11 — Semilla local, `turno_actual` y tipos generados**
  - Requisitos: USR-05.1, TURNO-01.4
  - Archivos: `supabase/seed.sql`, `supabase/migrations/20261201000510_turno_actual.sql`, `shared/src/database.ts` (generado), script `gen:types`
  - Terminado cuando: `supabase db reset` carga sin errores los 4 usuarios y los 8 productos; un pgTAP de `turno_actual` devuelve `null` sin turno y el turno cuando existe; `npm run gen:types` genera el archivo y `npm run build -w shared` pasa.

- [x] **T1.12 — Microservicio: esqueleto Hono, CORS, logs y errores**
  - Requisitos: NFR-11.1, NFR-11.5, NFR-11.6, NFR-11.8
  - Archivos: `api/package.json`, `api/tsconfig.json`, `api/wrangler.toml`, `api/.dev.vars.example`, `api/vitest.config.ts`, `api/src/index.ts`, `api/src/env.ts`, `api/src/middleware/{cors,registro}.ts`, `api/src/lib/{supabase,errores,validar}.ts`, `api/src/rutas/salud.ts`, `api/test/{cors,errores}.test.ts`
  - Terminado cuando: las pruebas pasan (origen permitido y bloqueado, preflight, `desdePostgrest` y `desdeAuth` para cada familia de errores, desconocido → `500 INTERNO`, ruta inexistente → `404 NO_ENCONTRADO`); `npm run dev:api` responde `GET /v1/salud`; `wrangler deploy --dry-run` pasa.

- [x] **T1.13 — Microservicio: login, refrescar, salir y `/yo`**
  - Requisitos: AUTH-01, AUTH-03.1, AUTH-05.1, AUTH-06.1, NFR-11.3
  - Archivos: `api/src/middleware/autenticacion.ts`, `api/src/rutas/auth.ts`, `api/test/auth.test.ts`, `api/test/ayudas.ts` (crea usuarios de prueba con la llave de servicio local)
  - Terminado cuando: hay pruebas que pasan para: login correcto → tokens + perfil; clave mala → `401 CREDENCIALES_INVALIDAS`; usuario inactivo → `403`; `refrescar` correcto, y con token inválido → `401 SESION_EXPIRADA`; `/yo` con token alterado → `401`; `salir` revoca el refresh token (un refresh posterior falla).

- [x] **T1.14 — Microservicio: `requiereRol` y cambiar contraseña**
  - Requisitos: AUTH-02, AUTH-04.4, NFR-11.4
  - Archivos: `api/src/middleware/rol.ts`, `api/src/rutas/auth.ts`, `api/test/auth.test.ts`, `api/test/permisos.test.ts`, `api/test/registro.test.ts`
  - Terminado cuando: hay pruebas que pasan para: `cambiar-clave` (actual incorrecta, igual, corta, éxito → `debe_cambiar_clave=false` y login con la nueva); `requiereRol` responde 403 a cajero, inactivo y clave pendiente (con una ruta de prueba); los logs no contienen la clave ni el token.

- [x] **T1.15 — Web: esqueleto Vite, Tailwind, PWA e iconos**
  - Requisitos: NFR-02.1, NFR-02.2, NFR-08
  - Archivos: `web/package.json`, `web/vite.config.ts`, `web/tsconfig.json`, `web/index.html`, `web/src/{main,App}.tsx`, `web/src/index.css`, `web/public/{icono.svg,_redirects,_headers}`, `web/pwa-assets.config.ts`, `web/.env.example`, `web/vitest.config.ts`
  - Terminado cuando: `npm run build -w web` termina sin advertencias; `dist/` contiene `manifest.webmanifest` (con `standalone`, `es-CO` y los iconos 192, 512 y maskable) y `sw.js`; `_headers` incluye CSP y `no-cache` para `sw.js` e `index.html`.

- [x] **T1.16 — Web: cliente HTTP con refresco de token**
  - Requisitos: AUTH-06, NFR-04.2, NFR-11.1
  - Archivos: `web/src/lib/api.ts`, `web/src/lib/api.test.ts`, `web/src/lib/almacenamiento.ts`
  - Terminado cuando: hay pruebas que pasan (con `fetch` simulado) para: agrega el Bearer; un 401 `TOKEN_EXPIRADO` en 3 peticiones concurrentes genera un solo refresh y luego los reintentos; refresh fallido → `SESION_EXPIRADA`; red caída → `SIN_CONEXION`; error JSON → `ErrorApi` con el mensaje.

- [x] **T1.17 — Web: componentes base accesibles**
  - Requisitos: NFR-05, VENTA-01.4, NFR-04
  - Archivos: `web/src/components/{Boton,Campo,CampoMonto,Selector,Modal,Confirmar,Avisos,Cargando,Vacio,ErrorCarga,Insignia,Paginacion}.tsx` y sus pruebas; `web/src/index.css` (tokens)
  - Terminado cuando: hay pruebas que pasan para: `Campo` asocia la etiqueta y el error (`aria-describedby`); `CampoMonto` usa `inputmode="numeric"` y entrega un entero; `Modal` atrapa el foco y cierra con `Esc`; `Avisos` usa `aria-live`; los pares de color de los tokens tienen contraste ≥ 4,5:1.

- [x] **T1.18 — Web: sesión, login y cerrar sesión**
  - Requisitos: AUTH-01, AUTH-03.3, AUTH-05, AUTH-06.2
  - Archivos: `web/src/features/auth/{SesionProvider,useSesion,LoginPage,api}.ts(x)` y sus pruebas
  - Terminado cuando: hay pruebas que pasan para: el login muestra "Usuario o contraseña incorrectos" ante un 401; un `USUARIO_INACTIVO` global cierra la sesión; al arrancar con un refresh token guardado se restaura la sesión; cerrar sesión limpia los tokens y la caché.

- [x] **T1.19 — Web: cambio de contraseña, guardas, rutas y menú por rol**
  - Requisitos: AUTH-02, AUTH-04, TURNO-01.4
  - Archivos: `web/src/features/auth/{CambiarClavePage,guardas}.tsx`, `web/src/router.tsx`, `web/src/components/AppShell.tsx`, páginas provisionales para las rutas de fases futuras, `web/src/features/auth/guardas.test.tsx`
  - Terminado cuando: hay pruebas que pasan para: con clave pendiente, solo se permite `/cambiar-clave`; un cajero en `/admin/*` va a su inicio; un admin en `/superadmin/*` va a su inicio; sin sesión → `/login` y vuelta a `state.desde`; el menú muestra las opciones según el rol.

- [x] **T1.20 — E2E: configuración de Playwright y prueba de humo**
  - Requisitos: NFR-09.6, AUTH-02, AUTH-04
  - Archivos: `playwright.config.ts`, `e2e/global-setup.ts`, `e2e/ayudas.ts`, `e2e/permisos.spec.ts` (primera parte)
  - Terminado cuando: `npm run test:e2e` levanta la API y la web y pasa: login de `cajero1` → pantalla de inicio; `cajero1` en `/admin/tablero` → redirigido; un usuario con clave pendiente es llevado a cambiarla; en Pixel 7 y en escritorio.

**⏸ Alto de fase 1:** resumen y cómo probar el login con los usuarios de la semilla.

---

## Fase 2 — Usuarios y productos

- [x] **T2.01 — Microservicio: listar y crear usuarios**
  - Requisitos: USR-01, USR-04, USR-06, NFR-11.4
  - Archivos: `api/src/rutas/usuarios.ts`, `api/test/usuarios.test.ts`
  - Terminado cuando: hay pruebas que pasan para: un admin → `403`; un superadmin crea un usuario → el login con la clave temporal funciona y `debe_cambiar_clave = true`; usuario duplicado → `409 USUARIO_EXISTE`; usuario inválido o clave corta → `400`; filtros de la lista por rol y estado; auditoría `usuario_creado` sin la clave.

- [x] **T2.02 — Microservicio: editar, activar/desactivar y restablecer clave**
  - Requisitos: USR-02, USR-03, AUTH-03.1, AUTH-03.4
  - Archivos: `api/src/rutas/usuarios.ts`, `api/test/usuarios.test.ts`
  - Terminado cuando: hay pruebas que pasan para: cambio de rol aplicado en la siguiente petición; desactivar → el login falla y el refresh falla; reactivar → el login funciona; último superadmin → `409` **sin ban aplicado**; restablecer → `debe_cambiar_clave = true` y funciona la clave nueva. El caso `TURNO_ABIERTO` por la API se cubre en T3.04.

- [x] **T2.03 — Web: pantalla de usuarios**
  - Requisitos: USR-01, USR-02, USR-06, NFR-04
  - Archivos: `web/src/features/usuarios/{UsuariosPage,UsuarioDialog,api}.ts(x)` y sus pruebas
  - Terminado cuando: hay pruebas que pasan para: la lista con filtros; el formulario de creación valida con el esquema compartido; los errores `ULTIMO_SUPERADMIN` y `TURNO_ABIERTO` muestran su mensaje; restablecer pide confirmación. Además se verifica a mano con `super` en el navegador.

- [x] **T2.04 — Migración: buckets y políticas de Storage**
  - Requisitos: PROD-03.2, MOV-01.3, MOV-05.2, NFR-03
  - Archivos: `supabase/migrations/20261201000700_storage.sql`, `supabase/tests/10_storage.test.sql`
  - Terminado cuando: hay pgTAP que pasa para: los buckets existen con su límite y sus tipos; un cajero no escribe en `productos`; un cajero no lee la carpeta de recibos de otro usuario; un admin sí la lee; nadie borra recibos.

- [x] **T2.05 — Microservicio: productos (listar, categorías, crear, editar)**
  - Requisitos: PROD-01, PROD-02, PROD-04, PROD-05, VENTA-01.1
  - Archivos: `api/src/rutas/productos.ts`, `api/test/productos.test.ts`
  - Terminado cuando: hay pruebas que pasan para: un cajero ve solo los activos y `todos=1` no le devuelve inactivos; un admin ve todos; un cajero no puede crear ni editar (`403`); precio 0 → `400`; `foto_url` se construye con la URL pública; cambio de precio auditado.

- [x] **T2.06 — Microservicio: subir y quitar foto de producto**
  - Requisitos: PROD-03.2, PROD-03.3, PROD-03.4
  - Archivos: `api/src/rutas/productos.ts`, `api/src/lib/imagenes.ts`, `api/test/archivos.test.ts`
  - Terminado cuando: hay pruebas que pasan para: un tipo no permitido o más de 1 MiB → `400 IMAGEN_INVALIDA`; subir guarda `foto_path`; reemplazar borra el archivo anterior; `DELETE` deja `foto_path = null` y borra el archivo.

- [x] **T2.07 — Web: compresión de imágenes**
  - Requisitos: PROD-03.1, PROD-03.4, NFR-03.2
  - Archivos: `web/src/lib/imagenes.ts`, `web/src/lib/imagenes.test.ts`
  - Terminado cuando: hay pruebas que pasan (con `canvas` y `createImageBitmap` simulados) para: escala a un lado máximo de 800 px; baja la calidad hasta quedar por debajo de 150 KB; usa JPEG si `toBlob` no produce WebP; rechaza los archivos que no son imagen y los de más de 10 MB.

- [x] **T2.08 — Web: lista y formulario de productos**
  - Requisitos: PROD-01, PROD-02, PROD-03, PROD-04, PROD-05
  - Archivos: `web/src/features/productos/{ProductosPage,ProductoFormPage,api}.ts(x)` y sus pruebas
  - Terminado cuando: hay pruebas que pasan para: buscador y filtros por categoría y estado; categoría con sugerencias; aviso de nombre duplicado; activar y desactivar; marcador con la inicial si no hay foto; si la foto falla, el producto queda guardado y se avisa. Además se verifica a mano subiendo una foto desde el celular (tamaño resultante cercano a 100 KB).

**⏸ Alto de fase 2.**

---

## Fase 3 — Caja

- [x] **T3.01 — Migración: abrir, cerrar y resumir turnos**
  - Requisitos: TURNO-01..06, TURNO-08
  - Archivos: `supabase/migrations/20261201000520_turnos.sql`, `supabase/tests/05_cierre_turno.test.sql`
  - Terminado cuando: hay pgTAP que pasa para: `abrir_turno` (base negativa, `TURNO_YA_ABIERTO`); `cerrar_turno` (`cerrado` frente a `cerrado_pendiente` con un egreso pendiente insertado directamente; un admin no cierra el turno ajeno → `TURNO_NO_PERMITIDO`; contado negativo); `resumen_turno` en vista limitada (cajero, turno abierto: sin esperado ni métodos) y completa; `recalcular_turno` pasa a `cerrado` cuando no quedan pendientes.

- [x] **T3.02 — Migración: `registrar_venta`**
  - Requisitos: VENTA-03, VENTA-04, VENTA-06, VENTA-07, PROD-02.3
  - Archivos: `supabase/migrations/20261201000530_ventas.sql`, `supabase/tests/03_registrar_venta.test.sql`
  - Terminado cuando: hay pgTAP que pasa para: `PAGOS_NO_CUADRAN` sin filas nuevas en ventas, ítems ni pagos; idempotencia (2 llamadas → 1 venta, `repetida`); `PRECIO_CAMBIO`; `PRODUCTO_INACTIVO`; `SIN_TURNO`; `ITEMS_INVALIDOS` (vacío, repetido, cantidad 0 o 1000); `PAGO_DUPLICADO`; nombre y precio copiados; total del servidor; `numero` consecutivo.

- [x] **T3.03 — pgTAP: escenarios del cálculo del esperado**
  - Requisitos: TURNO-04, NFR-09.1
  - Archivos: `supabase/tests/04_calculo_esperado.test.sql`
  - Terminado cuando: pasan los 8 escenarios del diseño 11.1 (los movimientos y anulaciones se insertan directamente hasta la fase 4).

- [x] **T3.04 — Microservicio: rutas de turnos**
  - Requisitos: TURNO-01..08, REP-05.1, USR-02.7
  - Archivos: `api/src/rutas/turnos.ts`, `api/test/turnos.test.ts`, `api/test/usuarios.test.ts` (se amplía)
  - Terminado cuando: hay pruebas que pasan para: abrir → `201`; abrir otro → `409`; cerrar → resumen completo; resumen de un cajero con turno abierto → vista limitada; listas paginadas con `X-Total-Count`; `GET /turnos` de un cajero → `403`; desactivar por la API a un usuario con turno abierto → `409 TURNO_ABIERTO` y el usuario no queda baneado.

- [x] **T3.05 — Microservicio: registrar y consultar ventas**
  - Requisitos: VENTA-03..06, REP-01.4
  - Archivos: `api/src/rutas/ventas.ts`, `api/test/ventas.test.ts`
  - Terminado cuando: hay pruebas que pasan para: `201` nueva; `200` repetida; `400 PAGOS_NO_CUADRAN`; cuerpo inválido → `400 VALIDACION` sin llamar a la base de datos (con un cliente espía); `409 PRECIO_CAMBIO` con detalle; `GET /ventas/:id` del cajero sin pagos y del admin con pagos.

- [x] **T3.06 — Web: abrir turno y redirección de inicio**
  - Requisitos: TURNO-01, TURNO-02, TURNO-07.1
  - Archivos: `web/src/features/turnos/{AbrirTurnoPage,RequiereTurno,api}.ts(x)`, `web/src/router.tsx` y sus pruebas
  - Terminado cuando: hay pruebas que pasan para: sin turno → `/turno/abrir`; con turno → `/venta`; aviso de turno de un día anterior; validación de la base.

- [x] **T3.07 — Web: carrito**
  - Requisitos: VENTA-01.2, VENTA-01.3, AUTH-06.2
  - Archivos: `web/src/features/ventas/{carrito.ts,CarritoProvider.tsx}` y sus pruebas
  - Terminado cuando: hay pruebas que pasan para el reducer (agregar suma 1, cantidad de 1 a 999, quitar, vaciar, total) y la persistencia por usuario en `localStorage`, tolerante a fallos.

- [x] **T3.08 — Web: pantalla de venta**
  - Requisitos: VENTA-01, PROD-02.2, NFR-02.2
  - Archivos: `web/src/features/ventas/{VentaPage,CuadriculaProductos,PanelCarrito}.tsx` y sus pruebas
  - Terminado cuando: hay pruebas que pasan para: buscador sin tildes; filtro por categoría; "Cobrar" deshabilitado con el carrito vacío. Además se revisa a mano a 360 px (2 columnas, sin scroll horizontal, zonas táctiles de al menos 44 px).

- [x] **T3.09 — Web: modal de cobro con pago mixto**
  - Requisitos: VENTA-02, VENTA-03, VENTA-05, VENTA-06, VENTA-04.5
  - Archivos: `web/src/features/ventas/CobrarModal.tsx`, `web/src/features/ventas/CobrarModal.test.tsx`
  - Terminado cuando: hay pruebas que pasan para: atajos de billetes y cambio; "Exacto"; agregar un método propone el saldo; transferencia exige subtipo; no se puede confirmar si no cuadra; botón deshabilitado mientras envía; la misma clave en el reintento; `PRECIO_CAMBIO` actualiza el carrito; éxito → aviso "Venta #N" y carrito vacío.

- [x] **T3.10 — Web: Mi turno**
  - Requisitos: REP-05.1, TURNO-03.1
  - Archivos: `web/src/features/turnos/MiTurnoPage.tsx`, `web/src/features/ventas/DetalleVenta.tsx` y sus pruebas
  - Terminado cuando: hay pruebas que pasan para: lista de ventas con el total general; **no** aparecen el esperado ni los totales por método; detalle de una venta con sus ítems.

- [x] **T3.11 — Web: cierre ciego y resumen**
  - Requisitos: TURNO-03, TURNO-06, TURNO-08
  - Archivos: `web/src/features/turnos/{CerrarTurnoPage,ResumenTurno}.tsx` y sus pruebas
  - Terminado cuando: hay pruebas que pasan para: la pantalla de cierre solo pide el contado; la confirmación muestra el monto digitado; el resumen muestra los métodos, el desglose de transferencias, el esperado, el contado y la etiqueta Sobrante, Faltante o Cuadrado con texto.

- [x] **T3.12 — E2E: turno del cajero**
  - Requisitos: VENTA-05, TURNO-03, NFR-09.6 (parcial)
  - Archivos: `e2e/caja.spec.ts`
  - Terminado cuando: pasa en Pixel 7: `cajero1` abre turno, vende en efectivo, por transferencia y mixto, y cierra a ciegas; el resumen muestra la diferencia esperada.

**⏸ Alto de fase 3.**

---

## Fase 4 — Aprobaciones

- [x] **T4.01 — Migración: registrar y revisar movimientos**
  - Requisitos: MOV-01..04, ANUL-03.2, TURNO-05.3, NFR-01.2
  - Archivos: `supabase/migrations/20261201000540_movimientos.sql`, `supabase/tests/07_movimientos.test.sql`, `supabase/tests/02_permisos_cajero.test.sql` (se amplía), `supabase/tests/05_cierre_turno.test.sql` (se amplía)
  - Terminado cuando: hay pgTAP que pasa para: estado según el rol; ingreso de un cajero → `SIN_PERMISO`; sin turno propio → `SIN_TURNO`; `SOPORTE_INVALIDO`; devoluciones (`DEVOLUCION_NO_APLICA`, `DEVOLUCION_EXCEDE`); `YA_REVISADO`; rechazo sin motivo; **un cajero no puede aprobar egresos**; aprobar el último pendiente recalcula el turno y lo pasa a `cerrado`.

- [x] **T4.02 — Migración: anulaciones**
  - Requisitos: ANUL-01..04, TURNO-05.3, NFR-01.2
  - Archivos: `supabase/migrations/20261201000550_anulaciones.sql`, `supabase/tests/06_anulaciones.test.sql`, `supabase/tests/02_permisos_cajero.test.sql` (se amplía)
  - Terminado cuando: hay pgTAP que pasa para: transiciones válidas e inválidas; `TURNO_CERRADO`; un cajero sobre una venta ajena → `SIN_PERMISO`; **un cajero no puede anular**; `YA_REVISADO`; el rechazo conserva los motivos; anular en un turno `cerrado_pendiente` recalcula; auditoría escrita. `04_calculo_esperado` sigue pasando usando ahora las funciones reales.

- [x] **T4.03 — Migración: bandeja y contador de pendientes**
  - Requisitos: REP-01.1, REP-01.2
  - Archivos: `supabase/migrations/20261201000600_pendientes.sql`, `supabase/tests/11_pendientes.test.sql`
  - Terminado cuando: hay pgTAP que pasa para: la unión de los dos tipos ordenada del más antiguo al más reciente; un cajero → `SIN_PERMISO`; el contador cuadra con la lista.

- [x] **T4.04 — Microservicio: movimientos, recibos y mis solicitudes**
  - Requisitos: MOV-01..05, REP-05.2
  - Archivos: `api/src/rutas/movimientos.ts`, `api/test/movimientos.test.ts`, `api/test/archivos.test.ts` (se amplía)
  - Terminado cuando: hay pruebas que pasan para: subir un recibo → `soporte_path` en la carpeta del usuario; registrar un egreso de cajero → `pendiente`; URL firmada para el dueño y para el admin, y otro cajero → `403`; revisar → `200` o `409 YA_REVISADO`; mis solicitudes incluye las rechazadas con su motivo.

- [x] **T4.05 — Microservicio: anulaciones y pendientes**
  - Requisitos: ANUL-02, REP-01
  - Archivos: `api/src/rutas/ventas.ts`, `api/src/rutas/reportes.ts`, `api/test/anulaciones.test.ts`
  - Terminado cuando: hay pruebas que pasan para: solicitar, resolver y anular con sus códigos HTTP; un cajero en `resolver` o `anular` → `403`; `GET /pendientes` y `/contador`.

- [x] **T4.06 — Web: registrar egreso, ingreso y devolución**
  - Requisitos: MOV-01, MOV-02, MOV-04, ANUL-03.2, MOV-05
  - Archivos: `web/src/features/movimientos/{RegistrarMovimientoDialog,VerRecibo,api}.tsx` y sus pruebas; botón visible en `MiTurnoPage`
  - Terminado cuando: hay pruebas que pasan para: la opción de ingreso solo aparece para admin; la foto del recibo es opcional y, si falla la subida, se ofrece guardar sin foto; la devolución exige la venta y limita el monto; el recibo se abre con la URL firmada.

- [x] **T4.07 — Web: solicitar anulación y mis solicitudes**
  - Requisitos: ANUL-02.1, ANUL-03.1, REP-05.2
  - Archivos: `web/src/features/ventas/SolicitarAnulacionDialog.tsx`, `web/src/features/turnos/MisSolicitudesPage.tsx` y sus pruebas
  - Terminado cuando: hay pruebas que pasan para: el motivo es obligatorio; se muestra el estado de cada solicitud (pendiente, aprobada, rechazada con su motivo); una venta de turno cerrado sugiere la devolución.

- [x] **T4.08 — Web: bandeja de pendientes y contador**
  - Requisitos: REP-01, MOV-03, ANUL-02.3, ANUL-02.4
  - Archivos: `web/src/features/reportes/{PendientesPage,api}.tsx`, `web/src/components/AppShell.tsx` y sus pruebas
  - Terminado cuando: hay pruebas que pasan para: orden y tipos; aprobar o rechazar quita el elemento sin recargar; el rechazo exige motivo; `YA_REVISADO` refresca la lista; el contador del menú se actualiza; se ve el detalle de la venta y el recibo.

**⏸ Alto de fase 4.**

---

## Fase 5 — Reportes

- [x] **T5.01 — Migración: tablero**
  - Requisitos: REP-02
  - Archivos: `supabase/migrations/20261201000610_tablero.sql`, `supabase/tests/12_tablero.test.sql`
  - Terminado cuando: hay pgTAP que pasa para: totales por método, por usuario y por producto con datos conocidos; anuladas excluidas y contadas aparte; ticket promedio; límites del rango en Bogotá; `RANGO_INVALIDO`; un cajero → `SIN_PERMISO`.

- [x] **T5.02 — Microservicio: tablero, historial de turnos, exportación y auditoría**
  - Requisitos: REP-02, REP-03, REP-04, AUD-03
  - Archivos: `api/src/rutas/reportes.ts`, `api/test/reportes.test.ts`
  - Terminado cuando: hay pruebas que pasan para: `GET /tablero`; `GET /turnos` con filtros; `GET /exportar/:tabla` para las 5 tablas, paginado de 1000 en 1000, con fechas en Bogotá y nombres resueltos (tabla inválida → `400`); `GET /auditoria` con filtros; un cajero → `403` en todas.

- [x] **T5.03 — Web: selector de rango y tablero**
  - Requisitos: REP-02, REP-02.4
  - Archivos: `web/src/components/RangoFechas.tsx`, `web/src/lib/fechas.ts`, `web/src/features/reportes/TableroPage.tsx` y sus pruebas
  - Terminado cuando: hay pruebas que pasan para: atajos hoy, ayer, 7 días y este mes calculados en Bogotá; el tablero muestra todas las secciones de REP-02.1.

- [x] **T5.04 — Web: historial y detalle de turnos**
  - Requisitos: REP-03, TURNO-07.2, ANUL-02.3
  - Archivos: `web/src/features/reportes/{TurnosPage,TurnoDetallePage}.tsx` y sus pruebas
  - Terminado cuando: hay pruebas que pasan para: filtros y paginación; diferencia con texto y color; los turnos abiertos muestran su antigüedad; el detalle incluye el resumen completo, las ventas con sus pagos, los movimientos y la acción "Anular venta" con motivo.

- [x] **T5.05 — Web: exportar a Excel**
  - Requisitos: REP-04, NFR-08.2
  - Archivos: `web/src/features/reportes/{ExportarPage,exportar}.ts(x)` y sus pruebas
  - Terminado cuando: hay pruebas que pasan para: el libro tiene 5 hojas con sus encabezados; los montos son numéricos con formato de pesos; el nombre del archivo es correcto; aviso si no hay datos; `exceljs` queda en un chunk aparte (se verifica en el reporte de build).

- [x] **T5.06 — Web: auditoría**
  - Requisitos: AUD-03
  - Archivos: `web/src/features/reportes/{AuditoriaPage,textosAuditoria}.ts(x)` y sus pruebas
  - Terminado cuando: hay pruebas que pasan para: cada `accion` del diseño 2.3 tiene su texto legible; filtros por fecha, usuario y acción.

- [x] **T5.07 — E2E: día completo y permisos**
  - Requisitos: NFR-09.6, NFR-11.2, NFR-01
  - Archivos: `e2e/dia-completo.spec.ts`, `e2e/permisos.spec.ts` (se completa)
  - Terminado cuando: pasa el flujo de 9 pasos del diseño 11.4 en Pixel 7 y en escritorio (esperado $52.000, diferencia +$10.000 Sobrante); `permisos.spec` confirma que no hay peticiones a `*.supabase.co` salvo las fotos públicas.

- [x] **T5.08 — Cierre de calidad**
  - Requisitos: NFR-04, NFR-05, NFR-08, NFR-09.7
  - Archivos: `shared/src/errores.test.ts` (cobertura frente a las migraciones y la API); ajustes donde haga falta
  - Terminado cuando: la prueba de cobertura del catálogo pasa; se revisa a mano la navegación por teclado en escritorio de todas las pantallas; el bundle inicial pesa menos de 300 KB gzip; `npm run build`, `npm test`, `npm run test:db` y `npm run test:e2e` pasan sin advertencias.

**⏸ Alto de fase 5.**

---

## Fase 6 — Despliegue

- [x] **T6.01 — Script para crear el superadmin**
  - Requisitos: USR-05.2, NFR-06.2
  - Archivos: `scripts/crear-superadmin.mjs`
  - Terminado cuando: ejecutado contra el Supabase local con las variables de la terminal, crea un superadmin que puede entrar y queda obligado a cambiar la clave; sin las variables, falla con un mensaje claro; no escribe secretos en disco.

- [x] **T6.02 — README: desarrollo local**
  - Requisitos: definición de terminado
  - Archivos: `README.md`
  - Terminado cuando: el README explica, desde un clon limpio, los requisitos previos (Node, Docker, Supabase CLI), `supabase start`, cómo llenar `.dev.vars` y `.env.local`, `npm run dev:api` y `dev:web`, los usuarios de la semilla y cómo correr cada tipo de prueba. Se verifica siguiéndolo paso a paso en una carpeta nueva.

- [x] **T6.03 — README: despliegue en planes gratuitos**
  - Requisitos: NFR-03, NFR-06, NFR-10, NFR-11, riesgos 12
  - Archivos: `README.md`, `api/wrangler.toml` (orígenes de producción)
  - Terminado cuando: el README cubre paso a paso:
    1. Crear el proyecto en Supabase Free: región, desactivar registro y confirmación de correo, subir el límite de inicios de sesión.
    2. `supabase link` y `supabase db push`.
    3. Worker: `wrangler login`, los 3 secretos y `npm run deploy:api`.
    4. Cloudflare Pages: directorio `web`, comando de build y `VITE_API_URL`.
    5. Agregar el dominio de Pages a `ORIGENES_PERMITIDOS` y volver a desplegar.
    6. Crear el superadmin.
    7. Lista de verificación de instalación en Android e iOS.
    8. Reactivar el proyecto si se pausa, y respaldo manual con Exportar.

- [x] **T6.04 — Verificación final de la definición de terminado**
  - Requisitos: todos
  - Archivos: `specs/tasks.md`
  - Terminado cuando: todas las tareas están marcadas; todas las suites pasan; `npm run build` sin advertencias de TypeScript; `wrangler deploy --dry-run` pasa. Queda una lista de verificación manual para el dueño: instalar desde Chrome Android, Lighthouse PWA, y un cobro típico en menos de 15 s cronometrado en el celular.

### Registro de la verificación final (T6.04)

Resultado de la corrida final, con la base reiniciada (`supabase db reset`):

| Verificación | Resultado |
| --- | --- |
| Tareas T1.01 a T6.04 | Todas marcadas |
| `npm run verificar` (tipos, lint, Vitest) | shared 82 · api 143 · web 197: todo pasa |
| `npm run test:db` (pgTAP) | 252 pruebas: todo pasa |
| `npm run test:e2e` (Playwright, celular y escritorio) | 20 pasan, 2 se omiten a propósito (solo aplican a un proyecto) |
| `npm run build` | Sin errores ni advertencias de TypeScript; bundle inicial 133 KB gzip |
| `wrangler deploy --env production --dry-run` | Pasa; Worker de 296 KB gzip (límite del plan gratis: 3 MB) |
| `npm audit --omit=dev` | 0 vulnerabilidades en dependencias de producción |
| Guía de desarrollo local del README | Seguida en un clon limpio: `npm ci`, `preparar:local`, build y `verificar` pasan |

**Pendiente de verificación manual por el dueño, en un celular real y con el despliegue hecho:**

- [ ] Instalar la PWA desde Chrome en Android (README §5) y repetir la lista de verificación de esa sección.
- [ ] Lighthouse (Chrome DevTools → Lighthouse → Mobile): categorías PWA y Rendimiento.
- [ ] Cronometrar un cobro típico en el celular: menos de 15 s (VENTA-05).
- [ ] Tomar una foto con la cámara del celular al crear un producto y al registrar un egreso.

**⏸ Alto de fase 6.**

---

## Fase 8 — Despliegue continuo (pedido después de la fase 6)

- [x] **T8.01 — Workflow de CI/CD**
  - Requisitos: NFR-12
  - Archivos: `.github/workflows/ci-cd.yml`
  - Terminado cuando: `actionlint` no reporta errores; los jobs siguen el orden y las condiciones del diseño §12.1; no hay secretos en el archivo.

- [x] **T8.02 — Documentación de la configuración**
  - Requisitos: NFR-12.6
  - Archivos: `README.md`
  - Terminado cuando: el README explica cómo crear los tokens, qué secretos y variables cargar en GitHub, cómo desactivar las compilaciones automáticas de Pages y cómo lanzar un despliegue a mano.

- [x] **T8.03 — Primera corrida en GitHub (con el dueño)**
  - Requisitos: NFR-12.1..4
  - Terminado cuando: con los secretos cargados, un push a `main` pasa las pruebas y despliega lo que cambió.

---

## Fase 9 — Precio de rebaja (pedido después del despliegue)

Diseño: `design.md` §14. Cada tarea: pruebas primero, luego código, `- [x]` y commit con su ID.

- [x] **T9.01 — Regla compartida del límite de rebaja**
  - Requisitos: VENTA-08.5
  - Archivos: `shared/src/rebajas.ts`, `shared/src/rebajas.test.ts`, `shared/src/errores.ts`
  - Terminado cuando: hay pruebas que pasan para `precioMinimoRebaja`, `esRebajaValida` y `porcentajeRebaja` con la tabla de casos de §14.1 (borde exacto del 40 %, un peso menos, rebaja igual al precio, precio $1); `REBAJA_INVALIDA` está en el catálogo con HTTP 400.

- [x] **T9.02 — Migración: rebajas en ventas, auditoría y tablero**
  - Requisitos: VENTA-04.2, VENTA-04.3, VENTA-08.3..5, VENTA-08.9, VENTA-08.11, REP-02.5, AUD-01
  - Archivos: `supabase/migrations/20261201000900_rebajas.sql`, `supabase/tests/13_rebajas.test.sql`, `shared/src/database.ts`
  - Terminado cuando: hay pgTAP que pasa para:
    - el borde del 40 % aceptado y un peso menos rechazado con `REBAJA_INVALIDA`;
    - una rebaja igual al precio rechazada;
    - líneas fija y rebajada del mismo producto, y dos rebajas distintas, en una venta, con el total correcto;
    - una línea duplicada → `ITEMS_INVALIDOS`;
    - `PRECIO_CAMBIO` antes que `REBAJA_INVALIDA`;
    - una fila `venta_con_rebaja` con su detalle, y ninguna en una venta sin rebaja ni en un reintento idempotente;
    - el `check` de la tabla rechaza un insert inválido;
    - `reporte_tablero` devuelve `rebajas`;
    - una prueba compara `interno.precio_minimo_rebaja` con la tabla de casos de T9.01.

    Las pruebas pgTAP anteriores siguen pasando y los tipos están regenerados.

- [x] **T9.03 — Microservicio: esquema de venta, detalle y exportación**
  - Requisitos: VENTA-08.5, VENTA-08.9, REP-04.5
  - Archivos: `shared/src/esquemas.ts`, `shared/src/esquemas.test.ts`, `api/src/rutas/ventas.ts`, `api/src/rutas/reportes.ts`, `api/test/*.test.ts`
  - Terminado cuando: hay pruebas que pasan para:
    - zod acepta `rebaja` opcional, rechaza una rebaja fuera de rango con `REBAJA_INVALIDA` y una línea repetida (mismo producto y precio) con `ITEMS_INVALIDOS`, y acepta el mismo producto con precios distintos;
    - `GET /ventas/:id` y la exportación de ítems incluyen `precio_lista`.

- [x] **T9.04 — Web: carrito por líneas**
  - Requisitos: VENTA-01.2, VENTA-08.1, VENTA-08.3, VENTA-08.4, VENTA-08.7, VENTA-08.10
  - Archivos: `web/src/features/ventas/carrito.ts`, `CarritoProvider.tsx`, `carrito.test.tsx`
  - Terminado cuando: hay pruebas que pasan para:
    - agregar a precio establecido suma en su línea;
    - la misma rebaja se suma y rebajas distintas o el precio establecido van en líneas separadas;
    - `fijarCantidad` y `quitar` actúan por clave de línea;
    - total y unidades;
    - `actualizarPrecios` conserva la rebaja y `lineaInvalida` detecta la que quedó fuera de rango;
    - un carrito guardado con el formato anterior se descarta.

- [x] **T9.05 — Web: botón y diálogo de rebaja**
  - Requisitos: VENTA-08.2, VENTA-08.5, VENTA-08.6, VENTA-01.4
  - Archivos: `web/src/features/ventas/CuadriculaProductos.tsx`, `DialogoRebaja.tsx`, sus pruebas
  - Terminado cuando: hay pruebas que pasan para:
    - la tarjeta conserva `Agregar {nombre}, {precio}` y tiene el botón `Rebaja para {nombre}`;
    - el contador suma todas las líneas del producto;
    - el diálogo muestra el rango y "Rebaja de $X (N %)";
    - "Agregar" queda deshabilitado fuera de rango y agrega una unidad con rebaja al confirmar (clic o Enter);
    - los botones miden al menos 44 px.

- [x] **T9.06 — Web: rebaja en carrito, cobro y detalle de venta**
  - Requisitos: VENTA-08.8, VENTA-08.10, VENTA-04.5
  - Archivos: `PanelCarrito.tsx`, `VentaPage.tsx`, `CobrarModal.tsx`, `DetalleVenta.tsx`, sus pruebas
  - Terminado cuando: hay pruebas que pasan para:
    - la línea "Nombre (rebaja $X)" con insignia y precio tachado, y `aria-label` únicos por línea;
    - una línea inválida muestra el error y deshabilita Cobrar;
    - el cobro muestra el precio establecido tachado y las rebajas, y envía `{precio, rebaja}`;
    - la firma de idempotencia cambia si cambia una rebaja;
    - `PRECIO_CAMBIO` conserva las rebajas válidas y `REBAJA_INVALIDA` marca la línea;
    - el detalle de la venta marca las líneas rebajadas.

- [x] **T9.07 — Web: tablero, exportación y auditoría**
  - Requisitos: REP-02.5, REP-04.5, VENTA-08.11
  - Archivos: `TableroPage.tsx`, `exportar.ts`, `textosAuditoria.ts`, sus pruebas
  - Terminado cuando: hay pruebas que pasan para:
    - el indicador "Rebajas" con valor y unidades;
    - las columnas "Precio establecido", "Precio cobrado" y "Rebaja" en la hoja Ítems;
    - la acción "Venta con rebaja" en el filtro y el texto "Venta #N · Arepa ×2 a $4.000 (antes $5.000, −20 %)".

- [x] **T9.08 — E2E y cierre de calidad**
  - Requisitos: VENTA-08, REP-02.5, AUD-01
  - Archivos: `e2e/rebajas.spec.ts`
  - Terminado cuando: en móvil y escritorio, una venta con 2 unidades a precio establecido y dos rebajas distintas crea tres líneas, se cobra y se ve en el detalle, la auditoría y el tablero; una rebaja de más del 40 % no se puede agregar. Además pasan `npm run verificar`, `supabase test db`, `npm run build` y toda la suite de Playwright.

- [x] **T9.09 — El precio de la tarjeta se ajusta a su ancho** (pedido tras revisar en producción)
  - Requisitos: VENTA-01.1, VENTA-08.2
  - Archivos: `web/src/features/ventas/CuadriculaProductos.tsx`, `venta.test.tsx`, `e2e/caja.spec.ts`
  - Terminado cuando: hay pruebas que pasan para: el tamaño del precio baja cuando el precio tiene más caracteres; en el navegador, a 360 px, precios de $ 150.000 y $ 1.500.000 no se superponen con el botón Rebaja.

**⏸ Alto de fase 9.**

---

## Fase 7 — Opcional (solo si se pide)

No se ejecuta sin una solicitud explícita. Si se pide, primero se especifica en `requirements.md` y `design.md`.

- [ ] T7.01 — Cola de ventas sin conexión en IndexedDB, con reenvío idempotente (ya soportado por `clave_idempotencia`).
- [ ] T7.02 — Respaldo nocturno automático (Cron Trigger del Worker que exporta a Storage o a un correo).

## Fase 10 — Inventario (pedido después del despliegue)

Diseño: `design.md` §15. Cada tarea: pruebas primero, luego código, `- [x]` y commit con su ID. Sin capturas de pantalla como prueba: la fase cierra con una guía de verificación manual.

- [x] **T10.01 — Catálogo compartido: errores, esquemas y tipo de producto**
  - Requisitos: INV-01.2, INV-02.1..3, INV-04.4
  - Archivos: `shared/src/errores.ts`, `shared/src/esquemas.ts`, sus pruebas
  - Terminado cuando: hay pruebas que pasan para:
    - `STOCK_INSUFICIENTE` (409, con `{nombre}` y `{disponible}`), `AJUSTE_SIN_CAMBIO` (409) y `CANTIDAD_INVALIDA` (400) están en el catálogo;
    - `esquemaEntrada` acepta 1..99.999 y una nota opcional ≤ 200;
    - `esquemaAjuste` acepta un conteo 0..99.999 y exige un motivo de 3 a 200;
    - `esquemaProducto` acepta `existencias_iniciales` 0..99.999 y descarta `existencias`; `esquemaActualizarProducto` rechaza ambos.

    (`Producto.existencias` entra en T10.04, junto con la columna en la API, para que cada commit compile.)

- [x] **T10.02 — Migración: existencias, movimientos, entradas y ajustes**
  - Requisitos: INV-01.1, INV-01.3..5, INV-02, INV-03, AUD-01, NFR-07
  - Archivos: `supabase/migrations/20261201001000_inventario.sql`, `supabase/tests/14_inventario.test.sql`, `supabase/tests/_ayudas.psql`, `supabase/seed.sql`, `shared/src/database.ts`
  - Terminado cuando: hay pgTAP que pasa para:
    - la columna `existencias` con su `check` y los productos existentes en 0;
    - el grant por columna: `update existencias` desde `authenticated` falla con `42501`, también como admin;
    - `registrar_entrada` y `ajustar_existencias`: límites (`CANTIDAD_INVALIDA`), `MOTIVO_REQUERIDO`, `AJUSTE_SIN_CAMBIO`, `SIN_PERMISO` al cajero, productos inactivos permitidos, movimientos con `existencias_despues` y auditoría `inventario_entrada` / `inventario_ajuste`;
    - los movimientos son inmutables (update y delete rechazados);
    - el cajero no lee `inventario_movimientos`;
    - cambiar existencias no toca `actualizado_en` ni audita `producto_actualizado`.

    `pruebas.crear_producto` y `seed.sql` cargan existencias con `mover_existencias`, y las pruebas anteriores siguen pasando.

- [x] **T10.03 — Migración: venta descuenta y anulación devuelve**
  - Requisitos: INV-04.3, INV-04.4, INV-04.6, INV-05, VENTA-04.1, ANUL-04.1
  - Archivos: la misma migración, `supabase/tests/14_inventario.test.sql`
  - Terminado cuando: hay pgTAP que pasa para:
    - la venta descuenta y crea un movimiento `venta` por producto, sumando las líneas fija y rebajadas;
    - `STOCK_INSUFICIENTE` con el detalle `{productos, nombre, disponible}`, y ningún cambio si falla;
    - `PRECIO_CAMBIO` y `REBAJA_INVALIDA` ganan sobre `STOCK_INSUFICIENTE`;
    - un reintento idempotente no descuenta;
    - las anulaciones directa y aprobada devuelven unidades con un movimiento `anulacion`;
    - la solicitud, el rechazo y la devolución no cambian existencias;
    - anular una venta sin movimientos (anterior al inventario) no suma;
    - la invariante Σ movimientos = existencias se cumple al final del archivo;
    - `reporte_inventario_movimientos` devuelve el rango, solo a admin.

- [x] **T10.04 — Microservicio: rutas de inventario, productos y exportación**
  - Requisitos: INV-01.2, INV-02, INV-03.4, INV-06.1, REP-04.6
  - Archivos: `api/src/rutas/inventario.ts` (nuevo), `api/src/rutas/productos.ts`, `api/src/rutas/reportes.ts`, `api/src/app.ts`, `api/test/*.test.ts`
  - Terminado cuando: hay pruebas que pasan para:
    - `POST /inventario/entradas` y `/ajustes`: validación zod, `403` al cajero, llamada a la RPC correcta;
    - `GET /inventario/movimientos` paginado, con usuario y número de venta;
    - `GET /productos` incluye `existencias`, y el tipo compartido `Producto` también (`shared/src/tipos.ts`);
    - `POST /productos` con `existencias_iniciales > 0` registra la entrada, y con 0 no;
    - `GET /exportar/inventario` y `/exportar/existencias`;
    - la traducción de `STOCK_INSUFICIENTE`, `AJUSTE_SIN_CAMBIO` y `CANTIDAD_INVALIDA`.

- [x] **T10.05 — Web: tope de venta en el carrito**
  - Requisitos: INV-04.1, INV-04.2, INV-04.4, INV-04.5, VENTA-01.3
  - Archivos: `web/src/features/ventas/carrito.ts`, `CarritoProvider.tsx`, `VentaPage.tsx`, `CuadriculaProductos.tsx`, `PanelCarrito.tsx`, `CobrarModal.tsx`, sus pruebas
  - Terminado cuando: hay pruebas que pasan para:
    - `unidadesProducto`, `excedentes` y `mensajeTope` ("Solo quedan N…" y "No quedan unidades…");
    - tocar la tarjeta, la rebaja (antes de abrir el diálogo), "+" y escribir la cantidad no pasan del tope y muestran el aviso;
    - las tarjetas no muestran el número;
    - una línea que excede tras refrescar muestra la alerta y deshabilita Cobrar;
    - `STOCK_INSUFICIENTE` en el cobro: toast, refresco de productos y carrito conservado;
    - una venta exitosa refresca los productos.

- [x] **T10.06 — Web: pestaña Inventario**
  - Requisitos: INV-06, INV-02.1..3, INV-03.4, AUTH-04
  - Archivos: `web/src/features/inventario/` (`InventarioPage.tsx`, `DialogosInventario.tsx`, `api.ts`, `inventario.test.tsx`), rutas y menú
  - Terminado cuando: hay pruebas que pasan para:
    - la ruta `/inventario` y su entrada en el menú para los tres roles;
    - el buscador, la categoría y "Solo agotados";
    - la insignia "Agotado" con texto;
    - el cajero sin acciones ni inactivos, y el admin con "Entrada", "Ajuste", "Historial" e "Inactivo";
    - la entrada muestra "15 → 25" y envía `{producto_id, cantidad, nota}`;
    - el ajuste muestra la diferencia con signo, exige motivo, deshabilita "Guardar" si no hay cambio y muestra `AJUSTE_SIN_CAMBIO`;
    - el historial lista "Entrada", "Ajuste", "Venta #N" y "Anulación venta #N" con signo;
    - las existencias se actualizan tras guardar;
    - los botones miden al menos 44 px.

- [x] **T10.07 — Web: formulario de producto, auditoría y exportación**
  - Requisitos: INV-01.2, INV-01.3, INV-02.6, REP-04.6
  - Archivos: `ProductoFormPage.tsx`, `textosAuditoria.ts`, `exportar.ts`, sus pruebas
  - Terminado cuando: hay pruebas que pasan para:
    - "Existencias iniciales" al crear;
    - "Existencias: N" de solo lectura, con el enlace a Inventario, al editar;
    - los textos "Entrada de inventario · Arepa: +10 (5 → 15) · nota" y "Ajuste de inventario · Arepa: 15 → 12 (−3) · motivo", y las acciones en el filtro;
    - las hojas "Inventario" y "Existencias" en el Excel.

- [x] **T10.08 — E2E, cierre de calidad y guía de verificación manual**
  - Requisitos: INV-01..06
  - Archivos: `e2e/inventario.spec.ts`, `e2e/ayudas.ts` (`crearProducto` con `existencias`), `specs/verificacion-inventario.md`
  - Terminado cuando:
    - en móvil y escritorio, el flujo de §15.8 pasa: crear con 3 → entrada +2 → ajuste a 4 → historial; el cajero lo ve en solo lectura; venta hasta el tope y la quinta rechazada; "Agotado"; la anulación devuelve 4;
    - pasan `npm run verificar`, `supabase test db`, `npm run build` y la suite de Playwright, sin capturas;
    - `specs/verificacion-inventario.md` trae, por cada caso de uso (INV-01 a INV-06), pasos numerados en la app y el resultado esperado, incluido el paso de producción de cargar las existencias tras el despliegue.

## Fase 11 — Reinicio de datos de prueba (pedido después de la fase 10)

Diseño: `design.md` §16. Cada tarea: pruebas primero, luego código, `- [x]` y commit con su ID. Sin capturas de pantalla como prueba.

- [x] **T11.01 — Función SQL de reinicio**
  - Requisitos: NFR-13.6, NFR-13.7, NFR-13.9..12
  - Archivos: `supabase/migrations/20261201001100_reinicio.sql`, `supabase/tests/15_reinicio.test.sql`, `shared/src/database.ts`
  - Terminado cuando: hay pgTAP que pasa para:
    - después de preparar datos (productos, ventas con rebaja, pagos, turnos, egresos, una devolución y movimientos de inventario), `interno.reiniciar_datos` deja vacías las 7 tablas;
    - `perfiles` y `auth.users` conservan sus filas;
    - la auditoría conserva todos sus registros anteriores y suma uno `datos_reiniciados` con `ejecutado_por`, `corrida` y los conteos exactos;
    - la siguiente venta es la #1;
    - después del reinicio, `truncate` y `delete` de `inventario_movimientos` vuelven a fallar con `INVENTARIO_INMUTABLE`;
    - `authenticated` y `service_role` reciben `42501`;
    - un argumento vacío → `DATOS_INVALIDOS`, sin borrar nada.

    Las pruebas pgTAP anteriores siguen pasando.

- [x] **T11.02 — Texto de auditoría del reinicio**
  - Requisitos: NFR-13.10, AUD-03
  - Archivos: `web/src/features/reportes/textosAuditoria.ts`, `auditoria.test.tsx`
  - Terminado cuando: hay pruebas que pasan para: la acción "Reinicio completo de datos" en el filtro, y el texto "Reinicio completo de datos por @usuario · N ventas, N productos, N turnos, … borrados".

- [x] **T11.03 — Workflow manual de reinicio y guía**
  - Requisitos: NFR-13.1..5, NFR-13.8, NFR-06
  - Archivos: `.github/workflows/reiniciar-datos.yml`, `shared/src/workflow-reinicio.test.ts`, `specs/reinicio-datos.md`
  - Terminado cuando:
    - el workflow solo tiene `workflow_dispatch`, con las entradas `confirmacion` y `alcance`;
    - el job `confirmar` corre sin secretos y falla si la confirmación no es `REINICIAR`;
    - el job `reiniciar` usa `environment: reinicio` y la concurrencia `produccion`;
    - el respaldo cifrado se sube antes de borrar, con `retention-days: 7`, y nada se borra si falla;
    - `psql` recibe el actor y la corrida como variables, sin concatenarlos en el SQL;
    - el borrado de archivos se puede reintentar con `alcance = solo_archivos`;
    - una prueba de Vitest (`shared/src/workflow-reinicio.test.ts`, que lee el archivo como la prueba de cobertura de errores) revisa la estructura: solo `workflow_dispatch`, el entorno, la concurrencia, la retención, el orden respaldo → tablas → archivos y que el actor no se concatena en el SQL. La sintaxis YAML se comprueba con el parser de Ruby (`ruby -ryaml`), porque el proyecto no tiene uno en Node y no se agregan dependencias;
    - `specs/reinicio-datos.md` explica la preparación de GitHub (§16.3), cómo lanzarlo, el ensayo con una confirmación incorrecta, cómo verificar el resultado y cómo restaurar el respaldo (§16.4).

    Además pasan `npm run verificar`, `supabase test db`, `npm run build` y la suite de Playwright.

- [x] **T11.04 — Rutas de archivos al borrar en producción** (falla del primer uso real)
  - Requisitos: NFR-13.8
  - Archivos: `.github/workflows/reiniciar-datos.yml`, `shared/src/workflow-reinicio.test.ts`
  - Terminado cuando: el borrado normaliza las rutas que devuelve `storage ls` (con o sin `/` inicial, con o sin el bucket adelante) a `ss:///<bucket>/…`, probado con `jq` sobre esos tres formatos y sobre un bucket vacío; la prueba de estructura lo exige; el YAML se parsea.

## Fase 12 — Tema claro y oscuro, acento morado (pedido después de la fase 11)

Diseño: `design.md` §17. Cada tarea: pruebas primero, luego código, `- [x]` y commit con su ID. Sin capturas de pantalla como prueba.

- [x] **T12.01 — Tokens de los dos temas y acento morado**
  - Requisitos: NFR-14.1, NFR-14.6..9, NFR-05.1
  - Archivos: `web/src/index.css`, `web/src/components/contraste.test.ts`, y los ajustes de clases de §17.2 (`Boton.tsx`, `ResumenTurnoPage.tsx`, `VentaPage.tsx`, `LoginPage.tsx`, las casillas con `accent-marca`, las sombras)
  - Terminado cuando: hay pruebas que pasan para:
    - los pares de contraste de §17.6, en el tema oscuro y en el claro;
    - el bloque claro redefine todos los tokens de color del oscuro.

    No quedan `hover:bg-marca-oscura`, `accent-marca` ni `text-marca` (sin sufijo) en `web/src`.

- [x] **T12.02 — Preferencia de tema, aplicación sin destello y TemaProvider**
  - Requisitos: NFR-14.2, NFR-14.4, NFR-14.5, NFR-14.9
  - Archivos: `web/src/lib/tema.ts`, `web/src/lib/TemaProvider.tsx`, `web/public/tema.js`, `web/index.html`, `web/src/App.tsx`, `web/src/lib/tema.test.tsx`
  - Terminado cuando: hay pruebas que pasan para:
    - `leerPreferencia` con valores válidos, desconocidos y almacenamiento que falla;
    - `resolverTema`;
    - el provider sigue al sistema y reacciona al cambio, ignora el sistema con "Claro" u "Oscuro", y recuerda la elección;
    - `aplicarTema` fija `data-tema` y `theme-color`;
    - `tema.js` ejecutado en jsdom da el mismo resultado que `lib/tema.ts` para cada combinación de preferencia y sistema, y no lanza errores si falla el almacenamiento.

- [x] **T12.03 — Selector de tema en el menú**
  - Requisitos: NFR-14.3
  - Archivos: `web/src/components/SelectorTema.tsx`, `web/src/components/AppShell.tsx`, sus pruebas
  - Terminado cuando: hay pruebas que pasan para:
    - el grupo "Tema" con "Sistema", "Claro" y "Oscuro" para cajero y admin;
    - `aria-checked` en la opción activa;
    - elegir cambia `data-tema` y lo guarda;
    - "Ahora: claro/oscuro" con "Sistema";
    - las flechas mueven la selección;
    - los botones miden al menos 44 px.

- [x] **T12.04 — Icono morado, E2E, cierre y guía de verificación**
  - Requisitos: NFR-14.2..5, NFR-14.9
  - Archivos: `web/public/icono.svg` (los PNG se generan desde él al compilar, por `pwaAssets`; no están en el repositorio), `e2e/tema.spec.ts`, `specs/verificacion-tema.md`
  - Terminado cuando:
    - el icono usa `#b6a3f2`;
    - en móvil y escritorio pasa el E2E de §17.6 (sistema claro y oscuro, "Oscuro" que se mantiene al recargar sin pasar por claro, vuelta a "Sistema");
    - pasan `npm run verificar`, `supabase test db`, `npm run build` y la suite de Playwright, sin capturas;
    - la guía trae los pasos para verificar a mano cada criterio de NFR-14 en celular y escritorio.

- [x] **T12.05 — Selector de tema arriba a la derecha, solo íconos** (pedido tras revisar la fase 12)
  - Requisitos: NFR-14.3
  - Archivos: `web/src/components/SelectorTema.tsx`, `AppShell.tsx`, `web/src/features/ventas/VentaPage.tsx`, `web/src/features/auth/LoginPage.tsx`, sus pruebas, `e2e/tema.spec.ts`
  - Terminado cuando: hay pruebas que pasan para:
    - el selector solo con íconos, con nombres accesibles y `title`, en la barra superior y no en el menú, para cajero y admin, y en el ingreso;
    - `aria-checked`, flechas y 44 px;
    - el `title` de "Sistema" con el tema actual;
    - el E2E de tema usando el selector de arriba;
    - en Venta, en escritorio, el carrito sigue con "Cobrar" visible (suite de Playwright).

- [x] **T12.06 — Nombre Kioski**
  - Requisitos: NFR-02.1, REP-04.3
  - Archivos: `web/index.html`, `web/vite.config.ts`, `AppShell.tsx`, `LoginPage.tsx`, `web/src/features/reportes/exportar.ts`, pruebas y E2E que esperan el título
  - Terminado cuando:
    - hay pruebas que pasan para: el título "Kioski" en el ingreso, la marca del menú, el manifiesto (`name` y `short_name`) y el nombre `kioski_<desde>_<hasta>.xlsx`;
    - no queda "Caja" como nombre de la app en `web/src`, `index.html` ni el manifiesto;
    - pasan `npm run verificar`, `supabase test db`, `npm run build` y la suite de Playwright;
    - la guía `specs/verificacion-tema.md` está actualizada.

- [x] **T12.07 — Icono de marca Kioski** (pedido tras desplegar la fase 12)
  - Requisitos: NFR-02.1, NFR-14.9
  - Archivos: `web/public/icono.png` (sustituye a `icono.svg`), `web/pwa-assets.config.ts`, `web/vite.config.ts`, `web/src/marca.test.ts`, `AppShell.tsx`, `LoginPage.tsx`, sus pruebas, `specs/verificacion-tema.md`
  - Terminado cuando:
    - las esquinas blancas de la imagen quedan rellenas con el fondo `#17132a`;
    - hay pruebas que pasan para: la fuente existe, es cuadrada y no tiene esquinas claras; no se precarga; el logo aparece en la marca del menú y en el ingreso;
    - el build genera 64, 192, 512, maskable (con margen para el recorte circular), `apple-touch-icon` y `favicon.ico`;
    - pasan `npm run verificar`, `npm run build` y la suite de Playwright.

---

## Fase 13 — Promociones por producto (pedido después de la fase 12)

Diseño: §18. Requisitos: PROMO-01..05. Cada tarea: pruebas primero, código, `- [x]` y commit con su ID. Al final de la fase, alto para revisión antes de subir a producción.

- [x] **T13.01 — Catálogo compartido: cálculo, errores y esquemas**
  - Requisitos: PROMO-01.1..2, PROMO-03.1, PROMO-04.1, PROMO-04.5
  - Archivos: `shared/src/promociones.ts` (nuevo), `shared/src/errores.ts`, `shared/src/esquemas.ts`, sus pruebas (la tabla compartida con SQL es `CASOS_PROMOCION`, en `promociones.ts`)
  - Terminado cuando: hay pruebas que pasan para:
    - `paquetesPromocion` y `precioConPromocion` con la tabla compartida: escala de pulseras 1–6, 2x1 par e impar, 3x2, promoción inactiva o `null`, 999 unidades;
    - el desempate por el paquete más grande y el armado ordenado;
    - `etiquetaPromocion` ("2x1", "3x2", "Lleva 4 paga 3", "3 por $ 38.000") y `describirArmado` ("3 por $ 38.000 + 1 × $ 15.000", "2x1 × 2");
    - `esPromocionValida` con el borde `precio = cantidad × precio` rechazado y un peso menos aceptado, cantidades repetidas, 0 o más de 10 filas;
    - `PROMOCION_INVALIDA` (400) y `PROMOCION_CAMBIO` (409) en el catálogo;
    - `esquemaPromocion` (unión por tipo) y `subtotal` opcional en `esquemaItemVenta`.

    (`Producto.promocion` entra en T13.04, junto con la API, para que cada commit compile.)

- [x] **T13.02 — Migración: tabla, funciones de promoción y trigger del precio**
  - Requisitos: PROMO-01, PROMO-02.2, PROMO-02.4, PROMO-02.6, PROMO-03.1, AUD-01, NFR-13
  - Archivos: `supabase/migrations/20261201001200_promociones.sql`, `supabase/tests/16_promociones.test.sql`, `supabase/tests/15_reinicio.test.sql`, `supabase/tests/_ayudas.psql`, `shared/src/database.ts`
  - Terminado cuando: hay pgTAP que pasa para:
    - el `check` de forma de la tabla; el cajero la lee y nadie escribe desde la API (`42501`);
    - `guardar_promocion`: `SIN_PERMISO` al cajero, `PROMOCION_INVALIDA` por fila (con el borde), upsert, escala normalizada, activar y desactivar, auditoría `promocion_cambiada` con anterior y nueva, y nada auditado si no cambia;
    - `quitar_promocion`: audita y no falla si no hay promoción;
    - el trigger del precio: rechaza un precio que invalida la escala (activa o no), acepta uno válido y nunca bloquea `lleva_paga`;
    - `interno.precio_con_promocion` con los mismos casos de `CASOS_PROMOCION` (una prueba de `shared` comprueba que el archivo pgTAP los trae todos);
    - `interno.reiniciar_datos` vacía y cuenta `promociones`.

- [x] **T13.03 — Migración: venta con promoción y tablero**
  - Requisitos: PROMO-03.2..6, PROMO-05.1..3, VENTA-04.3, REP-02.6
  - Archivos: `supabase/migrations/20261201001200_promociones.sql`, `supabase/tests/16_promociones.test.sql`, `shared/src/database.ts`
  - Terminado cuando: hay pgTAP que pasa para:
    - el nuevo `check` de `venta_items` (inserción directa inválida rechazada);
    - `registrar_venta`: escala 1–6, 2x1 par e impar, línea rebajada más línea con promoción del mismo producto, `promocion null` si no se usa ningún paquete, total y copia con armado guardados;
    - `PROMOCION_CAMBIO` por promoción editada, desactivada o `subtotal` ausente, con todos los productos en el detalle; el orden de validaciones (`PRECIO_CAMBIO` primero);
    - existencias descontadas e idempotencia;
    - la anulación devuelve las unidades y `reporte_tablero.promociones` excluye las anuladas.

    Las pruebas anteriores (`13_rebajas`, `14_inventario`) siguen pasando.

- [x] **T13.04 — Microservicio: rutas de promoción, productos, ventas y exportación**
  - Requisitos: PROMO-02.1..4, PROMO-03.4..5, PROMO-05.1, PROMO-05.4
  - Archivos: `api/src/rutas/productos.ts`, `api/src/rutas/ventas.ts`, `api/src/rutas/reportes.ts`, `shared/src/tipos.ts`, `api/test/*`, ajustes mínimos de tipos en `web/`
  - Terminado cuando: hay pruebas que pasan para:
    - `PUT` y `DELETE /v1/productos/:id/promocion` (admin sí; cajero `SIN_PERMISO`; `PROMOCION_INVALIDA`);
    - `GET /v1/productos` y `/:id` con `promocion` embebida o `null`;
    - `PATCH` del precio que traduce `PROMOCION_INVALIDA`;
    - la venta con `subtotal` y la traducción de `PROMOCION_CAMBIO` con su detalle;
    - `GET /v1/ventas/:id` y la exportación con `subtotal` y `promocion`.

- [x] **T13.05 — Web: promoción en la pantalla de venta y el cobro**
  - Requisitos: PROMO-03.2..3, PROMO-03.5, PROMO-04.1..6, INV-04
  - Archivos: `web/src/features/ventas/{carrito.ts,CarritoProvider.tsx,CuadriculaProductos.tsx,PanelCarrito.tsx,CobrarModal.tsx,VentaPage.tsx}` y sus pruebas
  - Terminado cuando: hay pruebas que pasan para:
    - el reducer: un 2x1 agrega 2, la escala recalcula con cada unidad y con `fijarCantidad`, la rebaja va aparte y no cuenta, `actualizarPromociones`, y un carrito guardado sin `promocion` se conserva;
    - `totalCarrito`, `promocionadoCarrito` y el tope del 2x1 con 1 unidad (agrega 1 y avisa);
    - la insignia de la tarjeta y su nombre accesible;
    - la línea con promoción (insignia, tachado y armado) y la pista sin paquete;
    - el cobro: resumen de descuentos, `subtotal` enviado y `PROMOCION_CAMBIO` que actualiza el total sin cerrar.

- [x] **T13.06 — Web: pestaña Promoción del producto**
  - Requisitos: PROMO-01, PROMO-02.1..3, PROMO-02.5
  - Archivos: `web/src/features/productos/{ProductoFormPage.tsx,PestanaPromocion.tsx,ProductosPage.tsx,api.ts}`, sus pruebas
  - Terminado cuando: hay pruebas que pasan para:
    - las pestañas Datos y Promoción (teclado, `?pestana=promocion`, deshabilitada en un producto nuevo);
    - la promoción "Lleva N, paga M" con atajos 2x1 y 3x2;
    - la escala: agregar y quitar filas, máximo 10, precio por unidad y errores por fila;
    - el interruptor, la vista previa de 1 a 6, guardar (deshabilitado con errores) y quitar con confirmación;
    - la insignia en la lista de productos;
    - el aviso con enlace cuando el precio nuevo choca con la escala.

- [x] **T13.07 — Web: detalle de venta, tablero, exportación y auditoría**
  - Requisitos: PROMO-04.7, PROMO-05.3..4, PROMO-02.6
  - Archivos: `web/src/features/ventas/DetalleVenta.tsx`, `web/src/features/reportes/{TableroPage.tsx,exportar.ts,textosAuditoria.ts}`, sus pruebas
  - Terminado cuando: hay pruebas que pasan para:
    - el detalle con insignia, subtotal, tachado y armado guardado;
    - el indicador "Promociones" del tablero;
    - las columnas "Total línea", "Promoción" y "Descuento promoción" del Excel;
    - los textos de `promocion_cambiada` (creada, editada, desactivada, quitada).

- [x] **T13.08 — E2E, cierre de calidad y guía de verificación manual**
  - Requisitos: todos los de la fase
  - Archivos: `e2e/promociones.spec.ts`, `e2e/ayudas.ts`, `specs/verificacion-promociones.md`, `specs/reinicio-datos.md`
  - Terminado cuando:
    - pasa el E2E de §18.7 en móvil y escritorio;
    - pasan `npm run verificar`, `supabase test db`, `npm run build` y la suite completa de Playwright, sin capturas;
    - la guía trae los pasos para verificar a mano cada caso (pulseras 1 a 6, 2x1 con y sin existencias, rebaja junto a promoción, promoción cambiada durante el cobro, tablero, Excel y auditoría);
    - `reinicio-datos.md` menciona las promociones entre lo que se borra.

- [x] **T13.09 — Volver a la lista al guardar o quitar la promoción** (pedido tras revisar la fase 13)
  - Requisitos: PROMO-02.2
  - Archivos: `web/src/features/productos/PestanaPromocion.tsx`, sus pruebas, `specs/verificacion-promociones.md`
  - Terminado cuando: hay pruebas que pasan para volver a la lista de productos después de guardar (también al desactivar) y de quitar la promoción, con su aviso; pasan `npm run verificar` y el E2E de promociones.

- [x] **T13.10 — Filas de la escala alineadas en celular y escritorio** (pedido tras desplegar la fase 13)
  - Requisitos: PROMO-01.1, NFR-05
  - Archivos: `web/src/components/Campo.tsx` (`etiquetaOculta`), `web/src/features/productos/PestanaPromocion.tsx`, sus pruebas, `e2e/promociones.spec.ts`
  - Terminado cuando: hay pruebas que pasan para el encabezado único y los nombres accesibles por fila; el E2E mide en móvil y escritorio que cantidad, precio y quitar quedan a la misma altura, con la misma altura y dentro del panel.


---

## Fase 14 — Notificaciones a los admins (pedido después de la fase 13)

Diseño: §19. Requisitos: NOTIF-01..05, NFR-11.4, NFR-13.6, REP-01. Cada tarea: pruebas primero, código, `- [x]` y commit con su ID. Al final de la fase, alto para revisión antes de subir a producción.

- [x] **T14.01 — Migración: tablas, triggers y funciones de notificaciones**
  - Requisitos: NOTIF-01, NOTIF-02.6, NOTIF-03.8, NOTIF-05.1..2, NOTIF-05.5, NOTIF-05.7, NFR-13.6
  - Archivos: `supabase/migrations/20261201001300_notificaciones.sql`, `supabase/tests/17_notificaciones.test.sql`, `supabase/tests/15_reinicio.test.sql`, `supabase/tests/_ayudas.psql`, `shared/src/database.ts`, `specs/reinicio-datos.md`
  - Terminado cuando: hay pgTAP que pasa para:
    - la forma y los `check` de `notificaciones` y `suscripciones_push`;
    - `interno.formato_cop` (0, 900, 25.000, 1.234.567);
    - un egreso de cajero crea una fila por admin y superadmin activo, sin admins inactivos ni cajeros, con título y cuerpo esperados (concepto recortado a 80 con "…");
    - no notifican: el egreso de un admin, un ingreso, una anulación directa ni las revisiones;
    - la solicitud de anulación excluye a quien la pide; volver a pedirla tras un rechazo crea filas nuevas y deja las viejas resueltas;
    - si la solicitud falla, no queda ninguna fila;
    - resolver un egreso o una anulación (aprobar y rechazar) copia `resultado` y `resuelta_por` y marca leídas las de todos;
    - las RPC `mis_notificaciones`, `notificacion`, `marcar_notificaciones_leidas` y `contar_notificaciones` solo dan filas propias, y el cajero recibe `SIN_PERMISO`;
    - `suscripciones_push`:
      - `authenticated` no la lee ni la escribe directamente (`42501` o 0 filas);
      - `guardar_suscripcion_push` hace upsert y reasigna el endpoint;
      - el cajero no puede guardar pero sí borrar;
      - pasar a cajero o desactivar a un admin borra sus suscripciones;
    - la limpieza de notificaciones de más de 30 días;
    - `interno.reiniciar_datos` vacía y cuenta `notificaciones` y conserva `suscripciones_push`.

- [x] **T14.02 — Web Push en el Worker: VAPID y cifrado aes128gcm**
  - Requisitos: NOTIF-03.3..4, NOTIF-05.3, NOTIF-05.6
  - Archivos: `api/src/lib/webpush.ts`, `api/test/webpush.test.ts`, `api/scripts/vapid.mjs`, `api/package.json` (`vapid`), `api/.dev.vars.example`, `api/src/env.ts`, `api/wrangler.toml` (`VAPID_SUBJECT`)
  - Terminado cuando: hay pruebas que pasan para:
    - el cifrado contra el vector de RFC 8291, apéndice A, byte a byte (sal y llave efímera inyectadas);
    - el JWT VAPID (`aud`, `exp` ≤ 24 h, `sub`) verificado con la llave pública, y la cabecera `Authorization: vapid t=…, k=…`;
    - las cabeceras `Content-Encoding`, `TTL`, `Urgency` y `Topic` (longitud y alfabeto válidos);
    - que `npm run vapid -w api` genere un par que se pueda usar para firmar y verificar.

- [x] **T14.03 — Microservicio: rutas de notificaciones y envío al registrar solicitudes**
  - Requisitos: NOTIF-02.2..5, NOTIF-03.1, NOTIF-03.3, NOTIF-03.5..6, NOTIF-05.1..4, NFR-11.4
  - Archivos: `api/src/rutas/notificaciones.ts`, `api/src/lib/notificar.ts`, `api/src/app.ts`, `api/src/rutas/{movimientos.ts,ventas.ts,reportes.ts}`, `api/src/lib/supabase.ts` (comentario de `clienteServicio`), `shared/src/{esquemas.ts,tipos.ts}`, `api/test/notificaciones.test.ts`, `api/test/ayudas.ts`
  - Terminado cuando: hay pruebas que pasan, con un servidor push falso, para:
    - `GET /v1/notificaciones`, `GET /v1/notificaciones/:id` y `POST /v1/notificaciones/leidas` (admin sí; cajero `SIN_PERMISO`; ajena `NO_ENCONTRADO`);
    - `GET /v1/push/llave` con y sin VAPID; `PUT` y `DELETE /v1/push/suscripcion` (validación zod; cajero no guarda pero sí borra);
    - el contador de pendientes devuelve `{ total, notificaciones }`;
    - un egreso de cajero o una solicitud de anulación envían un push por cada suscripción de admin, con contenido cifrado que se puede descifrar con la llave del suscriptor de prueba y que trae `url` y `tag`;
    - no se envía push por un egreso de admin;
    - un 410 borra la suscripción; un 500 o un tiempo agotado no cambian la respuesta 201;
    - `push_enviado_en` evita reenvíos; sin VAPID no se envía nada;
    - los logs no incluyen endpoints ni llaves.

- [x] **T14.04 — Service worker de notificaciones**
  - Requisitos: NOTIF-03.3, NOTIF-03.9, NOTIF-04.1..2
  - Archivos: `web/public/sw-notificaciones.js`, `web/vite.config.ts` (`importScripts`), `web/src/sw-notificaciones.test.ts`
  - Terminado cuando: hay pruebas, que evalúan el archivo con un `self` falso, que pasan para:
    - `push` muestra la notificación con título, cuerpo, `tag`, ícono y `data.url`, y avisa a las ventanas abiertas;
    - un contenido inválido muestra el aviso genérico;
    - el clic con una ventana abierta la enfoca y le manda `abrir`; sin ventana, llama a `openWindow(url)`;
    - `pushsubscriptionchange` se vuelve a suscribir con la misma llave y avisa a la app (`suscripcion`), que la registra con su sesión `[CAMBIO: el SW no tiene el token]`;
    - nunca abre otra URL que no sea una ruta propia;
    - el build incluye `sw-notificaciones.js` en el `importScripts` del SW generado.

- [x] **T14.05 — Web: campana, estado push y escucha del service worker**
  - Requisitos: NOTIF-02, NOTIF-03.1..2, NOTIF-03.7..9, NFR-05
  - Archivos: `web/src/features/notificaciones/{api.ts,push.ts,Campana.tsx,EscuchaServiceWorker.tsx}` y sus pruebas, `web/src/components/AppShell.tsx`, `web/src/features/reportes/api.ts` (contador), `web/src/features/auth/SesionProvider.tsx`
  - Terminado cuando: hay pruebas que pasan para:
    - `estadoPush` en cada caso (no soportado, iPhone sin instalar, bloqueado, inactivo, activo, sin llave);
    - `activarPush` pide permiso solo al llamarla, se suscribe y registra; `desactivarPush`; `sincronizarPush`;
    - la campana:
      - visible solo para admin y superadmin;
      - número y nombre accesible ("Notificaciones, 3 sin leer"; sin número con 0; 99+);
      - lista con "hace X", "Nueva", "Pendiente" o "Aprobada · nombre", vacía "No tienes notificaciones";
      - "Marcar todas como leídas";
      - tocar un ítem navega a Pendientes con `?notificacion=<id>`;
      - el bloque de estado push con su acción;
    - `EscuchaServiceWorker`: `notificacion` invalida las consultas; `abrir` navega, y espera si hay un cobro en curso; `suscripcion` y abrir la app sincronizan la suscripción;
    - salir de la sesión desactiva el push sin bloquear la salida.

- [x] **T14.06 — Web: Pendientes con la solicitud resaltada**
  - Requisitos: NOTIF-04, REP-01.3..4
  - Archivos: `web/src/features/reportes/PendientesPage.tsx`, `web/src/features/reportes/pendientes.test.tsx`
  - Terminado cuando: hay pruebas que pasan para:
    - con `?notificacion=<id>` pendiente: la fila resaltada con "Nueva", visible, con el foco y la notificación marcada leída; `?notificacion` sale de la URL;
    - ya resuelta: el aviso "Esta solicitud ya fue revisada por <nombre>: aprobada | rechazada" y la bandeja normal;
    - inexistente: "La notificación ya no existe.";
    - el resaltado se quita al resolver la fila;
    - un cajero con esa URL es redirigido; sin sesión, el ingreso vuelve a la URL con `?notificacion`.

- [x] **T14.07 — E2E, cierre de calidad y guía de verificación manual**
  - Requisitos: todos los de la fase
  - Archivos: `e2e/notificaciones.spec.ts`, `e2e/ayudas.ts`, `specs/verificacion-notificaciones.md`
  - Terminado cuando:
    - pasa el E2E de §19.8 en móvil y escritorio (cajero registra egreso → campana del admin → Pendientes resaltada → aprobar → "Aprobada · …"), y otro con la solicitud de anulación;
    - pasan `npm run verificar`, `supabase test db`, `npm run build` y la suite completa de Playwright, sin capturas;
    - la guía trae:
      - la configuración única de las llaves VAPID en producción;
      - los pasos para activar el push y verificarlo a mano en Android (Chrome), iPhone (Kioski instalado, iOS 16.4+) y PC;
      - la notificación con la app cerrada y abierta;
      - tocarla con y sin sesión;
      - la solicitud ya revisada por otro admin;
      - permiso bloqueado;
      - cerrar sesión (deja de llegar);
      - pasar un admin a cajero.

- [x] **T14.08 — Campana y tema juntos en la barra del celular** (pedido tras desplegar la fase 14)
  - Requisitos: NFR-14.3, NOTIF-02.1, NFR-02.2, NFR-05
  - Archivos: `web/src/components/SelectorTema.tsx` (`SelectorTemaCompacto`), `web/src/features/notificaciones/Campana.tsx` (`enGrupo`), `web/src/components/AppShell.tsx`, sus pruebas, `e2e/tema.spec.ts`, `e2e/notificaciones.spec.ts`
  - Terminado cuando: hay pruebas que pasan para:
    - el selector compacto: nombre accesible con el tema elegido, abre el menú con tres opciones y `aria-checked`, elige y cierra, Esc y tocar fuera cierran devolviendo el foco, las flechas mueven el foco;
    - la barra del celular: campana y tema en un mismo grupo (el cajero, solo el tema), sin el radiogroup;
    - el E2E en móvil (390 px y 360 px): la marca "Kioski" se ve completa, nada se sale de la barra y el tema se cambia desde el botón compacto; en escritorio sigue el radiogroup.

- [x] **T14.09 — Invitación a activar las notificaciones al entrar** (pedido tras desplegar la fase 14)
  - Requisitos: NOTIF-03.2, NOTIF-03.10, NOTIF-02.5, NFR-05
  - Archivos: `web/src/features/notificaciones/{InvitacionPush.tsx,Campana.tsx}`, `web/src/components/AppShell.tsx`, sus pruebas, `specs/verificacion-notificaciones.md`
  - Terminado cuando: hay pruebas que pasan para:
    - la invitación aparece para un admin con push inactivo y llave; no aparece con push activo, bloqueado, sin soporte, iPhone sin instalar, sin llave, pospuesta hace menos de 7 días, durante un cobro, ni para el cajero;
    - "Activar" pide el permiso solo en el toque y se cierra con el aviso que corresponde (activo, bloqueado);
    - "Ahora no" la pospone 7 días en el dispositivo y, pasado ese tiempo, vuelve a aparecer;
    - "Marcar todas como leídas" solo con no leídas;
    - la guía de verificación incluye la invitación en iPhone.


## Fase 15 — Cobrar por encima del precio establecido (pedido tras desplegar la fase 14)

Diseño: §20. Requisitos: VENTA-09, REP-02.7, REP-04.5, AUD-01, NFR-13.6. Cada tarea: pruebas primero, código, `- [x]` y commit con su ID. Al final de la fase, alto para revisión antes de subir a producción.

- [x] **T15.01 — Regla compartida, esquemas y tipos**
  - Requisitos: VENTA-09.5, VENTA-09.6
  - Archivos: `shared/src/{rebajas.ts,esquemas.ts,tipos.ts,errores.ts}` y sus pruebas
  - Terminado cuando: hay pruebas que pasan para:
    - `precioMaximoAumento` y `esPrecioEspecialValido` con casos compartidos con pgTAP (doble exacto sí, un peso más no, igual al precio no, rebaja de VENTA-08 igual que antes, aumento con el ajuste apagado no);
    - `porcentajeAumento` con un decimal;
    - el esquema del ítem acepta hasta el doble y rechaza más con `REBAJA_INVALIDA`;
    - `esquemaAjustes` acepta solo `{permitir_aumento: boolean}`;
    - el nuevo mensaje de `REBAJA_INVALIDA`.

- [x] **T15.02 — Migración: ajustes, venta con aumento y tablero**
  - Requisitos: VENTA-09.1..3, VENTA-09.5, VENTA-09.8..9, REP-02.7, AUD-01, NFR-13.6
  - Archivos: `supabase/migrations/20261201001400_ajustes.sql`, `supabase/tests/18_ajustes.test.sql`, `shared/src/database.ts`
  - Terminado cuando: pasan las pruebas pgTAP de §20.6 y `supabase test db` completo (incluidas `13_rebajas`, `14_inventario` y `16_promociones`, que no deben cambiar de comportamiento).

- [x] **T15.03 — Microservicio: rutas de ajustes**
  - Requisitos: VENTA-09.2, NFR-01
  - Archivos: `api/src/rutas/ajustes.ts`, `api/src/app.ts`, `api/test/ajustes.test.ts`
  - Terminado cuando: hay pruebas que pasan para `GET /ajustes` (cualquier usuario autenticado) y `PUT /ajustes` (superadmin sí; admin y cajero `SIN_PERMISO`; cuerpo inválido `VALIDACION`; sin token `NO_AUTENTICADO`), y para `POST /ventas` con un ítem al doble que llega a la base.

- [x] **T15.04 — Web: pantalla Ajustes**
  - Requisitos: VENTA-09.1..3, AUTH-04, NFR-05
  - Archivos: `web/src/features/ajustes/{api.ts,useAjustes.ts,AjustesPage.tsx}` y su prueba, rutas y `web/src/components/AppShell.tsx` (menú)
  - Terminado cuando: hay pruebas que pasan para: el menú muestra "Ajustes" solo al superadmin; un admin que entra a `/superadmin/ajustes` es redirigido; el interruptor muestra el estado, lo cambia con `PUT /ajustes`, avisa "Ajuste guardado." y muestra el error si falla.

- [x] **T15.05 — Web: venta, carrito y cobro con aumento**
  - Requisitos: VENTA-09.4..8
  - Archivos: `web/src/features/ventas/{carrito.ts,CarritoProvider.tsx,CuadriculaProductos.tsx,DialogoRebaja.tsx,PanelCarrito.tsx,CobrarModal.tsx,DetalleVenta.tsx,VentaPage.tsx}` y sus pruebas
  - Terminado cuando: hay pruebas que pasan para:
    - apagado: el botón "Rebaja" y el diálogo como antes;
    - prendido: el botón "Precio" (`Cambiar precio de {nombre}`), el diálogo "Cambiar precio" con el rango completo y "Aumento de $X (N %)" en vivo; acepta el doble y rechaza más;
    - la línea "Arepa (precio $ 20.000)" con la insignia "Aumento" y el establecido tachado, aparte de las de rebaja y precio establecido, sin promoción;
    - el cobro con "Aumentos +$X" y el ítem enviado con `rebaja`;
    - al apagarse el ajuste: línea marcada con "Ya no se permite cobrar por encima del precio establecido. Quítala." y "Cobrar" deshabilitado; `REBAJA_INVALIDA` refresca el ajuste;
    - el detalle de la venta con la insignia "Aumento".

- [x] **T15.06 — Web: tablero, exportación y auditoría**
  - Requisitos: REP-02.7, REP-04.5, AUD-01, VENTA-09.3, VENTA-09.9
  - Archivos: `web/src/features/reportes/{TableroPage.tsx,exportar.ts,textosAuditoria.ts}` y sus pruebas
  - Terminado cuando: hay pruebas que pasan para el indicador "Aumentos", las columnas "Rebaja" y "Aumento" del Excel (0 cuando no aplica) y los textos de `venta_con_aumento` y `ajuste_cambiado`.

- [x] **T15.07 — E2E, cierre de calidad y guía de verificación manual**
  - Requisitos: todos los de la fase
  - Archivos: `e2e/aumentos.spec.ts`, `specs/verificacion-aumentos.md`
  - Terminado cuando:
    - pasa el E2E de §20.6 en móvil y escritorio, y apaga el ajuste al final aunque falle;
    - pasan `npm run verificar`, `supabase test db`, `npm run build` y la suite completa de Playwright, sin capturas;
    - la guía trae los pasos para verificar a mano: prender y apagar el ajuste, cobrar por encima, el tope del doble, apagar con un carrito abierto, tablero, Excel y auditoría.
