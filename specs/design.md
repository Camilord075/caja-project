# Diseño — App de Ventas y Cuadre de Caja (PWA)

> Fase 2 de Spec-Driven Development. Estado: **borrador para revisión**.
> Cada decisión indica entre corchetes los requisitos que cubre, por ejemplo **[TURNO-04]**.
> Las preguntas abiertas P3, P5 a P14 de `requirements.md` se diseñan con su suposición por defecto.

---

## 1. Arquitectura

```
 Celular / tablet (PWA instalada)
 ┌────────────────────────────────────────────┐
 │ web: React 18 + Vite + TS · TanStack Query │──── estáticos ◄── Cloudflare Pages
 │ Service worker (vite-plugin-pwa)           │
 └──────┬──────────────────────────┬──────────┘
        │ HTTPS JSON               │ GET fotos públicas (CDN, caché)
        │ Authorization: Bearer    │ [única excepción, NFR-11.2]
        ▼                          │
 ┌───────────────────────────────┐ │
 │ api: microservicio "caja-api" │ │
 │ Cloudflare Worker + Hono      │ │
 │ ├ CORS, validación (zod)      │ │
 │ ├ traducción de errores       │ │
 │ ├ JWT del usuario ──────────┐ │ │
 │ └ service_role (solo        │ │ │
 │   usuarios y cambio de clave)│ │ │
 └─────────────────────────────┼─┘ │
                               ▼   ▼
 ┌─────────────────────────────────────────────┐
 │ Supabase (Free)                             │
 │ ├ Auth (GoTrue): login, refresh, bans       │
 │ ├ PostgREST ─► Postgres: tablas, RLS,       │
 │ │   funciones RPC security definer,         │
 │ │   triggers de auditoría                   │
 │ └ Storage: productos (público), recibos     │
 └─────────────────────────────────────────────┘
```

Ya no se usan Supabase Edge Functions: `admin-usuarios` y `cambiar-clave` pasan a ser rutas del microservicio. Así hay un solo backend que desplegar y probar.

### 1.1 Principios

| # | Decisión | Requisitos |
| --- | --- | --- |
| A0 | **Un solo punto de entrada.** El frontend solo habla con `caja-api` (`/v1`). No tiene `supabase-js` ni llaves de Supabase. La única excepción es la descarga de fotos públicas de productos desde el CDN de Storage, con URLs que entrega la API. | NFR-11, NFR-06 |
| A1 | **Toda escritura de caja pasa por funciones SQL.** El rol `authenticated` no tiene `insert/update/delete` sobre `turnos`, `ventas`, `venta_items`, `pagos`, `movimientos`, `auditoria` ni `perfiles`. Las funciones `security definer` validan rol, `activo`, propiedad y estado, y son transaccionales. | NFR-01, VENTA-04, AUD-01 |
| A2 | **Doble defensa.** La API reenvía a PostgREST el JWT del usuario, así `auth.uid()` y RLS siguen aplicando: un error en la API no puede saltarse los permisos. La API no usa `service_role` para operaciones de caja. | NFR-11.3, NFR-11.4 |
| A3 | **API delgada y sin estado.** Valida la forma de la petición, llama a la función SQL o al `select`, traduce errores y arma la respuesta. No duplica reglas de negocio que ya están en SQL. | NFR-11.7 |
| A4 | **Usuarios** se gestionan en rutas `/v1/usuarios` que usan `service_role` solo después de verificar que el llamador es superadmin activo. Las reglas críticas (último superadmin, turno abierto) viven en triggers, así se cumplen aunque alguien use el panel de Supabase. | USR-01..06 |
| A5 | **El rol se lee de `perfiles` en cada solicitud** (no de claims del JWT), así un cambio de rol o una desactivación aplica en la siguiente operación. | USR-02.1, AUTH-03.2 |
| A6 | **Hora del servidor y zona `America/Bogota`.** Colombia no tiene horario de verano: el desfase es fijo en `-05:00`. | NFR-07.2, REP-02.3 |
| A7 | **Errores con código.** SQL lanza `raise exception '<CODIGO>'`; la API lo convierte en `{ codigo, mensaje }` con el estado HTTP del catálogo compartido (sección 9). | NFR-04, NFR-11.6 |
| A8 | **Nada pesado en el Worker.** El plan gratis da 10 ms de CPU por petición, así que el Excel se sigue generando en el navegador: la API solo entrega filas paginadas. | NFR-03, REP-04 |
| A9 | **Tokens Bearer, no cookies.** Front y API están en dominios distintos (`*.pages.dev`, `*.workers.dev`), y Safari en iOS bloquea las cookies de terceros. El access token vive en memoria y el refresh token en `localStorage`, con el mismo nivel de riesgo que `supabase-js` por defecto. | AUTH-06 |

### 1.2 Repositorio (npm workspaces)

```
/              package.json (workspaces: web, api, shared), tsconfig.base.json
/shared        Tipos, esquemas zod, catálogo de errores y funciones puras compartidas
/api           Microservicio caja-api (Cloudflare Worker)
/web           PWA (React)
/supabase      Migraciones, pruebas pgTAP y semilla
/e2e           Playwright
/scripts       crear-superadmin.mjs
/specs         Requisitos, diseño, tareas
```

### 1.3 Dependencias

| Paquete | Dónde | Uso | Justificación |
| --- | --- | --- | --- |
| `react@18`, `react-dom@18`, `react-router` v7, `@tanstack/react-query` | web | UI, ruteo, datos | Stack |
| `vite`, `@vitejs/plugin-react`, `vite-plugin-pwa`, `tailwindcss` v4, `@tailwindcss/vite` | web | Build y estilos | Stack |
| `exceljs` | web | Exportar (con `import()` dinámico) | Stack **[NFR-08.2]** |
| `@supabase/supabase-js` | **api** | Cliente de Auth, PostgREST y Storage | Stack (pasa del frontend a la API) |
| `hono` | api | Ruteo HTTP, CORS y middleware en Workers | **Justificada:** micro-framework estándar en Workers, unos 14 KB y sin dependencias |
| `wrangler` (dev) | api | Desarrollo local y despliegue del Worker | **Justificada:** CLI oficial de Cloudflare |
| `zod` | shared | Esquemas de validación compartidos entre los formularios y la API | **Justificada:** una sola definición de reglas para los dos lados **[NFR-11.7]** |
| `typescript`, `vitest`, `jsdom`, `@testing-library/*`, `@playwright/test` | todos | Pruebas | Stack |
| `@fontsource-variable/geist`, `@fontsource-variable/geist-mono` | web | Tipografía Geist y Geist Mono (cifras tabulares) | **Justificada:** fuentes autoalojadas en el bundle; sin CDN externo, funcionan sin conexión (se precargan en la PWA) y no cuestan nada **[NFR-02, §8.11]** |
| `@vite-pwa/assets-generator` (dev) | web | Iconos PWA | **Justificada:** evita producir los iconos a mano **[NFR-02.1]** |
| `eslint`, `typescript-eslint`, `eslint-plugin-react-hooks` (dev) | todos | Calidad | **Justificada:** sin costo en producción |
| `supabase` (dev, raíz) | raíz | CLI de Supabase vía `npx supabase` | Stack: es la distribución oficial de la CLI por npm, para no exigir instalación global |

**Versiones fijadas (noviembre de 2026):** React 18 obliga a usar `react-router@7`, porque la v8 exige React 19. Se usa `typescript@~6.0` porque `typescript-eslint` aún no soporta TypeScript 7. Vite 8 y Vitest 5.

---

## 2. Esquema SQL

Ruta: `supabase/migrations/`. Archivos en orden:

| Archivo | Contenido |
| --- | --- |
| `20261201000100_esquema.sql` | Extensiones, enums, tablas, índices, checks |
| `20261201000200_interno.sql` | Esquema `interno`, funciones auxiliares, auditoría |
| `20261201000300_triggers.sql` | Triggers de perfiles, productos y `auth.users` |
| `20261201000400_rls.sql` | Grants y políticas RLS |
| `20261201000510_turno_actual.sql` | `turno_actual` (la necesita `/v1/yo` desde la fase 1) |
| `20261201000520_turnos.sql` | `abrir_turno`, `cerrar_turno`, `resumen_turno`, `interno.recalcular_turno` |
| `20261201000530_ventas.sql` | `registrar_venta` |
| `20261201000540_movimientos.sql` | `registrar_movimiento`, `revisar_movimiento` |
| `20261201000550_anulaciones.sql` | `solicitar_anulacion`, `resolver_anulacion`, `anular_venta` |
| `20261201000600_pendientes.sql` | `contar_pendientes`, `bandeja_pendientes` |
| `20261201000610_tablero.sql` | `reporte_tablero` |
| `20261201000700_storage.sql` | Buckets y políticas de Storage |
| `20261201000800_admin_usuarios.sql` | Funciones solo para `service_role` |

### 2.1 Tipos

```sql
create type public.rol_usuario        as enum ('cajero', 'admin', 'superadmin');
create type public.estado_turno       as enum ('abierto', 'cerrado_pendiente', 'cerrado');
create type public.estado_venta       as enum ('activa', 'anulacion_solicitada', 'anulada');
create type public.metodo_pago        as enum ('efectivo', 'transferencia', 'datafono');
create type public.subtipo_transferencia as enum ('nequi', 'daviplata', 'bancolombia', 'otro');
create type public.tipo_movimiento    as enum ('ingreso', 'egreso');
create type public.estado_movimiento  as enum ('pendiente', 'aprobado', 'rechazado');
```

### 2.2 Tablas

Cambios frente al modelo del documento original:
- `productos.foto_url` pasa a llamarse **`foto_path`**, y `movimientos.soporte_url` pasa a **`soporte_path`**. Se guarda la ruta del objeto, no la URL. Así se puede borrar la foto vieja **[PROD-03.3]**, firmar URLs del bucket privado **[MOV-05]** y no depender del dominio (local o producción).
- Columnas nuevas:
  - `ventas.numero` **[VENTA-07]**
  - `ventas.clave_idempotencia` **[VENTA-06]**
  - `ventas.solicitada_en` **[REP-01.1]**
  - `ventas.motivo_anulacion` (motivo de la anulación directa) **[ANUL-02.3]**
  - `ventas.rechazada_por` y `ventas.rechazada_en` **[AUD-01]**
  - `movimientos.venta_devuelta_id` **[ANUL-03.2]**

```sql
create table public.perfiles (
  id                 uuid primary key references auth.users(id) on delete restrict,
  usuario            text not null unique check (usuario ~ '^[a-z0-9._-]{3,30}$'),
  nombre             text not null check (char_length(btrim(nombre)) between 1 and 80),
  rol                public.rol_usuario not null default 'cajero',
  activo             boolean not null default true,
  debe_cambiar_clave boolean not null default true,
  creado_en          timestamptz not null default now()
);

create table public.productos (
  id             uuid primary key default gen_random_uuid(),
  nombre         text not null check (char_length(btrim(nombre)) between 1 and 80),
  categoria      text not null check (char_length(btrim(categoria)) between 1 and 40),
  precio         bigint not null check (precio > 0),
  foto_path      text check (foto_path is null or foto_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$'),
  activo         boolean not null default true,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index productos_activo_categoria_idx on public.productos (activo, categoria);

create table public.turnos (
  id                uuid primary key default gen_random_uuid(),
  usuario_id        uuid not null references public.perfiles(id),
  abierto_en        timestamptz not null default now(),
  base              bigint not null check (base >= 0),
  cerrado_en        timestamptz,
  efectivo_contado  bigint check (efectivo_contado >= 0),
  efectivo_esperado bigint,
  diferencia        bigint,
  estado            public.estado_turno not null default 'abierto',
  constraint turnos_cierre_coherente check (
    (estado = 'abierto'  and cerrado_en is null and efectivo_contado is null
                         and efectivo_esperado is null and diferencia is null)
    or
    (estado <> 'abierto' and cerrado_en is not null and efectivo_contado is not null
                         and efectivo_esperado is not null
                         and diferencia = efectivo_contado - efectivo_esperado)
  )
);
-- TURNO-01.3: como máximo un turno abierto por usuario
create unique index turnos_un_abierto_por_usuario on public.turnos (usuario_id) where estado = 'abierto';
create index turnos_abierto_en_idx on public.turnos (abierto_en desc);

create table public.ventas (
  id                 uuid primary key default gen_random_uuid(),
  numero             bigint generated always as identity unique,
  clave_idempotencia uuid not null unique,
  turno_id           uuid not null references public.turnos(id),
  usuario_id         uuid not null references public.perfiles(id),
  creada_en          timestamptz not null default now(),
  total              bigint not null check (total > 0),
  estado             public.estado_venta not null default 'activa',
  motivo_solicitud   text check (motivo_solicitud is null or char_length(motivo_solicitud) between 3 and 200),
  solicitada_por     uuid references public.perfiles(id),
  solicitada_en      timestamptz,
  motivo_anulacion   text check (motivo_anulacion is null or char_length(motivo_anulacion) between 3 and 200),
  anulada_por        uuid references public.perfiles(id),
  anulada_en         timestamptz,
  motivo_rechazo     text check (motivo_rechazo is null or char_length(motivo_rechazo) between 3 and 200),
  rechazada_por      uuid references public.perfiles(id),
  rechazada_en       timestamptz,
  constraint ventas_solicitud_coherente check (
    estado <> 'anulacion_solicitada'
    or (motivo_solicitud is not null and solicitada_por is not null and solicitada_en is not null)
  ),
  constraint ventas_anulacion_coherente check (
    (estado = 'anulada') = (anulada_por is not null and anulada_en is not null)
  )
);
create index ventas_turno_idx     on public.ventas (turno_id);
create index ventas_creada_en_idx on public.ventas (creada_en);
create index ventas_solicitadas_idx on public.ventas (solicitada_en) where estado = 'anulacion_solicitada';
create index ventas_solicitada_por_idx on public.ventas (solicitada_por) where solicitada_por is not null;

create table public.venta_items (
  id              uuid primary key default gen_random_uuid(),
  venta_id        uuid not null references public.ventas(id),
  producto_id     uuid not null references public.productos(id),
  nombre_producto text not null,
  cantidad        integer not null check (cantidad between 1 and 999),
  precio_unitario bigint not null check (precio_unitario > 0),
  subtotal        bigint not null,
  constraint venta_items_subtotal check (subtotal = cantidad * precio_unitario),
  constraint venta_items_producto_unico unique (venta_id, producto_id)
  -- Cambiado por 20261201000900_rebajas.sql (§14): + precio_lista, unique (venta_id, producto_id, precio_unitario)
);
create index venta_items_producto_idx on public.venta_items (producto_id);

create table public.pagos (
  id         uuid primary key default gen_random_uuid(),
  venta_id   uuid not null references public.ventas(id),
  metodo     public.metodo_pago not null,
  subtipo    public.subtipo_transferencia,
  monto      bigint not null check (monto > 0),
  referencia text check (referencia is null or char_length(referencia) <= 50),
  constraint pagos_subtipo_coherente check ((metodo = 'transferencia') = (subtipo is not null)),
  -- VENTA-03.1: un pago por método/subtipo en cada venta (subtipo nulo cuenta como igual)
  constraint pagos_metodo_unico unique nulls not distinct (venta_id, metodo, subtipo)
);
create index pagos_venta_idx on public.pagos (venta_id);

create table public.movimientos (
  id                uuid primary key default gen_random_uuid(),
  turno_id          uuid not null references public.turnos(id),
  tipo              public.tipo_movimiento not null,
  concepto          text not null check (char_length(btrim(concepto)) between 3 and 120),
  monto             bigint not null check (monto > 0),
  metodo            public.metodo_pago not null,
  soporte_path      text check (soporte_path is null or soporte_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$'),
  estado            public.estado_movimiento not null,
  registrado_por    uuid not null references public.perfiles(id),
  revisado_por      uuid references public.perfiles(id),
  revisado_en       timestamptz,
  motivo_rechazo    text check (motivo_rechazo is null or char_length(motivo_rechazo) between 3 and 200),
  venta_devuelta_id uuid references public.ventas(id),
  creado_en         timestamptz not null default now(),
  constraint movimientos_ingreso_aprobado check (tipo = 'egreso' or estado = 'aprobado'),
  constraint movimientos_devolucion_es_egreso check (venta_devuelta_id is null or tipo = 'egreso'),
  constraint movimientos_revision_coherente check (
    (estado = 'pendiente') = (revisado_por is null and revisado_en is null)
  ),
  constraint movimientos_rechazo_con_motivo check ((estado = 'rechazado') = (motivo_rechazo is not null))
);
create index movimientos_turno_idx      on public.movimientos (turno_id);
create index movimientos_pendientes_idx on public.movimientos (creado_en) where estado = 'pendiente';
create index movimientos_registrado_idx on public.movimientos (registrado_por, creado_en desc);
create index movimientos_devolucion_idx on public.movimientos (venta_devuelta_id) where venta_devuelta_id is not null;

create table public.auditoria (
  id         uuid primary key default gen_random_uuid(),
  usuario_id uuid references public.perfiles(id),  -- null = sistema/semilla
  accion     text not null,
  entidad    text not null,
  entidad_id uuid,
  detalle    jsonb not null default '{}'::jsonb,
  creado_en  timestamptz not null default now()
);
create index auditoria_creado_en_idx on public.auditoria (creado_en desc);
create index auditoria_entidad_idx   on public.auditoria (entidad, entidad_id);
```

**Invariantes** que garantizan las funciones (y se prueban en pgTAP):
- I1: un movimiento `pendiente` o una venta en `anulacion_solicitada` solo existen en turnos `abierto` o `cerrado_pendiente`.
- I2: en un turno `cerrado` no hay pendientes, y sus filas no cambian más **[TURNO-05.5]**.
- I3: en todo turno cerrado, `efectivo_esperado = interno.calcular_esperado(id)` después de cada operación.

### 2.3 Acciones de auditoría

| `accion` | `entidad` | `detalle` | Origen |
| --- | --- | --- | --- |
| `producto_creado` | producto | campos | trigger productos |
| `producto_actualizado` | producto | `{antes:{…}, despues:{…}}` solo campos cambiados | trigger productos |
| `precio_cambiado` | producto | `{antes, despues}` | trigger productos (además de la anterior) |
| `usuario_creado` | perfil | usuario, nombre, rol | trigger perfiles |
| `usuario_actualizado` | perfil | campos cambiados (rol, activo, nombre, debe_cambiar_clave) | trigger perfiles |
| `clave_restablecida` | perfil | `{}` | `admin_restablecer_clave` |
| `clave_cambiada` | perfil | `{}` | `cambiar-clave` |
| `egreso_autoaprobado`, `ingreso_registrado` | movimiento | monto, concepto, método | `registrar_movimiento` |
| `egreso_aprobado`, `egreso_rechazado` | movimiento | monto, motivo | `revisar_movimiento` |
| `anulacion_solicitada`, `anulacion_aprobada`, `anulacion_rechazada`, `venta_anulada` | venta | número, total, motivo | funciones de anulación |
| `venta_con_rebaja` | venta | `{numero, turno_id, lineas:[{producto_id, nombre, cantidad, precio_lista, precio_unitario, porcentaje}]}` | `registrar_venta` (§14) |
| `turno_recalculado` | turno | `{esperado_antes, esperado_despues, diferencia_antes, diferencia_despues, estado}` | `interno.recalcular_turno` |

---

## 3. Esquema `interno` y funciones auxiliares

El esquema `interno` no lo expone PostgREST (solo `public` está en `db.schemas`). `authenticated` tiene `usage` y `execute` únicamente sobre las funciones que usan las políticas RLS.

| Función | Tipo | Descripción |
| --- | --- | --- |
| `interno.perfil_activo() returns boolean` | `stable security definer` | `exists(select 1 from perfiles where id = auth.uid() and activo)` |
| `interno.es_admin() returns boolean` | `stable security definer` | activo y rol en (`admin`, `superadmin`) |
| `interno.usuario_operativo() returns public.perfiles` | `security definer`, sin permiso para clientes | Carga el perfil de `auth.uid()`. Lanza `NO_AUTENTICADO` si no hay sesión, `USUARIO_INACTIVO` si `activo=false` y `CLAVE_PENDIENTE` si `debe_cambiar_clave` **[AUTH-02.4, AUTH-03.2]** |
| `interno.exigir_admin(p public.perfiles)` | idem | Lanza `SIN_PERMISO` si el rol es `cajero` |
| `interno.auditar(p_accion, p_entidad, p_entidad_id, p_detalle)` | idem | Inserta en `auditoria`. Actor: `coalesce(auth.uid(), nullif(current_setting('app.actor', true), '')::uuid)` |
| `interno.calcular_esperado(p_turno_id uuid) returns bigint` | `stable` | Fórmula TURNO-04 (abajo) |
| `interno.tiene_pendientes(p_turno_id uuid) returns boolean` | `stable` | Hay egresos `pendiente` o ventas `anulacion_solicitada` |
| `interno.recalcular_turno(p_turno_id uuid)` | sin permiso para clientes | Ver 5.10 |
| `interno.rango_bogota(p_desde date, p_hasta date) returns tstzrange` | `immutable` | `[p_desde 00:00 Bogotá, p_hasta+1 00:00 Bogotá)`. Lanza `RANGO_INVALIDO` si `desde > hasta` o el rango pasa de 93 días |

Fórmula del esperado **[TURNO-04]**:

```sql
create function interno.calcular_esperado(p_turno_id uuid) returns bigint
language sql stable set search_path = '' as $$
  select t.base
    + coalesce((select sum(p.monto) from public.pagos p
                join public.ventas v on v.id = p.venta_id
                where v.turno_id = t.id and v.estado <> 'anulada' and p.metodo = 'efectivo'), 0)
    + coalesce((select sum(m.monto) from public.movimientos m
                where m.turno_id = t.id and m.tipo = 'ingreso'
                  and m.estado = 'aprobado' and m.metodo = 'efectivo'), 0)
    - coalesce((select sum(m.monto) from public.movimientos m
                where m.turno_id = t.id and m.tipo = 'egreso'
                  and m.estado in ('pendiente', 'aprobado') and m.metodo = 'efectivo'), 0)
  from public.turnos t where t.id = p_turno_id
$$;
```

Todas las funciones `security definer` llevan `set search_path = ''` y nombres totalmente calificados.

---

## 4. Triggers

| Trigger | Tabla y momento | Lógica | Requisitos |
| --- | --- | --- | --- |
| `auth_usuario_crea_perfil` | `auth.users` after insert, **constraint trigger `deferrable initially deferred`** (GoTrue escribe `app_metadata` en un update posterior de la misma transacción, así que la fila se relee al confirmar; verificado en T1.08) | Crea `perfiles` con `raw_app_meta_data->>'usuario'`, `'nombre'`, `'rol'` y `app.actor = raw_app_meta_data->>'creado_por'`. Si falta `usuario`, **lanza un error y la creación del usuario en Auth se revierte**: no puede existir un usuario de Auth sin perfil. Se usa `app_metadata` porque solo la llave de servicio puede escribirlo. | USR-01.1, USR-01.5 |
| `perfiles_guardas` | `perfiles` before update | (1) Prohíbe cambiar `id` y `usuario` → `USUARIO_INMUTABLE`. (2) Si `OLD.activo and not NEW.activo` y existe un turno abierto del usuario → `TURNO_ABIERTO`. (3) Si OLD era superadmin activo y NEW deja de serlo (rol o activo): toma `pg_advisory_xact_lock(hashtext('superadmins'))` y cuenta los demás superadmins activos; si son 0 → `ULTIMO_SUPERADMIN`. | USR-02.5, USR-02.7, USR-03 |
| `perfiles_auditoria` | `perfiles` after insert/update | `usuario_creado` / `usuario_actualizado` con los campos cambiados | AUD-01 |
| `productos_actualizado_en` | `productos` before update | `NEW.actualizado_en = now()` | PROD-01.1 |
| `productos_auditoria` | `productos` after insert/update | `producto_creado` / `producto_actualizado`; además `precio_cambiado` si cambió el precio | PROD-01.3/4, AUD-01 |
| `auditoria_inmutable` | `auditoria` before update/delete | Lanza `AUDITORIA_INMUTABLE` (también aplica a `service_role`) | AUD-02.1 |

**Carrera abrir turno / desactivar:** `abrir_turno` toma `select … from perfiles where id = auth.uid() for share`. La desactivación toma un bloqueo de fila, así que las dos operaciones se ejecutan una después de la otra y la regla (2) siempre ve el turno **[USR-02.7]**.

---

## 5. Funciones RPC (esquema `public`)

Convenciones:
- `security definer`, `set search_path = ''`, `language plpgsql`.
- `revoke execute … from public, anon`; `grant execute … to authenticated`. Además: `alter default privileges in schema public revoke execute on functions from public, anon;`
- Lo primero que hacen es `v_yo := interno.usuario_operativo();`.
- **Orden de bloqueos** (evita interbloqueos): primero el turno, luego la venta o el movimiento.
- Los errores son `raise exception '<CODIGO>' using detail = '<json opcional>'`. El catálogo completo está en la sección 9.

### 5.1 `abrir_turno(p_base bigint) returns public.turnos` — [TURNO-01, TURNO-02]
1. `usuario_operativo()` y bloqueo `for share` de su perfil.
2. `p_base` nulo o `< 0` → `MONTO_INVALIDO`.
3. Inserta el turno. Si ocurre `unique_violation` en `turnos_un_abierto_por_usuario` → `TURNO_YA_ABIERTO`.

### 5.2 `turno_actual() returns public.turnos` — [TURNO-01.4, TURNO-07.1]
Devuelve el turno `abierto` del llamador o `null`. No exige `usuario_operativo` (solo sesión), para que la app pueda decidir a qué pantalla ir.

### 5.3 `registrar_venta(p_clave uuid, p_items jsonb, p_pagos jsonb) returns jsonb` — [VENTA-03, VENTA-04, VENTA-06, PROD-02.3]

Entrada:
```jsonc
p_items: [{ "producto_id": "uuid", "cantidad": 2, "precio": 3500 },                  // precio = precio establecido que vio el cliente
          { "producto_id": "uuid", "cantidad": 1, "precio": 3500, "rebaja": 3000 }]  // rebaja = precio unitario cobrado (§14)
p_pagos: [{ "metodo": "efectivo", "monto": 5000 },
          { "metodo": "transferencia", "subtipo": "nequi", "monto": 2000, "referencia": "M123" }]
```
Salida: `{ "venta_id": "uuid", "numero": 152, "total": 7000, "repetida": false }`

Validaciones, en orden:
1. `usuario_operativo()`.
2. **Idempotencia:** si existe una venta con `clave_idempotencia = p_clave` y `usuario_id = yo`, la devuelve con `repetida: true`. Si existe pero es de otro usuario → `CLAVE_INVALIDA`.
3. Turno abierto propio, bloqueado `for share` (el cierre usa `for update` y espera a que termine la venta) → si no hay, `SIN_TURNO`.
4. `p_items`: arreglo de 1 a 100 elementos, sin línea repetida (misma pareja `producto_id` + precio cobrado, §14), `cantidad` entera de 1 a 999 → `ITEMS_INVALIDOS`.
5. Por cada ítem: el producto existe y está `activo` → `PRODUCTO_INACTIVO` (detail `{producto_id, nombre}`); `precio` del cliente = `productos.precio` → `PRECIO_CAMBIO` (detail con la lista `{producto_id, precio_actual}`).
6. Rebajas: cada `rebaja` debe cumplir `interno.precio_minimo_rebaja(productos.precio) ≤ rebaja < productos.precio` → `REBAJA_INVALIDA` (§14). Se valida después de `PRECIO_CAMBIO`.
6b. `total = Σ cantidad × (rebaja ?? productos.precio)`, calculado en el servidor.
7. `p_pagos`: de 1 a 4 elementos; `monto` entero > 0; `subtipo` obligatorio solo para transferencia; `referencia` de hasta 50 caracteres → `PAGO_INVALIDO`. Método/subtipo repetido → `PAGO_DUPLICADO`.
8. `Σ montos = total` → si no, `PAGOS_NO_CUADRAN` (detail `{total, suma}`).
9. Inserta `ventas` → `venta_items` (nombre, `precio_lista` y `precio_unitario` copiados) → `pagos` → si hay líneas rebajadas, `interno.auditar('venta_con_rebaja', …)`.
10. Si un `unique_violation` en `clave_idempotencia` ocurre por un doble envío simultáneo, el bloque `exception` revierte la subtransacción y devuelve la venta existente.

Cualquier excepción revierte toda la llamada: no quedan datos a medias **[VENTA-04.4]**.

### 5.4 `cerrar_turno(p_turno_id uuid, p_contado bigint) returns jsonb` — [TURNO-03, TURNO-04, TURNO-05, TURNO-08]
1. `usuario_operativo()`; bloquea el turno `for update`.
2. No existe, o `usuario_id <> yo` (cualquier rol) → `TURNO_NO_PERMITIDO`. Estado distinto de `abierto` → `TURNO_NO_PERMITIDO`.
3. `p_contado` nulo o `< 0` → `MONTO_INVALIDO`.
4. `esperado := calcular_esperado()`; `diferencia := contado − esperado`; `estado := tiene_pendientes() ? 'cerrado_pendiente' : 'cerrado'`; `cerrado_en := now()`.
5. Devuelve `resumen_turno(p_turno_id)`.

### 5.5 `registrar_movimiento(p_tipo tipo_movimiento, p_concepto text, p_monto bigint, p_metodo metodo_pago, p_soporte_path text default null, p_venta_devuelta_id uuid default null) returns public.movimientos` — [MOV-01, MOV-02, MOV-04, ANUL-03.2]
1. `usuario_operativo()`; turno abierto **propio**, `for share` → `SIN_TURNO` **[MOV-04.3, MOV-04.4]**.
2. `p_tipo = 'ingreso'` y rol cajero → `SIN_PERMISO`.
3. Concepto de 3 a 120 caracteres → `CONCEPTO_INVALIDO`; monto > 0 → `MONTO_INVALIDO`.
4. `p_soporte_path` debe empezar por `auth.uid()::text || '/'` y el objeto debe existir en `storage.objects` (bucket `recibos`) → `SOPORTE_INVALIDO`.
5. Devolución (`p_venta_devuelta_id` no nulo): solo para egresos. La venta existe; su turno está `cerrado` (si no → `DEVOLUCION_NO_APLICA`, "usa la anulación"); la venta no está `anulada`; un cajero solo devuelve ventas propias **[P3]** → `SIN_PERMISO`; `Σ devoluciones no rechazadas + p_monto ≤ venta.total` → `DEVOLUCION_EXCEDE` **[P5]**.
6. Estado: cajero y egreso → `pendiente`. Admin o superadmin → `aprobado`, con `revisado_por = yo` y `revisado_en = now()`, y se audita (`egreso_autoaprobado` / `ingreso_registrado`).

### 5.6 `revisar_movimiento(p_movimiento_id uuid, p_aprobar boolean, p_motivo text default null) returns public.movimientos` — [MOV-03, TURNO-05.3]
1. `usuario_operativo()` + `exigir_admin()`.
2. Lee el `turno_id` del movimiento (sin bloqueo); bloquea el turno `for update` y luego el movimiento `for update`. Si no existe → `NO_ENCONTRADO`.
3. `estado <> 'pendiente'` → `YA_REVISADO`.
4. Rechazo sin motivo válido (3 a 200 caracteres) → `MOTIVO_REQUERIDO`.
5. Actualiza el estado, `revisado_por`, `revisado_en` y `motivo_rechazo`; audita.
6. Si el turno está `cerrado_pendiente` → `interno.recalcular_turno()`.

### 5.7 `solicitar_anulacion(p_venta_id uuid, p_motivo text) returns public.ventas` — [ANUL-01, ANUL-02.1, ANUL-02.2, ANUL-03.1]
1. `usuario_operativo()`; bloquea el turno de la venta y luego la venta.
2. Cajero y `venta.usuario_id <> yo` → `SIN_PERMISO` **[P3]**.
3. Turno `cerrado` → `TURNO_CERRADO`. Venta distinta de `activa` → `ESTADO_INVALIDO`.
4. Motivo de 3 a 200 caracteres → `MOTIVO_REQUERIDO`.
5. `estado='anulacion_solicitada'`, motivo, `solicitada_por`, `solicitada_en`; limpia `motivo_rechazo`, `rechazada_por` y `rechazada_en`; audita.

### 5.8 `resolver_anulacion(p_venta_id uuid, p_aprobar boolean, p_motivo_rechazo text default null) returns public.ventas` — [ANUL-01, ANUL-02.3, ANUL-02.4, TURNO-05.3]
1. `usuario_operativo()` + `exigir_admin()`; bloquea el turno y luego la venta.
2. Estado distinto de `anulacion_solicitada` → `YA_REVISADO`.
3. Aprobar: `anulada`, `anulada_por`, `anulada_en`. Rechazar: exige motivo (`MOTIVO_REQUERIDO`) → `activa` con `motivo_rechazo`, `rechazada_por` y `rechazada_en`; se conservan `motivo_solicitud` y `solicitada_por`.
4. Audita; si el turno está `cerrado_pendiente` → `recalcular_turno()`.

### 5.9 `anular_venta(p_venta_id uuid, p_motivo text) returns public.ventas` — [ANUL-02.3, ANUL-03, ANUL-04]
1. `usuario_operativo()` + `exigir_admin()`; bloquea el turno y luego la venta.
2. Turno `cerrado` → `TURNO_CERRADO`. Estado `anulacion_solicitada` → `ESTADO_INVALIDO` (se resuelve desde Pendientes). Estado `anulada` → `ESTADO_INVALIDO`.
3. Motivo → `MOTIVO_REQUERIDO`. Pasa a `anulada` con `motivo_anulacion`; audita `venta_anulada`.
4. Si el turno está `cerrado_pendiente` → `recalcular_turno()`.

### 5.10 `interno.recalcular_turno(p_turno_id uuid)` — [TURNO-05.3, TURNO-05.4, TURNO-05.6]
La llaman solo otras funciones, nunca un cliente (por eso no está en `public`, a diferencia de la lista original). Supone que el turno ya está bloqueado.
1. Si el estado es distinto de `cerrado_pendiente`, no hace nada.
2. `esperado := calcular_esperado()`; `diferencia := efectivo_contado − esperado`.
3. Si `not tiene_pendientes()` → estado `cerrado`.
4. Audita `turno_recalculado` con los valores de antes y después.

### 5.11 `resumen_turno(p_turno_id uuid) returns jsonb` — [TURNO-03.1, TURNO-03.3, TURNO-06, REP-05.1]
- Permiso: dueño del turno o admin → si no, `TURNO_NO_PERMITIDO`.
- **Vista limitada** (llamador no admin y turno `abierto`): `{ id, estado, abierto_en, base, num_ventas, total_general }`. `total_general` = suma de `ventas.total` no anuladas.
- **Vista completa** (en los demás casos):

```jsonc
{
  "id": "…", "estado": "cerrado", "usuario": { "id": "…", "nombre": "María" },
  "abierto_en": "…", "cerrado_en": "…", "base": 100000,
  "ventas": { "num": 42, "total": 850000, "anuladas_num": 1, "anuladas_valor": 12000 },
  "por_metodo": {
    "efectivo": 500000, "datafono": 150000,
    "transferencia": { "total": 200000, "nequi": 120000, "daviplata": 50000, "bancolombia": 30000, "otro": 0 }
  },
  "ingresos_efectivo": 0, "ingresos_otros": 0,
  "egresos_efectivo": { "aprobados": 30000, "pendientes": 10000, "rechazados": 5000 },
  "egresos_otros": 0,
  "esperado": 560000,            // guardado si el turno está cerrado; calculado en vivo si está abierto
  "contado": 558000, "diferencia": -2000,
  "pendientes": { "egresos": 1, "anulaciones": 0 }
}
```

### 5.12 Reportes (`20261201000600_reportes.sql`) — solo admin (`exigir_admin`)

| Función | Salida | Requisitos |
| --- | --- | --- |
| `contar_pendientes() returns integer` | egresos pendientes + ventas `anulacion_solicitada` | REP-01.2 |
| `bandeja_pendientes() returns table(tipo text, id uuid, turno_id uuid, turno_estado estado_turno, usuario_nombre text, monto bigint, texto text, metodo metodo_pago, numero_venta bigint, soporte_path text, creado_en timestamptz)` | Unión ordenada por `creado_en asc` (para anulaciones, `solicitada_en`) | REP-01.1 |
| `reporte_tablero(p_desde date, p_hasta date) returns jsonb` | `{ ventas:{num,total,ticket_promedio,anuladas_num,anuladas_valor}, por_metodo:[{metodo,subtipo,total}], por_usuario:[{usuario_id,nombre,num,total}], por_producto:[{producto_id,nombre,cantidad,total}], egresos:{aprobados,pendientes,rechazados (num y valor)}, ingresos:{num,valor} }`. Ventas no anuladas, filtradas por `creada_en ∈ rango_bogota()`. `ticket_promedio = round(total/num)` | REP-02 |

El historial de turnos, el detalle de un turno, la auditoría y la exportación usan `select` directo con RLS de admin y paginación (`range`), porque PostgREST ya filtra y pagina **[REP-03, REP-04, AUD-03, NFR-03.3]**.

### 5.13 Solo `service_role` (`20261201000800_admin_usuarios.sql`) — [USR-02, AUD-01]
`revoke execute from public, anon, authenticated; grant execute to service_role`. Cada función recibe `p_actor uuid` (el superadmin que verificó la API, sección 7.4), hace `set_config('app.actor', p_actor::text, true)` y actualiza `perfiles`. Los triggers aplican USR-03 y TURNO_ABIERTO, y auditan.

| Función | Efecto |
| --- | --- |
| `admin_actualizar_perfil(p_actor uuid, p_id uuid, p_nombre text default null, p_rol rol_usuario default null, p_activo boolean default null)` | Actualiza los campos no nulos |
| `admin_marcar_clave(p_actor uuid, p_id uuid, p_debe_cambiar boolean, p_accion text)` | Pone `debe_cambiar_clave` y audita `clave_restablecida` o `clave_cambiada` |

---

## 6. Políticas RLS y permisos

Base: RLS activado en todas las tablas de `public`; `revoke all on all tables in schema public from anon, authenticated;` y luego solo los `grant` de abajo. `anon` no recibe nada **[NFR-01]**.

En las políticas, `ACT` = `(select interno.perfil_activo())` y `ADM` = `(select interno.es_admin())`. El `select` envolvente hace que Postgres evalúe la función una vez por consulta y no una vez por fila.

| Tabla | Grant a `authenticated` | Política `select` | Políticas de escritura | Requisitos |
| --- | --- | --- | --- | --- |
| `perfiles` | `select` | `id = auth.uid() or ADM`. El dueño puede leer su propio perfil aunque esté inactivo, para que la app muestre el aviso | ninguna (no hay grant) | AUTH-03, NFR-01.4, USR-04 |
| `productos` | `select, insert, update` | `ACT and (activo or ADM)` | `insert with check (ADM)`; `update using (ADM) with check (ADM)`; sin `delete` | PROD-01.5, PROD-02 |
| `turnos` | `select` | `ACT and (usuario_id = auth.uid() or ADM)` | ninguna | NFR-01, REP-05.3 |
| `ventas` | `select` | `ACT and (usuario_id = auth.uid() or ADM)` | ninguna | NFR-01, ANUL-04.2 |
| `venta_items` | `select` | `exists (select 1 from public.ventas v where v.id = venta_id)` (hereda la RLS de ventas) | ninguna | REP-05 |
| `pagos` | `select` | `ADM`. El cajero no lee pagos: así no puede sumar el efectivo durante el turno, y ve los totales por método solo en `resumen_turno` después del cierre | ninguna | TURNO-03.1 |
| `movimientos` | `select` | `ACT and (registrado_por = auth.uid() or ADM)` | ninguna | REP-05, NFR-01 |
| `auditoria` | `select` | `ADM` | ninguna; trigger de inmutabilidad | AUD-02 |

### 6.1 Storage (`20261201000700_storage.sql`) — [PROD-03, MOV-01.3, MOV-05, NFR-03]

Los buckets se crean por migración (`insert into storage.buckets … on conflict do nothing`), así existen igual en local y en producción.

| Bucket | Público | Límite | Tipos | Ruta |
| --- | --- | --- | --- | --- |
| `productos` | sí | 1 MiB | `image/webp`, `image/jpeg` | `<producto_id>/<uuid>.webp` |
| `recibos` | no | 1 MiB | `image/webp`, `image/jpeg` | `<usuario_id>/<uuid>.webp` |

Políticas sobre `storage.objects`:
- `productos`: descarga pública por la URL del bucket (no pasa por RLS); `select` (listar metadatos), `insert`, `update` y `delete` sobre `storage.objects` solo para `ADM`.
- `recibos`:
  - `insert` si `ACT and (storage.foldername(name))[1] = auth.uid()::text`.
  - `select` si `ACT and ((storage.foldername(name))[1] = auth.uid()::text or ADM)`.
  - Sin `update` ni `delete`: los recibos no se borran.
- URLs firmadas de recibos: `createSignedUrl(path, 600)` (10 minutos) **[MOV-05.1]**.
- Las fotos de productos se suben con `cacheControl: '31536000'`. El nombre es único en cada subida, así la caché nunca queda desactualizada **[NFR-03.2]**.

**Orfandad aceptada:** si se sube un recibo y luego falla `registrar_movimiento`, queda un archivo huérfano de unos 100 KB. Es un riesgo menor y no se borra, porque los recibos son inmutables.

---

## 7. Microservicio `caja-api` (Cloudflare Worker) — [NFR-11]

### 7.1 Estructura

```
api/
  wrangler.toml
  .dev.vars.example          SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
  src/
    index.ts                 new Hono<{ Bindings; Variables }>(): CORS, logger, rutas, onError, notFound
    env.ts                   type Bindings = { SUPABASE_URL; SUPABASE_ANON_KEY; SUPABASE_SERVICE_ROLE_KEY; ORIGENES_PERMITIDOS }
    middleware/
      cors.ts                Solo los orígenes de ORIGENES_PERMITIDOS; cabeceras Authorization y Content-Type
      autenticacion.ts       Extrae el Bearer → c.var.token y c.var.db (cliente con el JWT del usuario)
      rol.ts                 requiereRol('admin' | 'superadmin'): lee el perfil y aplica 403
      registro.ts            Log estructurado: método, ruta, estado, ms. Sin cuerpos ni cabeceras [NFR-11.8]
    lib/
      supabase.ts            clienteUsuario(env, token), clienteAnon(env), clienteServicio(env)
      errores.ts             ErrorApi; desdePostgrest(err), desdeAuth(err) → ErrorApi
      validar.ts             validar(schema, datos) → datos tipados | ErrorApi VALIDACION
      paginacion.ts          ?pagina=n → range(desde, hasta); cabecera X-Total-Count
      imagenes.ts            Valida tipo (image/webp | image/jpeg) y tamaño (≤ 1 MiB) del cuerpo
    rutas/
      auth.ts  turnos.ts  ventas.ts  movimientos.ts  productos.ts
      reportes.ts  usuarios.ts  salud.ts
  test/                      Pruebas Vitest (sección 11.2)
```

**Clientes de Supabase** (se crean por petición, con `auth: { persistSession: false, autoRefreshToken: false }`):

| Cliente | Llave | Uso |
| --- | --- | --- |
| `clienteUsuario(token)` | anon + `Authorization: Bearer <JWT del usuario>` | Todas las RPC, los `select` y Storage. RLS y `auth.uid()` aplican **[A2]** |
| `clienteAnon()` | anon | `signInWithPassword` y `refreshSession` |
| `clienteServicio()` | service_role | Solo en `rutas/usuarios.ts` y `POST /v1/auth/cambiar-clave`, después de verificar al llamador **[NFR-11.4]** |

**Verificación del JWT:** la API no decodifica el token por su cuenta. PostgREST y Storage lo validan en cada llamada; si está vencido o es inválido, la API responde `401 TOKEN_EXPIRADO` o `401 NO_AUTENTICADO`. `/yo` y `requiereRol` leen el `sub` del payload del JWT **sin verificar la firma** (`lib/jwt.ts`), para ahorrar un viaje a Auth. Es seguro porque la consulta siguiente usa `clienteUsuario` con ese mismo token, y PostgREST rechaza un token falso o vencido. Las rutas que usan `clienteServicio` (usuarios, cambiar clave, salir) **sí** verifican con `clienteAnon().auth.getUser(token)` antes de usar la llave de servicio.

**`requiereRol(min)`:** consulta `perfiles` con `clienteUsuario` (1 consulta). Responde `403 USUARIO_INACTIVO`, `403 CLAVE_PENDIENTE` o `403 SIN_PERMISO`. Solo se usa en rutas de admin o superadmin. Las rutas de caja no lo necesitan, porque las funciones SQL ya validan; así se ahorra una consulta en cada venta **[A3]**.

### 7.2 Contrato HTTP

- Base: `https://caja-api.<cuenta>.workers.dev/v1`. JSON en UTF-8.
- Éxito: el recurso directamente, con `200` o `201`.
- Error: `{ "codigo": "PAGOS_NO_CUADRAN", "mensaje": "Los pagos no suman el total de la venta.", "detalle": { … } }` con el estado HTTP del catálogo (sección 9).
- Listas: `?pagina=1` (50 por página) y cabecera `X-Total-Count` **[NFR-03.3]**.
- Fechas: `?desde=AAAA-MM-DD&hasta=AAAA-MM-DD`, interpretadas en Bogotá.
- Columna **Rol**: `S` = sesión válida (lo valida SQL), `A` = `requiereRol('admin')`, `SA` = superadmin verificado.

| Método y ruta | Rol | Cuerpo / consulta | Hace | Requisitos |
| --- | --- | --- | --- | --- |
| `GET /v1/salud` | — | — | `{ ok: true }` | — |
| **Autenticación** | | | | |
| `POST /v1/auth/login` | — | `{ usuario, clave }` | `normalizarUsuario` → `signInWithPassword(usuarioACorreo)`. Lee el perfil con el token nuevo; si `activo=false` → cierra esa sesión y responde `403 USUARIO_INACTIVO`. Responde `{ access_token, refresh_token, expira_en, perfil }` | AUTH-01, AUTH-03.1 |
| `POST /v1/auth/refrescar` | — | `{ refresh_token }` | `refreshSession`. Si falla → `401 SESION_EXPIRADA` (también cuando el usuario está baneado) | AUTH-06, AUTH-03.4 |
| `POST /v1/auth/salir` | S | — | `clienteServicio().auth.admin.signOut(token)` revoca el refresh token | AUTH-05 |
| `POST /v1/auth/cambiar-clave` | S | `{ actual, nueva }` | 7.3 | AUTH-02 |
| `GET /v1/yo` | S | — | `{ perfil, turno_actual }` (perfil por RLS + `rpc turno_actual`) | AUTH-04, TURNO-01.4 |
| **Turnos** | | | | |
| `POST /v1/turnos` | S | `{ base }` | `rpc abrir_turno` → `201` | TURNO-01, TURNO-02 |
| `POST /v1/turnos/:id/cerrar` | S | `{ contado }` | `rpc cerrar_turno` → resumen completo | TURNO-03..05, TURNO-08 |
| `GET /v1/turnos/:id/resumen` | S | — | `rpc resumen_turno` (vista limitada o completa) | TURNO-03.1, TURNO-06 |
| `GET /v1/turnos/:id/ventas` | S | `pagina` | `select ventas` (RLS), más recientes primero | REP-05.1 |
| `GET /v1/turnos/:id/movimientos` | S | `pagina` | `select movimientos` (RLS) | REP-05.1 |
| `GET /v1/turnos` | A | `desde, hasta, usuario_id?, estado?, pagina` | `select turnos` + nombre del usuario | REP-03, TURNO-07.2 |
| **Productos** | | | | |
| `GET /v1/productos` | S | `todos=1?` (solo admin), `q?`, `categoria?` | Columnas mínimas + `foto_url` construida con la URL pública de Storage | VENTA-01, PROD-05 |
| `GET /v1/productos/categorias` | S | — | Categorías distintas | PROD-04 |
| `POST /v1/productos` | A | `{ id?, nombre, categoria, precio, activo }` | `insert` (RLS de admin) → `201` | PROD-01 |
| `PATCH /v1/productos/:id` | A | campos parciales | `update` (RLS de admin; triggers auditan) | PROD-01, PROD-02 |
| `PUT /v1/productos/:id/foto` | A | binario `image/webp` o `image/jpeg`, ≤ 1 MiB | Sube `productos/<id>/<uuid>.<ext>` → `update foto_path` → borra la foto anterior | PROD-03 |
| `DELETE /v1/productos/:id/foto` | A | — | `foto_path = null` y borra el archivo | PROD-03.3 |
| **Ventas y anulaciones** | | | | |
| `POST /v1/ventas` | S | `{ clave, items[], pagos[] }` | `rpc registrar_venta`. `201`, o `200` si `repetida` | VENTA-03..06 |
| `GET /v1/ventas/:id` | S | — | Venta + ítems (RLS); + pagos si es admin | REP-01.4 |
| `GET /v1/ventas?numero=N` | S | `numero` | Busca una venta por su número (RLS: el cajero solo encuentra las suyas). Lo usa el diálogo de devolución, que pide el número de la venta | ANUL-03.2 |
| `POST /v1/ventas/:id/solicitar-anulacion` | S | `{ motivo }` | `rpc solicitar_anulacion` | ANUL-02.1 |
| `POST /v1/ventas/:id/resolver-anulacion` | A | `{ aprobar, motivo_rechazo? }` | `rpc resolver_anulacion` | ANUL-02.3/4 |
| `POST /v1/ventas/:id/anular` | A | `{ motivo }` | `rpc anular_venta` | ANUL-02.3 |
| **Movimientos** | | | | |
| `POST /v1/recibos` | S | binario `image/webp` o `image/jpeg`, ≤ 1 MiB | Sube `recibos/<uid>/<uuid>.<ext>` con el JWT del usuario → `{ soporte_path }` | MOV-01.3 |
| `POST /v1/movimientos` | S | `{ tipo, concepto, monto, metodo, soporte_path?, venta_devuelta_id? }` | `rpc registrar_movimiento` → `201` | MOV-01, MOV-02, MOV-04, ANUL-03.2 |
| `POST /v1/movimientos/:id/revisar` | A | `{ aprobar, motivo? }` | `rpc revisar_movimiento` | MOV-03 |
| `GET /v1/movimientos/:id/recibo` | S | — | `createSignedUrl(path, 600)` con el JWT del usuario (aplica la RLS de Storage) → `{ url }` | MOV-05 |
| `GET /v1/mis-solicitudes` | S | `pagina` | Ventas con `solicitada_por = yo` y mis egresos de los últimos 30 días | REP-05.2 |
| **Reportes (admin)** | | | | |
| `GET /v1/pendientes` | A | — | `rpc bandeja_pendientes` | REP-01.1 |
| `GET /v1/pendientes/contador` | A | — | `rpc contar_pendientes` → `{ total }` | REP-01.2 |
| `GET /v1/tablero` | A | `desde, hasta` | `rpc reporte_tablero` | REP-02 |
| `GET /v1/exportar/:tabla` | A | `tabla ∈ ventas, items, pagos, movimientos, turnos`; `desde, hasta, pagina` (1000 por página) | Filas planas listas para Excel, con nombres de usuario resueltos | REP-04 |
| `GET /v1/auditoria` | A | `desde, hasta, usuario_id?, accion?, pagina` | `select auditoria` + nombre del usuario | AUD-03 |
| **Usuarios (superadmin)** | | | | |
| `GET /v1/usuarios` | SA | `rol?, activo?` | Lista de perfiles | USR-06 |
| `POST /v1/usuarios` | SA | `{ usuario, nombre, rol, clave }` | 7.4 → `201` | USR-01 |
| `PATCH /v1/usuarios/:id` | SA | `{ nombre?, rol?, activo? }` | 7.4 | USR-02, USR-03 |
| `POST /v1/usuarios/:id/restablecer-clave` | SA | `{ clave }` | 7.4 | USR-02.3 |

Los esquemas zod de cada cuerpo están en `shared/src/esquemas.ts`. Son los mismos que usan los formularios del frontend **[NFR-11.7]**.

### 7.3 `POST /v1/auth/cambiar-clave` — [AUTH-02]
1. `getUser(token)` → si falla, `401`. El perfil debe estar activo → si no, `403 USUARIO_INACTIVO`.
2. Validación zod: `nueva.length ≥ 8` → `CLAVE_CORTA`; `nueva ≠ actual` → `CLAVE_IGUAL`.
3. Verifica `actual` con `clienteAnon().auth.signInWithPassword` → si falla, `400 CLAVE_ACTUAL_INCORRECTA`.
4. `clienteServicio().auth.admin.updateUserById(id, { password: nueva })` → `rpc('admin_marcar_clave', { p_actor: id, p_id: id, p_debe_cambiar: false, p_accion: 'clave_cambiada' })`.
5. Inicia sesión con la clave nueva (`signInWithPassword`) y responde `{ perfil, access_token, refresh_token, expira_en }`: Supabase invalida los refresh tokens anteriores al cambiar la clave, así que la web debe guardar los nuevos o la sesión no sobreviviría a una recarga (detectado en T5.07).

### 7.4 Rutas de usuarios — [USR-01..04, AUTH-03.4]
Pasos comunes: `getUser(token)` → el perfil del llamador (leído con `clienteServicio`) es `superadmin`, `activo` y `not debe_cambiar_clave` → si no, `403 SIN_PERMISO`. **`clienteServicio` no se usa para nada más antes de esta verificación.**

- **Crear:** valida con zod (`USUARIO_INVALIDO`, `CLAVE_CORTA`) → `auth.admin.createUser({ email: usuarioACorreo(usuario), password, email_confirm: true, app_metadata: { usuario, nombre, rol, creado_por } })`. El trigger de `auth.users` crea el perfil en la misma transacción **[USR-01.5]**. Correo duplicado → `409 USUARIO_EXISTE`.
- **Actualizar:** `rpc('admin_actualizar_perfil', …)` con `clienteServicio`. Los triggers aplican `ULTIMO_SUPERADMIN` y `TURNO_ABIERTO` (`409`). **Solo si el RPC tuvo éxito** y cambió `activo`: `updateUserById(id, { ban_duration: activo ? 'none' : '876000h' })`. El ban impide iniciar sesión y renovar el token **[AUTH-03.1, AUTH-03.4]**.
- **Restablecer clave:** valida `CLAVE_CORTA` → `updateUserById(id, { password })` → `rpc('admin_marcar_clave', …, true, 'clave_restablecida')`.

`registro.ts` nunca escribe cuerpos de petición, así ninguna contraseña llega a los logs **[USR-04, NFR-11.8]**.

### 7.5 Límites del plan gratis de Workers

| Límite | Valor | Consumo estimado |
| --- | --- | --- |
| Peticiones | 100.000 al día | 5 dispositivos × unas 1.500 peticiones al día ≈ 7.500 |
| CPU | 10 ms por petición | Las peticiones solo hacen I/O; el Excel va en el navegador **[A8]** |
| Subpeticiones | 50 por petición | La ruta más costosa (`PUT foto`) hace 4 |
| Tamaño del cuerpo | 100 MB | Imágenes de ≤ 1 MiB |

`wrangler.toml` activa `placement = { mode = "smart" }`, para que el Worker corra cerca de la región de Supabase y no del usuario: las peticiones encadenadas (perfil y luego RPC) cruzan menos distancia.

---

## 8. Frontend (`web/`)

### 8.1 Estructura de carpetas

```
web/
  index.html  vite.config.ts  .env.example (VITE_API_URL)
  public/  _redirects (/* /index.html 200)  _headers  icono.png
  src/
    main.tsx                  Monta <App/>, registra el service worker
    App.tsx                   QueryClientProvider, SesionProvider, RouterProvider, Avisos
    router.tsx                Rutas y guardas (8.2); páginas de admin con lazy()
    index.css                 Tailwind + tokens de color + foco visible
    lib/
      api.ts                  Cliente HTTP (8.3)
      fechas.ts               hoyBogota(), formatoFechaHora(), atajosRango()
      imagenes.ts             comprimirImagen(file) → { blob, tipo }
      almacenamiento.ts       localStorage con try/catch
    components/               AppShell (menú por rol + contador), Boton, Campo, CampoMonto, Selector,
                              Modal, Confirmar, Avisos (aria-live), Cargando, Vacio, ErrorCarga,
                              Insignia, Paginacion, RangoFechas, AvisoActualizacion
    features/
      auth/        SesionProvider.tsx, useSesion.ts, guardas.tsx, LoginPage.tsx, CambiarClavePage.tsx, api.ts
      turnos/      api.ts, AbrirTurnoPage, CerrarTurnoPage, ResumenTurno, MiTurnoPage, MisSolicitudesPage, RequiereTurno
      ventas/      api.ts, carrito.ts, CarritoProvider, VentaPage, CuadriculaProductos, PanelCarrito,
                   CobrarModal, SolicitarAnulacionDialog, DetalleVenta
      movimientos/ api.ts, RegistrarMovimientoDialog, VerRecibo
      productos/   api.ts, ProductosPage, ProductoFormPage
      usuarios/    api.ts, UsuariosPage, UsuarioDialog
      reportes/    api.ts, PendientesPage, TableroPage, TurnosPage, TurnoDetallePage,
                   ExportarPage, exportar.ts, AuditoriaPage, textosAuditoria.ts
shared/
  src/
    cop.ts           formatoCOP(n), parseMonto(texto)
    usuario.ts       USUARIO_REGEX, normalizarUsuario(), usuarioACorreo()
    pagos.ts         validarPagos(), calcularCambio(), saldoPendiente()
    errores.ts       CATALOGO: codigo → { mensaje, http }
    esquemas.ts      Esquemas zod de cada cuerpo de petición
    tipos.ts         Perfil, Turno, Venta, ResumenTurno, Tablero, Pendiente… (contrato de la API)
    database.ts      Generado: supabase gen types typescript --local (lo usa solo api)
    normalizar.ts    sinTildes()
```

### 8.2 Rutas y guardas — [AUTH-02, AUTH-04, TURNO-01]

Las guardas se anidan como rutas de layout: `RequiereSesion` → `RequiereClaveCambiada` → `RequiereRol(min)` → (`RequiereTurno` cuando aplica). El orden de roles es `cajero < admin < superadmin`. Las guardas leen `perfil` y `turno_actual` de `GET /v1/yo`.

| Ruta | Pantalla | Rol mínimo | Guardas extra |
| --- | --- | --- | --- |
| `/login` | Login | público | Si ya hay sesión → `/` |
| `/cambiar-clave` | Cambiar contraseña | sesión | Única ruta permitida mientras `debe_cambiar_clave` |
| `/` | Redirección de inicio | cajero | Turno abierto → `/venta`. Sin turno: cajero → `/turno/abrir`, admin → `/admin/pendientes` |
| `/turno/abrir` | Abrir turno | cajero | Si hay turno abierto → `/venta` |
| `/venta` | Venta + Cobrar (modal) | cajero | `RequiereTurno` |
| `/mi-turno` | Mi turno | cajero | `RequiereTurno` |
| `/mis-solicitudes` | Estado de mis solicitudes | cajero | — |
| `/turno/cerrar` | Cerrar turno (conteo ciego) | cajero | `RequiereTurno` |
| `/turnos/:id/resumen` | Resumen tras el cierre | cajero | El servidor valida dueño o admin |
| `/admin/pendientes` | Pendientes | admin | — |
| `/admin/tablero` | Tablero | admin | — |
| `/admin/turnos`, `/admin/turnos/:id` | Historial y detalle | admin | — |
| `/admin/productos`, `/admin/productos/nuevo`, `/admin/productos/:id` | Productos | admin | — |
| `/admin/exportar` | Exportar | admin | — |
| `/admin/auditoria` | Auditoría | admin | — |
| `/superadmin/usuarios` | Usuarios | superadmin | — |
| `*` | → `/` | — | — |

`RequiereSesion` guarda la ruta pedida en `state.desde` y vuelve a ella después del login, si el rol lo permite **[AUTH-04.3]**.

### 8.3 Cliente HTTP y sesión — [AUTH-01..06, A9]

`lib/api.ts`:
- `api<T>(metodo, ruta, { cuerpo?, consulta?, binario? }) → Promise<T>`, con base en `import.meta.env.VITE_API_URL`.
- Agrega `Authorization: Bearer <access_token>` desde la memoria.
- Si recibe `401 TOKEN_EXPIRADO`: hace **un solo** `POST /auth/refrescar` compartido entre las peticiones concurrentes (promesa única), guarda los tokens nuevos y reintenta una vez. Si el refresh falla → `SESION_EXPIRADA` → `cerrarSesionLocal()`.
- Respuesta `!ok` → lanza `ErrorApi { codigo, mensaje, http, detalle }`. Un `fetch` rechazado → `ErrorApi('SIN_CONEXION')`.
- Además del 401, refresca de forma preventiva cuando faltan menos de 60 s para `expira_en`.

`SesionProvider`:
- Al arrancar: si hay `refresh_token` en `localStorage` → `/auth/refrescar` → `/yo`. Si no, el estado es "sin sesión".
- Login: `POST /auth/login` → guarda los tokens → `queryClient.setQueryData(['yo'], …)`.
- Cerrar sesión: si hay turno abierto, primero muestra el aviso de AUTH-05.2. Luego `POST /auth/salir`, borra los tokens y hace `queryClient.clear()`.
- Una sesión que expiró sin que el usuario la cerrara lleva a `/login` con el mensaje de AUTH-06.2. El carrito se conserva en `localStorage` bajo `carrito:<uid>`.

### 8.4 Datos (TanStack Query)

| Query key | Endpoint | Opciones |
| --- | --- | --- |
| `['yo']` | `GET /yo` | `staleTime 60 s`, `refetchOnWindowFocus` **[A5]**; invalidado al abrir o cerrar turno |
| `['productos', 'venta']` | `GET /productos` | `staleTime 5 min`; se refresca ante `PRECIO_CAMBIO` / `PRODUCTO_INACTIVO` |
| `['resumen-turno', id]` | `GET /turnos/:id/resumen` | invalidado tras cada venta o movimiento |
| `['mi-turno', id, 'ventas' \| 'movimientos', pagina]` | `GET /turnos/:id/…` | — |
| `['mis-solicitudes', pagina]` | `GET /mis-solicitudes` | — |
| `['pendientes', 'contador']` | `GET /pendientes/contador` | `refetchInterval 60 s`, solo admin **[REP-01.2]** |
| `['pendientes', 'lista']` | `GET /pendientes` | actualización optimista al resolver **[REP-01.3]** |
| `['tablero', desde, hasta]` | `GET /tablero` | — |
| `['turnos', filtros, pagina]`, `['auditoria', filtros, pagina]` | `GET /turnos`, `GET /auditoria` | `placeholderData: keepPreviousData` |

`QueryCache` y `MutationCache` tienen un `onError` global: `USUARIO_INACTIVO` → cierra sesión **[AUTH-03.3]**; `CLAVE_PENDIENTE` → `/cambiar-clave`; `SIN_PERMISO` → invalida `['yo']` y muestra el mensaje.

### 8.5 Venta y cobro — [VENTA-01..07]
- **Carrito:** reducer puro (`agregar`, `fijarCantidad`, `quitar`, `vaciar`) en `carrito.ts`, persistido en `localStorage` bajo `carrito:<uid>` **[AUTH-06.2]**. Cada línea guarda `{ producto_id, nombre, precio_lista, rebaja, cantidad }`; ver §14.
- **Cuadrícula:** 2 columnas a 360 px, 3 a 600 px, 4 o más en tablet; zonas táctiles de al menos 44 px; buscador con `sinTildes()` y chips de categoría.
- **Cobrar (modal a pantalla completa en móvil):**
  - Por defecto, un pago en efectivo por el total, con el foco en "Recibido" y los atajos de billetes. Cobro típico: Cobrar → tocar billete → Confirmar = 3 toques **[VENTA-05.1]**.
  - Si "Recibido" queda vacío se asume pago exacto (cambio $0); si es menor que la porción en efectivo, se muestra cuánto falta y no se puede confirmar **[VENTA-02.3]**.
  - "Agregar otro método" propone el saldo pendiente **[VENTA-03.4]**.
  - Usa `validarPagos`, `calcularCambio` y `saldoPendiente` de `shared/pagos.ts`.
  - Al abrir el modal se genera `clave = crypto.randomUUID()`. Se reutiliza en los reintentos y se renueva solo después de un éxito o de editar el carrito **[VENTA-06]**.
  - El botón Confirmar queda deshabilitado mientras `isPending`.
  - `409 PRECIO_CAMBIO` → refresca productos, actualiza los precios del carrito y muestra el nuevo total.
- **Tras el éxito:** aviso "Venta #N · Cambio $X", vacía el carrito e invalida `resumen-turno`.

### 8.6 Cierre ciego — [TURNO-03, TURNO-08]
`CerrarTurnoPage` solo muestra el campo "Efectivo contado". No pide el resumen completo hasta que el cierre termina. El diálogo de confirmación pregunta "¿Confirmas que contaste $X?". La respuesta de `POST /turnos/:id/cerrar` ya trae el resumen completo, y la app navega a `/turnos/:id/resumen` con la diferencia y la etiqueta "Sobrante", "Faltante" o "Cuadrado".

### 8.7 Imágenes — [PROD-03, MOV-01.3, NFR-03]
`comprimirImagen(file)`:
1. Rechaza si no es `image/*` o si pesa más de 10 MB → `IMAGEN_INVALIDA`.
2. `createImageBitmap(file, { imageOrientation: 'from-image' })` respeta la orientación EXIF; escala a un lado máximo de 800 px en un `canvas`.
3. `toBlob('image/webp', q)` con q = 0,8 → 0,65 → 0,5 hasta quedar por debajo de 150 KB.
4. Si `blob.type !== 'image/webp'` (Safari iOS), repite con `image/jpeg`.

**Producto:** guarda los datos (`POST` o `PATCH`) → si hay foto nueva, `PUT /productos/:id/foto` con el blob. Si la foto falla, el producto queda guardado y se avisa para reintentar.

**Egreso:** si hay recibo, `POST /recibos` → `soporte_path` → `POST /movimientos`. Si la subida falla, se ofrece guardar sin foto **[MOV-01.4]**.

### 8.8 Exportar a Excel — [REP-04, A8]
`exportar.ts` hace `await import('exceljs')`. Para cada tabla (Ventas, Ítems, Pagos, Movimientos, Turnos) pide `GET /exportar/:tabla?desde&hasta&pagina` hasta agotar las páginas. Crea una hoja por tabla, con montos en formato `"$"#,##0` y fechas como texto `dd/mm/aaaa hh:mm` en Bogotá (las formatea la API). Descarga `caja_<desde>_<hasta>.xlsx`. Si todas las tablas están vacías → aviso **[REP-04.4]**.

### 8.9 PWA — [NFR-02, NFR-03, NFR-08]
- `vite-plugin-pwa`: `registerType: 'prompt'`, `manifest` con `name: 'Caja'`, `display: 'standalone'`, `lang: 'es-CO'`, `start_url: '/'` e iconos de 192, 512 y maskable; `apple-touch-icon` en `index.html` **[P13]**.
- Workbox:
  - precache del shell y de las fuentes Geist del subconjunto latino (`*-latin-wght-normal-*.woff2`; los demás subconjuntos no se usan en español), **sin** el chunk de exportación (`globIgnores: ['**/exportar-*.js']`): exceljs pesa ~260 KB gzip y solo lo usa el admin, así que se baja bajo demanda;
  - `runtimeCaching`: `CacheFirst` para `*/storage/v1/object/public/productos/*` (200 entradas, 30 días) **[NFR-03]**;
  - `NetworkOnly` para `VITE_API_URL/*`.
- `AvisoActualizacion`: muestra el aviso cuando `needRefresh`. Si `CobrarModal` está abierto, espera a que se cierre antes de recargar **[NFR-02.3]**.

### 8.10 Accesibilidad y diseño — [NFR-05, VENTA-01.4]
- Tokens de color en `index.css` que cumplen AA, verificados con una prueba que calcula el contraste de los pares definidos.
- `Campo` siempre lleva `<label>` asociado y el error con `aria-describedby`; `Avisos` usa `aria-live`.
- `CampoMonto`: `inputmode="numeric"`, muestra el valor formateado y guarda el entero **[NFR-05.4]**.
- `Modal` atrapa el foco, cierra con `Esc` y devuelve el foco al disparador.
- Diferencias y estados con texto e icono, no solo con color **[REP-03.3]**.

### 8.11 Sistema visual «herramienta oscura» — [NFR-05, VENTA-01]
> Desde NFR-14 hay tema claro y oscuro con acento morado: los valores vigentes están en §17.1. Esta sección conserva la estructura.

Tema oscuro único (`color-scheme: dark`), un solo acento y profundidad por capas en vez de sombras.

| Token (`@theme` en `index.css`) | Valor | Uso |
| --- | --- | --- |
| `fondo` | `#0b0c0e` | Lienzo de la app |
| `superficie` / `-2` / `-3` | `#141519` / `#1c1d22` / `#25262c` | Tarjetas, campos y hover, en capas crecientes |
| `linea` | `rgb(255 255 255 / 0.08)` | Bordes finos de tarjetas, divisores |
| `borde` | `#6b7079` | Bordes que deben verse (≥3:1, controles en hover) |
| `texto` / `texto-suave` / `texto-tenue` | `#f4f5f6` / `#a1a6ae` / `#8d929b` | Jerarquía de texto (todos ≥4.5:1 sobre las superficies) |
| `marca` / `marca-oscura` / `marca-suave` / `sobre-marca` | `#3dd6b5` / `#7ae9d1` / `#0f2e28` / `#04211b` | Acento menta: acción primaria, enlaces y hover, fondos activos, texto sobre el acento |
| `peligro`, `alerta`, `exito` (+ `-suave`) | `#f87171`, `#fbbf24`, `#3dd6b5` | Estados; los avisos son `border-<tono>/40 bg-<tono>-suave` |

- **Tipografía:** Geist Sans para la interfaz y Geist Mono con `tabular-nums` (utilidad `.cifra`) para todo valor en dinero, cantidades y totales, para que las columnas no bailen.
- **Componentes:** tarjetas `rounded-xl border border-linea bg-superficie` sin sombra; botones `rounded-md` con `active:scale-[0.98]`; foco visible de 2 px en el acento; animaciones solo de opacidad y transformación, desactivadas con `prefers-reduced-motion`.
- **Menú en celular (< 1024 px):** cajón lateral modal sobre la pantalla actual (fondo oscurecido y desenfocado). Mientras está abierto, la cabecera y el contenido quedan `inert` (no se pueden tocar ni recibir foco), el scroll del cuerpo se bloquea, el foco queda atrapado en el cajón, `Esc` o tocar el fondo lo cierran y el foco vuelve a «Menú». En escritorio es una barra lateral fija. `useEsEscritorio` (`lib/medios.ts`, `matchMedia('(min-width: 1024px)')`) decide la variante.
- **Venta:**
  - En escritorio, los productos se desplazan solos y el carrito es una columna fija de toda la altura, separada por capa y borde, con el total y «Cobrar» anclados abajo, siempre visibles.
  - En celular hay una barra fija inferior con el total y «Cobrar». El carrito abre como hoja inferior (`Modal variante="hoja"`); «Vaciar» va en su encabezado (prop `acciones`) y el total y «Cobrar» en su pie.

---

## 9. Manejo de errores — [NFR-04, NFR-11.6]

**Flujo:** SQL lanza `raise exception 'CODIGO'` → PostgREST devuelve `{ code: 'P0001', message: 'CODIGO', details }` → `api/lib/errores.ts#desdePostgrest` reconoce el código del catálogo y responde `{ codigo, mensaje, detalle }` con su estado HTTP → `web/lib/api.ts` lanza `ErrorApi` → la UI muestra `mensaje`.

Traducciones que hace la API, además de los códigos propios:
- PostgREST `42501` → `SIN_PERMISO`; `23505`, `23514`, `22P02` → `DATOS_INVALIDOS`; `PGRST301`, `PGRST303` o `401` → `TOKEN_EXPIRADO`.
- Auth `invalid_credentials` → `CREDENCIALES_INVALIDAS`; `user_banned` → `USUARIO_INACTIVO`; `email_exists` → `USUARIO_EXISTE`; `refresh_token_not_found` o refresh inválido → `SESION_EXPIRADA`.
- Errores de zod → `400 VALIDACION`. `mensaje` = el mensaje en español del primer campo con error; `detalle = { campos: { campo: mensaje }, codigos: { campo: CODIGO } }`. Por ejemplo, una clave corta al crear un usuario da `codigo: 'VALIDACION'` y `detalle.codigos.clave = 'CLAVE_CORTA'`.
- Orígenes no permitidos (cabecera `Origin` fuera de `ORIGENES_PERMITIDOS`) → `403 SIN_PERMISO`, sin cabeceras CORS **[NFR-11.5]**.
- Cualquier otro → `500 INTERNO`, con el detalle solo en el log del Worker (sin datos sensibles).

El catálogo vive en `shared/src/errores.ts`:

| Código | HTTP | Mensaje al usuario |
| --- | --- | --- |
| `CREDENCIALES_INVALIDAS` | 401 | Usuario o contraseña incorrectos. |
| `NO_AUTENTICADO` | 401 | Ingresa para continuar. |
| `TOKEN_EXPIRADO` | 401 | (interno: el cliente refresca y reintenta) |
| `SESION_EXPIRADA` | 401 | Tu sesión expiró. Ingresa de nuevo. |
| `USUARIO_INACTIVO` | 403 | Tu usuario está desactivado. Habla con el administrador. |
| `CLAVE_PENDIENTE` | 403 | Debes cambiar tu contraseña antes de continuar. |
| `SIN_PERMISO` | 403 | No tienes permiso para hacer esto. |
| `TURNO_NO_PERMITIDO` | 403 | Solo puedes cerrar tu propio turno abierto. |
| `NO_ENCONTRADO` | 404 | No se encontró el registro. |
| `SIN_TURNO` | 409 | Necesitas abrir un turno primero. |
| `TURNO_YA_ABIERTO` | 409 | Ya tienes un turno abierto. |
| `TURNO_CERRADO` | 409 | Ese turno ya está cerrado. Registra una devolución en tu turno actual. |
| `TURNO_ABIERTO` | 409 | Este usuario tiene un turno abierto. Debe cerrarlo antes de desactivarlo. |
| `PRODUCTO_INACTIVO` | 409 | «{nombre}» ya no está disponible. Quítalo del carrito. |
| `PRECIO_CAMBIO` | 409 | Algunos precios cambiaron. Revisa el nuevo total. |
| `YA_REVISADO` | 409 | Otra persona ya resolvió esta solicitud. |
| `ESTADO_INVALIDO` | 409 | Esta venta no se puede cambiar en su estado actual. |
| `DEVOLUCION_NO_APLICA` | 409 | Esa venta aún se puede anular; solicita la anulación. |
| `ULTIMO_SUPERADMIN` | 409 | Debe quedar al menos un superadmin activo. |
| `USUARIO_EXISTE` | 409 | Ese usuario ya existe. |
| `VALIDACION` | 400 | Revisa los campos marcados. |
| `MONTO_INVALIDO` | 400 | El monto debe ser un número entero válido. |
| `ITEMS_INVALIDOS` | 400 | Revisa los productos y cantidades del carrito. |
| `PAGO_INVALIDO` | 400 | Revisa los datos del pago. |
| `PAGO_DUPLICADO` | 400 | Ese método de pago ya está agregado. |
| `PAGOS_NO_CUADRAN` | 400 | Los pagos no suman el total de la venta. |
| `CLAVE_INVALIDA` | 400 | No se pudo registrar la venta. Intenta de nuevo. |
| `CONCEPTO_INVALIDO` | 400 | Escribe un concepto de 3 a 120 caracteres. |
| `MOTIVO_REQUERIDO` | 400 | Escribe un motivo de 3 a 200 caracteres. |
| `DEVOLUCION_EXCEDE` | 400 | La devolución supera el valor de la venta. |
| `SOPORTE_INVALIDO` / `IMAGEN_INVALIDA` | 400 | La foto no es válida. Intenta con otra imagen. |
| `USUARIO_INVALIDO` | 400 | El usuario debe tener de 3 a 30 letras minúsculas, números, punto, guion o guion bajo. |
| `USUARIO_INMUTABLE` | 400 | El nombre de usuario no se puede cambiar. |
| `CLAVE_CORTA` | 400 | La contraseña debe tener al menos 8 caracteres. |
| `CLAVE_IGUAL` | 400 | La nueva contraseña debe ser distinta a la actual. |
| `CLAVE_ACTUAL_INCORRECTA` | 400 | La contraseña actual no es correcta. |
| `RANGO_INVALIDO` | 400 | El rango de fechas no es válido (máximo 93 días). |
| `AUDITORIA_INMUTABLE` | 400 | La auditoría no se puede modificar. |
| `DATOS_INVALIDOS` | 400 | Hay datos inválidos en el formulario. |
| `NOMBRE_INVALIDO` | 400 | Escribe un nombre de 1 a 80 caracteres. (validación de campo) |
| `CATEGORIA_INVALIDA` | 400 | Escribe una categoría de 1 a 40 caracteres. (validación de campo) |
| `PRECIO_INVALIDO` | 400 | El precio debe ser un número entero mayor que cero. (validación de campo) |
| `CAMPO_REQUERIDO` | 400 | Este campo es obligatorio. (validación de campo) |
| `CLAVES_NO_COINCIDEN` | 400 | Las contraseñas no coinciden. (solo en el formulario) |
| `INTERNO` | 500 | Algo salió mal. Intenta de nuevo. |
| `SIN_CONEXION` | — (cliente) | Sin conexión. Revisa tu internet e intenta de nuevo. |

Una prueba Vitest verifica que **cada** código lanzado en las migraciones (extraído con una expresión regular sobre `supabase/migrations/*.sql`) y en la API existe en el catálogo.

---

## 10. Configuración

**`supabase/config.toml`:**
- `[auth] enable_signup = false`, `minimum_password_length = 8`
- `[auth.email] enable_signup = true` (en esta CLI, `false` apaga el proveedor de correo **incluido el login**; el registro público ya lo bloquea `[auth] enable_signup = false`, verificado en T1.05: `/signup` → `signup_disabled`), `enable_confirmations = false`
- `[api] max_rows = 1000`
- `[edge_runtime]` y `[analytics]` desactivados (no se usan; el arranque local es más liviano)
- Sin `supabase/functions`: no hay Edge Functions.
- En producción (panel de Supabase): "Allow new users to sign up" **apagado** y el proveedor Email **encendido**.

**`api/wrangler.toml`:**
```toml
name = "caja-api"
main = "src/index.ts"
compatibility_date = "2026-11-01"
compatibility_flags = ["nodejs_compat"]
placement = { mode = "smart" }

[vars]
ORIGENES_PERMITIDOS = "http://localhost:5173,http://localhost:4173"

[env.production.vars]
ORIGENES_PERMITIDOS = "https://caja.pages.dev"
```

**Secretos y variables** **[NFR-06]**:

| Dónde | Variables | Cómo se configuran |
| --- | --- | --- |
| API, producción | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | `wrangler secret put <NOMBRE> --env production` |
| API, local | lo mismo | `api/.dev.vars` (en `.gitignore`), copiado de `.dev.vars.example` con los valores de `supabase status` |
| Web | `VITE_API_URL` | `web/.env.local` en local; variable del proyecto en Cloudflare Pages |
| Script de superadmin | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Variables de la terminal al ejecutarlo; nunca en un archivo |

`scripts/crear-superadmin.mjs` pide usuario, nombre y clave temporal, y crea el usuario con `app_metadata.rol = 'superadmin'` **[USR-05.2]**.

**Semilla local (`seed.sql`):** inserta en `auth.users` y `auth.identities` (contraseñas con `extensions.crypt`): `super` (superadmin), `admin1` (admin), `cajero1` y `cajero2` (cajeros), con `debe_cambiar_clave = false` y clave `clave1234`. Agrega 8 productos en 3 categorías. Solo es para desarrollo **[USR-05.1]**.

**Scripts del `package.json` raíz:**

| Script | Qué hace |
| --- | --- |
| `dev:api` | `wrangler dev` (puerto 8787) |
| `dev:web` | Vite (5173) |
| `build` | `tsc -b` en todos los paquetes + `vite build` |
| `typecheck`, `lint` | Verificación de tipos y lint |
| `test` | Vitest de `shared`, `web` y `api` (`api` necesita `supabase start`) |
| `test:db` | `supabase test db` |
| `test:e2e` | Playwright |
| `gen:types` | Genera `shared/src/database.ts` |
| `deploy:api` | `wrangler deploy --env production` |

---

## 11. Estrategia de pruebas

### 11.1 pgTAP (`supabase/tests/*.test.sql`, ejecutadas con `supabase test db`)
Cada archivo corre dentro de `begin … rollback`. Las ayudas se cargan con `\ir _ayudas.psql`; la extensión `.psql` evita que se ejecuten como prueba:
- `pruebas.crear_usuario(usuario, rol) returns uuid`: inserta en `auth.users` con `app_metadata`.
- `pruebas.como(uuid)`: `set local role authenticated` + `set local request.jwt.claims = '{"sub": …, "role": "authenticated"}'`.
- `pruebas.como_servicio()` y `pruebas.reiniciar_rol()`.

| Archivo | Cubre |
| --- | --- |
| `01_esquema.test.sql` | Tablas, enums, RLS activado en todas, índice único de turno abierto |
| `02_permisos_cajero.test.sql` | **NFR-01.2:** el cajero no puede leer turnos ajenos (0 filas), `revisar_movimiento` → `SIN_PERMISO`, `anular_venta` → `SIN_PERMISO`, `update productos` → 0 filas / `insert` → 42501, `update perfiles set rol` → 42501, `admin_actualizar_perfil` → permiso denegado. Además: el cajero no lee `pagos` ni `auditoria`; `anon` no lee nada; un usuario inactivo ve 0 filas y sus RPC lanzan `USUARIO_INACTIVO`; `CLAVE_PENDIENTE` bloquea las RPC |
| `03_registrar_venta.test.sql` | Suma ≠ total → `PAGOS_NO_CUADRAN` y 0 filas nuevas en ventas, ítems y pagos; idempotencia (dos llamadas → 1 venta, `repetida = true`); `PRECIO_CAMBIO`; `PRODUCTO_INACTIVO`; `SIN_TURNO`; nombre y precio copiados; total calculado en el servidor |
| `04_calculo_esperado.test.sql` | **≥ 6 escenarios:** (1) solo base y ventas en efectivo; (2) egreso pendiente resta; (3) egreso rechazado no resta; (4) venta anulada no suma; (5) pago mixto suma solo la porción en efectivo; (6) ingreso extra suma; (7) transferencia y datáfono no afectan; (8) diferencia positiva, negativa y cero |
| `05_cierre_turno.test.sql` | `cerrado` frente a `cerrado_pendiente`; recálculo al resolver el último pendiente → `cerrado` y diferencia actualizada; admin no puede cerrar el turno ajeno (`TURNO_NO_PERMITIDO`) **[TURNO-08]**; `TURNO_YA_ABIERTO`; vista limitada de `resumen_turno` para el cajero con turno abierto |
| `06_anulaciones.test.sql` | Transiciones válidas e inválidas; turno `cerrado` → `TURNO_CERRADO`; cajero sobre venta ajena → `SIN_PERMISO`; doble resolución → `YA_REVISADO`; rechazo conserva motivos; auditoría escrita |
| `07_movimientos.test.sql` | Estado por rol; ingreso de cajero → `SIN_PERMISO`; movimiento sin turno propio → `SIN_TURNO`; devoluciones (`DEVOLUCION_NO_APLICA`, `DEVOLUCION_EXCEDE`); `SOPORTE_INVALIDO` con ruta ajena |
| `08_superadmin.test.sql` | **USR-03:** degradar o desactivar al último superadmin → `ULTIMO_SUPERADMIN`; con dos superadmins sí se puede quitar uno; desactivar con turno abierto → `TURNO_ABIERTO`; `usuario` inmutable; trigger de `auth.users` sin metadata → error |
| `09_auditoria.test.sql` | Cambio de precio auditado con antes y después; `update`/`delete` sobre auditoría → `AUDITORIA_INMUTABLE` |
| `10_storage.test.sql` | Políticas de `recibos`: el cajero no lee la carpeta de otro usuario; el admin sí |

### 11.2 API (`api/test/*.test.ts`, Vitest en entorno Node)
La app Hono se prueba con `app.request(url, init, env)`, sin levantar `wrangler`, contra el Supabase local (`supabase start` + semilla). Cada archivo crea los usuarios y datos que necesita con nombres únicos.
- `auth.test.ts`: login correcto → tokens + perfil; clave mala → `401 CREDENCIALES_INVALIDAS`; usuario inactivo → `403 USUARIO_INACTIVO`; refrescar; token alterado → `401`; `cambiar-clave` (actual incorrecta, igual, corta, éxito → `debe_cambiar_clave=false`).
- `cors.test.ts`: origen permitido y no permitido; preflight `OPTIONS`.
- `errores.test.ts` (unitario, sin red): `desdePostgrest` y `desdeAuth` con errores de ejemplo → código y estado correctos; desconocido → `500 INTERNO`.
- `ventas.test.ts`: `POST /ventas` correcto → `201`; repetida → `200`; descuadre → `400 PAGOS_NO_CUADRAN`; cuerpo inválido → `400 VALIDACION` sin llamar a la base de datos.
- `permisos.test.ts`: un cajero en `/pendientes`, `/tablero`, `/usuarios` y `PATCH /productos` → `403`; un admin en `/usuarios` → `403`.
- `usuarios.test.ts`: crear → login con la clave temporal → `debe_cambiar_clave`; desactivar con turno abierto → `409 TURNO_ABIERTO` **y no queda baneado**; desactivar → el login falla; reactivar → el login funciona; último superadmin → `409`.
- `archivos.test.ts`: `PUT foto` con tipo no permitido o de más de 1 MiB → `400`; reemplazar la foto borra la anterior; recibo ajeno → no se firma.
- `registro.test.ts`: espía `console.log` y verifica que ni la clave ni el token aparecen en los logs **[NFR-11.8]**.

### 11.3 Unitarias (`shared/` y `web/`, Vitest)
- `shared/cop.test.ts`: `formatoCOP(0)`, `(1500)`, `(1234567)` (se compara normalizando el espacio duro de `Intl`), negativos y `parseMonto`.
- `shared/pagos.test.ts`: `calcularCambio` (exacto, con cambio, insuficiente → null); `validarPagos` (cuadra, falta, sobra, duplicado, monto 0, mixto efectivo + Nequi).
- `shared/usuario.test.ts`: `usuarioACorreo(' Maria ')` → `maria@negocio.local`; regex.
- `shared/errores.test.ts`: cobertura del catálogo frente a las migraciones y la API.
- `web/lib/api.test.ts` (`fetch` simulado): agrega el Bearer; un 401 `TOKEN_EXPIRADO` → un solo refresh para 3 peticiones concurrentes → reintento; refresh fallido → `SESION_EXPIRADA`; red caída → `SIN_CONEXION`.
- `web/lib/fechas.test.ts`, `web/features/ventas/carrito.test.ts`, `web/lib/imagenes.test.ts` (alternativa JPEG).
- `web/features/auth/guardas.test.tsx`: redirecciones por rol, por clave pendiente y por turno.
- `web/features/ventas/CobrarModal.test.tsx`: atajos de billete, pago mixto y botón deshabilitado mientras envía.

### 11.4 Playwright (`e2e/`)
- `playwright.config.ts` con `webServer` doble: `npm run dev:api` (8787) y `vite preview` (4173, con `VITE_API_URL=http://localhost:8787/v1`).
- `global-setup.ts`: verifica `supabase status` y hace `supabase db reset`.
- Proyectos: `Pixel 7` y `Desktop Chrome`.
- `dia-completo.spec.ts`, con contextos de navegador separados por usuario:
  1. `super` crea `cajero_e2e` (cajero) y `admin_e2e` (admin), con claves temporales.
  2. `admin_e2e` entra, cambia su clave y crea 3 productos (uno con foto de prueba).
  3. `cajero_e2e` entra, cambia su clave y abre turno con base $50.000.
  4. Vende en efectivo ($10.000 recibe $20.000 → cambio $10.000), por transferencia Nequi ($8.000) y mixto ($15.000 = $5.000 en efectivo + $10.000 en datáfono).
  5. Registra un egreso en efectivo de $3.000 (queda pendiente).
  6. Solicita la anulación de la venta en efectivo.
  7. Cierra a ciegas contando $62.000. Verifica que no vio el esperado antes y que el turno queda `cerrado_pendiente`.
  8. `admin_e2e` ve 2 en el contador de Pendientes, aprueba el egreso y aprueba la anulación.
  9. En Turnos ve el turno `cerrado`, con esperado $50.000 + $5.000 − $3.000 = **$52.000**, contado $62.000 y diferencia **+$10.000 (Sobrante)**.
- `permisos.spec.ts`: un cajero que navega a `/admin/*` es redirigido; la app no hace ninguna petición a `*.supabase.co` salvo las fotos públicas **[NFR-11.2]** (se verifica escuchando `page.on('request')`).

### 11.5 Criterios globales
- `npm run build` sin errores en `shared`, `api` y `web`; `tsconfig` con `strict`, `noUncheckedIndexedAccess` y `noUnusedLocals`.
- `wrangler deploy --dry-run` sin errores (revisa el tamaño del bundle del Worker, por debajo de 3 MB en el plan gratis).
- Prueba manual de instalación en Chrome Android (lista de verificación en el README) **[NFR-02.1]**.

---

## 12. Riesgos y mitigaciones

| Riesgo | Mitigación |
| --- | --- |
| **Límite de inicios de sesión por IP en Supabase Auth:** todos los logins llegan desde IPs de Cloudflare, no del celular | Hay pocos inicios de sesión por día (turnos largos). El README explica cómo subir "Rate limit for sign-ins" en el panel de Supabase. Se verifica en la fase 6 |
| GoTrue podría rechazar el dominio `negocio.local` | Probarlo en la primera tarea de autenticación. Si falla, se cambia la constante en `shared/usuario.ts` (alternativa: `negocio.invalid`) |
| Latencia extra por el salto adicional (celular → Worker → Supabase) | Smart Placement acerca el Worker a Supabase; el README recomienda crear el proyecto en la región `us-east-1` o `sa-east-1` |
| Cuota gratis de Workers (100.000 peticiones al día) | El consumo estimado es menor al 10 %. Las fotos van directo al CDN y el contador de pendientes consulta cada 60 s |
| Refresh token en `localStorage` expuesto a XSS | Es el mismo riesgo del uso estándar de `supabase-js`. Se mitiga con CSP en `_headers` (`script-src 'self'`) y React escapando todo. Los tokens se revocan al cerrar sesión |
| Supabase Free pausa el proyecto tras 7 días sin uso | Con uso diario no ocurre. El README explica cómo reactivarlo **[NFR-10]** |
| Safari iOS no codifica WebP | Alternativa a JPEG (8.7) |
| Supabase está cambiando de "anon/service_role" a "publishable/secret" keys | Ambas sirven para este diseño; el README indica cuál copiar en cada secreto |

## 12.1 Despliegue continuo con GitHub Actions — [NFR-12]

Un solo workflow: `.github/workflows/ci-cd.yml`.

| Job | Cuándo corre | Qué hace | Depende de |
| --- | --- | --- | --- |
| `cambios` | siempre | `dorny/paths-filter` decide qué cambió: `migraciones` (`supabase/migrations/**`), `api` (`api/**`, `shared/**`, `package-lock.json`), `web` (`web/**`, `shared/**`, `package-lock.json`) | — |
| `pruebas` | siempre (push y PR) | `npm ci` → `supabase start` (Docker del runner) → `supabase db reset` → `npm run verificar` → `supabase test db` → `npm run build`. Playwright queda fuera para que el flujo dure pocos minutos | — |
| `migraciones` | push a `main` y cambió `migraciones` (o despliegue manual) | `supabase link` + `supabase db push --dry-run` (registro) + `supabase db push` | `pruebas` |
| `api` | push a `main` y cambió `api` (o manual) | `wrangler deploy --env production` | `pruebas`, `migraciones` (si corrió) |
| `web` | push a `main` y cambió `web` (o manual) | `npm run build -w web` con `VITE_API_URL` → `wrangler pages deploy web/dist --branch main` | `pruebas`, `api` (si corrió) |

- **Orden:** migraciones → API → web, para que el código nuevo nunca corra contra un esquema viejo. Los jobs omitidos no bloquean a los siguientes (`if: !cancelled() && !failure()`).
- **Concurrencia:** grupo `produccion`, `cancel-in-progress: false` (NFR-12.8).
- **Entorno de GitHub `produccion`:** guarda los secretos; ahí se pueden exigir aprobaciones manuales si el dueño lo quiere.
- **Secretos (GitHub → Settings → Secrets and variables → Actions):** `CLOUDFLARE_API_TOKEN` (permisos *Workers Scripts: Edit* y *Cloudflare Pages: Edit*), `CLOUDFLARE_ACCOUNT_ID`, `SUPABASE_ACCESS_TOKEN` (token personal de Supabase), `SUPABASE_DB_PASSWORD`.
- **Variables:** `SUPABASE_PROJECT_REF`, `VITE_API_URL` (con `/v1`), `CLOUDFLARE_PAGES_PROJECT` (por defecto `caja-project`).
- Los secretos del Worker (`SUPABASE_URL`, llaves) siguen en Cloudflare: `wrangler deploy` no los borra.
- Si el proyecto de Pages está conectado a Git, sus compilaciones automáticas se desactivan para no desplegar dos veces; el workflow es la única vía.

---

## 13. Trazabilidad requisitos → diseño

| Requisitos | Secciones |
| --- | --- |
| AUTH-01..06 | 4 (trigger auth), 7.2, 7.3, 7.4 (ban), 8.2, 8.3, 9 |
| USR-01..06 | 4, 5.13, 7.4, 10, 11.1 (08), 11.2 |
| PROD-01..05 | 2.2, 4, 6, 6.1, 7.2, 8.7, 11.1 (09), 11.2 |
| TURNO-01..08 | 2.2, 3, 5.1, 5.2, 5.4, 5.10, 5.11, 8.6, 11.1 (04, 05) |
| VENTA-01..07 | 2.2, 5.3, 7.2, 8.5, 11.1 (03), 11.2, 11.3 |
| MOV-01..05 | 5.5, 5.6, 6.1, 7.2, 8.7, 11.1 (07, 10) |
| ANUL-01..04 | 5.5, 5.7, 5.8, 5.9, 11.1 (06) |
| REP-01..05 | 5.11, 5.12, 7.2, 8.4, 8.8, 11.4 |
| AUD-01..03 | 2.3, 3, 4, 11.1 (09) |
| NFR-01..10 | 1.1, 6, 8.9, 8.10, 9, 10, 11, 12 |
| NFR-11 | 1, 7, 8.3, 9, 10, 11.2, 11.4, 12 |
| NFR-12 | 12.1 |
| VENTA-08 | 14 |
| INV-01..06 (y sus cambios en VENTA, ANUL, REP-04.6, AUD-01, NFR-07) | 15 |
| NFR-13 | 16 |
| NFR-14 | 17 (reemplaza los valores de §8.11) |
| PROMO-01..05 (y sus cambios en VENTA-01.2, VENTA-04.3, REP-02.6, REP-04.5, AUD-01, NFR-13) | 18 |
| NOTIF-01..05 (y sus cambios en NFR-11.4, NFR-13.6, REP-01) | 19 |
| VENTA-09 (y sus cambios en REP-02.7, REP-04.5, AUD-01, NFR-13.6) | 20 |

---

## 14. Precio de rebaja — [VENTA-08, VENTA-04, REP-02.5, REP-04.5, AUD-01]

Cambio pedido después del despliegue. Las migraciones ya aplicadas en producción no se editan: todo va en una migración nueva.

### 14.1 Regla del límite
- Rebaja máxima del 40 %: `minimo = ⌈precio × 0,6⌉`. Una rebaja válida cumple `minimo ≤ rebaja < precio`.
- En enteros, sin decimales: `minimo = (precio × 6 + 9) div 10`. La misma fórmula vive en dos sitios, con pruebas que comparan ambos:
  - SQL: `interno.precio_minimo_rebaja(p bigint) returns bigint` (`immutable`).
  - TypeScript: `precioMinimoRebaja(precio)` y `esRebajaValida(precio, rebaja)` en `shared/src/rebajas.ts`, junto a `REBAJA_MAXIMA_PCT = 40` y `porcentajeRebaja(precio, rebaja)` (un decimal).
- Ejemplos: $5.000 → mínimo $3.000; $3.500 → $2.100; $1.500 → $900; $1 → $1 (y como debe ser < $1, no admite rebaja).

### 14.2 Migración `20261201000900_rebajas.sql`
```sql
alter table public.venta_items add column precio_lista bigint;
update public.venta_items set precio_lista = precio_unitario;           -- ventas anteriores: sin rebaja
alter table public.venta_items alter column precio_lista set not null,
  add constraint venta_items_rebaja_valida
    check (precio_unitario <= precio_lista and precio_unitario * 10 >= precio_lista * 6),
  drop constraint venta_items_producto_unico,
  add constraint venta_items_linea_unica unique (venta_id, producto_id, precio_unitario);
```
- El `check` es la última defensa: aunque una función tuviera un error, no puede quedar guardada una rebaja de más del 40 %.
- `create or replace function public.registrar_venta(...)`, con la misma firma, así que la API no cambia de RPC:
  - cada ítem acepta `rebaja bigint` opcional; la clave de línea es `(producto_id, coalesce(rebaja, precio))`;
  - si hay dos líneas con la misma clave → `ITEMS_INVALIDOS`;
  - un `precio` distinto del vigente se acumula en `PRECIO_CAMBIO`, igual que antes; después, cada `rebaja` fuera de rango → `REBAJA_INVALIDA` con detail `{producto_id, nombre, precio, minimo}`;
  - al final, una sola fila de auditoría `venta_con_rebaja` por venta, solo si hay líneas rebajadas. `porcentaje = round((precio_lista − precio_unitario) × 100 / precio_lista, 1)`;
  - una venta repetida (idempotencia) no vuelve a auditar.
- `create or replace function public.reporte_tablero(...)`: agrega `rebajas: {unidades, valor}`, donde `valor = Σ (precio_lista − precio_unitario) × cantidad` y `unidades = Σ cantidad` de las líneas con `precio_unitario < precio_lista`, sin contar ventas anuladas. `por_producto` sigue agrupando por producto: suma las líneas rebajadas y las de precio establecido.
- `resumen_turno`, el cierre y las anulaciones no cambian: trabajan con `ventas.total`, que ya trae la rebaja.
- `shared/src/database.ts` se regenera (`npm run gen:types`).

### 14.3 Errores
| Código | HTTP | Mensaje |
| --- | --- | --- |
| `REBAJA_INVALIDA` | 400 | El precio de rebaja debe ser menor que el precio y no puede rebajar más del 40 %. |

Se agrega al catálogo de `shared/errores.ts`, y la prueba de cobertura de errores lo exige en SQL y en el catálogo.

### 14.4 API (`caja-api`)
- `esquemaItemVenta` (zod) suma `rebaja: montoPositivo.nullish()`, con un `refine` → `REBAJA_INVALIDA` usando `esRebajaValida(precio, rebaja)` contra el precio que envía el cliente. Así se responde rápido; el servidor SQL vuelve a validar contra el precio real.
- La unicidad de `esquemaRegistrarVenta` pasa a ser por `producto_id + (rebaja ?? 'fijo')`.
- `GET /ventas/:id` devuelve `precio_lista` en cada ítem. `GET /exportar` devuelve `precio_lista` en la hoja Ítems.

### 14.5 Web
- **`carrito.ts` (reducer puro):**
  - `ItemCarrito = { producto_id, nombre, precio_lista, rebaja: number | null, cantidad }`;
  - `claveLinea(i) = producto_id + ':' + (rebaja ?? 'fijo')`;
  - `precioCobrado(i) = rebaja ?? precio_lista`.
  - Acciones:
    - `agregar(producto, rebaja?)` suma 1 a la línea con esa clave o crea una nueva;
    - `fijarCantidad(clave, n)` y `quitar(clave)`;
    - `actualizarPrecios(cambios)` cambia `precio_lista` y conserva `rebaja`. Las líneas que quedan fuera de rango se detectan con `lineaInvalida(i)` (derivado, no se guarda).
  - `esCarritoValido` rechaza el formato anterior (`precio`), así que un carrito viejo guardado en el dispositivo se descarta una sola vez.
- **`CuadriculaProductos`:**
  - La tarjeta deja de ser un único `<button>`: es un contenedor con el botón principal (`Agregar {nombre}, {precio}`, igual que hoy) y un botón secundario "Rebaja" (`aria-label="Rebaja para {nombre}"`, 44 px de alto) en la esquina inferior.
  - El contador de la tarjeta suma las unidades de todas las líneas del producto.
  - El precio comparte fila con el botón "Rebaja" (T9.09):
    - en tarjetas de menos de 13rem (las de celular y escritorio), el botón muestra solo el ícono de etiqueta con el tooltip "Rebaja", sigue midiendo 44 × 44 px y conserva su nombre accesible; desde 13rem muestra también el texto "Rebaja";
    - el tamaño de letra del precio usa el ancho de la tarjeta (`container-type: inline-size`) y su número de caracteres: `max(0.625rem, min(0.875rem, (100cqi − --reserva-precio) / (caracteres × 0,6)))`, con `--reserva-precio` = 5rem (solo ícono) o 7,75rem (con texto), que incluye el relleno de la tarjeta. El contenedor es el `div` de la tarjeta: un `<button>` no sirve como contenedor de consulta. Así precios como "$ 1.500.000" caben sin pasar por debajo del botón.
- **`DialogoRebaja` (nuevo):** `Modal` titulado "Rebaja" (hoja en celular).
  - Muestra el nombre y el precio establecido, y un `CampoMonto` "Precio de rebaja" con `data-autofocus` y la ayuda "Entre $mínimo y $precio−1 · rebaja máxima 40 %".
  - En vivo: "Rebaja de $X (N %)".
  - "Agregar" queda deshabilitado mientras `!esRebajaValida`; con Enter se confirma.
- **`PanelCarrito`:**
  - La línea rebajada se titula "Arepa (rebaja $4.000)", nombre que también usan sus `aria-label` (únicos por línea).
  - Lleva la insignia "Rebaja", el precio establecido tachado (`<del>`, con texto oculto "antes") y el precio cobrado.
  - Si la línea es inválida, muestra el error en la línea y deshabilita "Cobrar" (VENTA-08.10).
- **`CobrarModal`:**
  - Bajo el total, si hay rebajas: "Precio establecido ~~$Y~~ · Rebajas −$X".
  - Envía `{producto_id, cantidad, precio: precio_lista, rebaja}`. La firma de idempotencia incluye `rebaja`.
  - `409 PRECIO_CAMBIO` → `actualizarPrecios`. `400 REBAJA_INVALIDA` → cierra el cobro y deja la línea marcada.
- **`DetalleVenta`:** las líneas con `precio_unitario < precio_lista` muestran la insignia "Rebaja" y el precio tachado.
- **Tablero:** nuevo indicador "Rebajas" con el valor `$X` y el detalle "N unidades".
- **Exportar:** la hoja Ítems agrega las columnas "Precio establecido", "Precio cobrado" y "Rebaja" (por unidad).
- **Auditoría:** `ACCIONES.venta_con_rebaja = 'Venta con rebaja'`. `describirAuditoria` arma "Venta #N · Arepa ×2 a $4.000 (antes $5.000, −20 %)".

### 14.6 Pruebas
- **pgTAP `13_rebajas.test.sql`:**
  - borde exacto del 40 % aceptado y un peso menos rechazado;
  - rebaja igual al precio rechazada;
  - líneas fija y rebajada del mismo producto en una venta;
  - dos rebajas distintas en una venta;
  - línea duplicada rechazada;
  - total correcto;
  - fila de auditoría con su detalle, y ninguna en una venta sin rebaja ni en un reintento idempotente;
  - el `check` de la tabla impide un insert directo inválido;
  - tablero `rebajas`.
- **Unitarias:**
  - `rebajas.ts`: tabla de casos que también corre contra SQL;
  - reducer (agrupar o separar líneas, cantidades por clave, actualizar precios conservando la rebaja);
  - zod;
  - `DialogoRebaja`, `PanelCarrito`, `CobrarModal`, `DetalleVenta`, tablero, exportación y textos de auditoría.
- **API:** el esquema y la traducción de `REBAJA_INVALIDA`.
- **E2E `rebajas.spec.ts`** (móvil y escritorio): agregar 2 a precio establecido, 1 con rebaja válida y 1 con otra rebaja → tres líneas → cobrar → el detalle muestra las rebajas → el admin ve la fila en Auditoría y el indicador en el tablero. Además, el intento de una rebaja de más del 40 % mantiene deshabilitado "Agregar".

---

## 15. Inventario — [INV-01..06, VENTA-01.3, VENTA-04.1, ANUL-04.1, REP-04.6, AUD-01, NFR-07]

Esta función se pidió después del despliegue. Todo va en una migración nueva, `20261201001000_inventario.sql`; las ya aplicadas no se editan.

### 15.1 Modelo de datos
```sql
create type public.tipo_mov_inventario as enum ('entrada', 'ajuste', 'venta', 'anulacion');

alter table public.productos
  add column existencias integer not null default 0 check (existencias >= 0);   -- INV-01.1, INV-01.4, INV-01.5

create table public.inventario_movimientos (
  id                  bigint generated always as identity primary key,
  producto_id         uuid not null references public.productos(id),
  tipo                public.tipo_mov_inventario not null,
  cantidad            integer not null check (cantidad <> 0),            -- con signo: venta < 0, entrada > 0
  existencias_despues integer not null check (existencias_despues >= 0),
  venta_id            uuid references public.ventas(id),
  nota                text check (nota is null or char_length(nota) between 1 and 200),
  usuario_id          uuid not null references public.perfiles(id),
  creado_en           timestamptz not null default now(),
  check ((tipo in ('venta', 'anulacion')) = (venta_id is not null)),
  check (tipo <> 'ajuste' or nota is not null)
);
create index inventario_mov_producto_idx on public.inventario_movimientos (producto_id, creado_en desc);
create index inventario_mov_fecha_idx    on public.inventario_movimientos (creado_en);
create index inventario_mov_venta_idx    on public.inventario_movimientos (venta_id) where venta_id is not null;
```
- **Invariante (INV-03.2):** `productos.existencias = Σ inventario_movimientos.cantidad` del producto. Se cumple porque un solo camino escribe las dos tablas, `interno.mover_existencias`. Los productos que ya existen quedan en 0 y sin movimientos, así que también la cumplen.
- **Inmutabilidad (INV-03.3):** `authenticated` no recibe grants de escritura sobre `inventario_movimientos`. Además, un trigger de inmutabilidad como el de `auditoria` (`before update or delete` o `truncate` → `INVENTARIO_INMUTABLE`) protege contra `service_role`.

### 15.2 Nadie escribe `existencias` desde la API (INV-01.3)
- **Grants por columna en `productos`:**
  ```sql
  revoke insert, update on public.productos from authenticated;
  grant insert (id, nombre, categoria, precio, activo, foto_path) on public.productos to authenticated;
  grant update (nombre, categoria, precio, activo, foto_path)     on public.productos to authenticated;
  ```
  - Las políticas RLS de admin no cambian.
  - Un `PATCH` con `existencias` falla con `42501`, que el Worker traduce a `SIN_PERMISO`. Antes, zod ya lo descarta porque el campo no está en el esquema.
  - Las funciones `security definer` (dueño `postgres`) sí escriben la columna.
- **`interno.productos_actualizado_en`:** ahora solo cambia `actualizado_en` si cambió algún campo del catálogo. Sin este ajuste, cada venta "editaría" el producto.
- **`interno.productos_auditoria`:** no cambia. Su lista de campos no incluye `existencias`, así que una venta no genera `producto_actualizado`.

### 15.3 Funciones
- **`interno.mover_existencias(p_producto_id uuid, p_delta integer, p_tipo, p_usuario_id uuid, p_venta_id uuid, p_nota text) returns integer`.**
  - El llamador ya bloqueó la fila con `for update`.
  - La función hace `update productos set existencias = existencias + p_delta … returning existencias`, inserta el movimiento con `existencias_despues` y devuelve las existencias nuevas.
  - Si el resultado fuera negativo, el `check` lo impide. Es la última defensa: las funciones validan antes.
- **`public.registrar_entrada(p_producto_id uuid, p_cantidad integer, p_nota text default null) returns jsonb`** [INV-02.1, INV-02.4..6]
  1. `exigir_admin()`.
  2. Valida `p_cantidad` entre 1 y 99.999 (si no, `CANTIDAD_INVALIDA`) y `p_nota` de hasta 200 caracteres tras `btrim`; una nota vacía se guarda como `null`.
  3. Bloquea el producto con `for update`; si no existe, `NO_ENCONTRADO`.
  4. Llama a `mover_existencias(+p_cantidad, 'entrada')`.
  5. Audita `inventario_entrada` con `{nombre, cantidad, antes, despues, nota}`.
  6. Devuelve `{producto_id, existencias}`.
- **`public.ajustar_existencias(p_producto_id uuid, p_conteo integer, p_motivo text) returns jsonb`** [INV-02.2..6]
  1. `exigir_admin()`.
  2. Valida `p_conteo` entre 0 y 99.999 (si no, `CANTIDAD_INVALIDA`) y el motivo, de 3 a 200 caracteres (si no, `MOTIVO_REQUERIDO`).
  3. Bloquea el producto; si `p_conteo = existencias`, responde `AJUSTE_SIN_CAMBIO`.
  4. Llama a `mover_existencias(p_conteo − existencias, 'ajuste', nota = motivo)`.
  5. Audita `inventario_ajuste` con `{nombre, antes, despues, diferencia, motivo}`.
- **`public.registrar_venta`** se reemplaza con `create or replace` y conserva la firma [INV-04.3, INV-04.4, INV-04.6].
  - **Orden de los errores:** `PRODUCTO_INACTIVO`, después `PRECIO_CAMBIO`, después `REBAJA_INVALIDA`, después `STOCK_INSUFICIENTE`. El stock se revisa al final, con precios ya confirmados.
  - **Existencias:**
    - se agrupan las unidades por `producto_id`, sumando las líneas fija y rebajadas;
    - `select … for update` de esos productos `order by id`, para que dos ventas no se bloqueen en cruz;
    - cada producto con `existencias < pedido` se acumula en `v_faltantes`;
    - si alguno falta, `raise exception 'STOCK_INSUFICIENTE' using detail = {productos:[{producto_id, nombre, disponible, pedido}], nombre, disponible}`, donde `nombre` y `disponible` son los del primer faltante y sirven para el mensaje.
  - **Descuento:** después de insertar la venta y sus ítems, `mover_existencias(−pedido, 'venta', venta_id)` por producto, con `usuario_id` igual al cajero.
  - **Idempotencia:** la rama `repetida` sale antes de este paso, así que un reintento no descuenta dos veces.
- **Trigger `ventas_devolver_existencias`** (`after update of estado on ventas`, cuando `old.estado <> 'anulada' and new.estado = 'anulada'`) [INV-05.1, INV-05.2]
  - Es un solo punto para las dos formas de anular: `resolver_anulacion` con aprobación y `anular_venta`.
  - Devuelve lo que realmente se descontó: `Σ −cantidad` de los movimientos `venta` de esa venta, agrupado por producto y bloqueado `order by producto_id`. Por eso una venta anterior al inventario, que no tiene movimientos, no infla las existencias.
  - Llama a `mover_existencias(+n, 'anulacion', venta_id, usuario = new.anulada_por)`.
  - Las solicitudes y los rechazos no pasan por aquí, y `registrar_movimiento` (devolución) no toca inventario [INV-05.3].
- **`public.reporte_inventario_movimientos(p_desde date, p_hasta date)`** (admin) y la lectura de existencias sirven a la exportación (§15.5). El historial de un producto se lee con `select` por RLS.

### 15.4 Permisos (RLS)
| Tabla | Grant a `authenticated` | Política `select` | Escritura |
| --- | --- | --- | --- |
| `productos` | `select`; `insert` y `update` solo de columnas del catálogo (§15.2) | sin cambios: `ACT and (activo or ADM)`. El cajero lee `existencias` de los activos [INV-06.2] | RLS de admin sin cambios |
| `inventario_movimientos` | `select` | `ADM` [INV-06.2] | ninguna; solo `mover_existencias` |

### 15.5 Errores y auditoría
| Código | HTTP | Mensaje |
| --- | --- | --- |
| `STOCK_INSUFICIENTE` | 409 | No hay suficientes unidades de «{nombre}». Quedan {disponible}. |
| `AJUSTE_SIN_CAMBIO` | 409 | El conteo es igual a las existencias actuales. |
| `CANTIDAD_INVALIDA` | 400 | Escribe una cantidad entera de unidades válida. |
| `INVENTARIO_INMUTABLE` | 400 | Los movimientos de inventario no se pueden modificar. (Lo lanza el trigger de inmutabilidad propio de `inventario_movimientos`.) |

Acciones nuevas de §2.3:

| `accion` | `entidad` | `detalle` |
| --- | --- | --- |
| `inventario_entrada` | producto | `{nombre, cantidad, antes, despues, nota}` |
| `inventario_ajuste` | producto | `{nombre, antes, despues, diferencia, motivo}` |

Las ventas y anulaciones no se duplican en `auditoria`: ya quedan en `inventario_movimientos` y en sus propias acciones.

### 15.6 Microservicio (`caja-api`)
| Método y ruta | Rol | Cuerpo / consulta | Hace | Requisitos |
| --- | --- | --- | --- | --- |
| `GET /v1/productos` | S | sin cambios | Agrega `existencias` a las columnas | INV-04, INV-06.1 |
| `POST /v1/productos` | A | se suma `existencias_iniciales?` (0..99.999) | `insert` y, si el valor es mayor que 0, `rpc registrar_entrada(id, n, 'Existencias iniciales')`. Si la entrada falla, el producto queda creado con 0, se responde el error y el admin lo carga desde Inventario | INV-01.2 |
| `POST /v1/inventario/entradas` | A | `{ producto_id, cantidad, nota? }` | `rpc registrar_entrada` | INV-02.1 |
| `POST /v1/inventario/ajustes` | A | `{ producto_id, conteo, motivo }` | `rpc ajustar_existencias` | INV-02.2 |
| `GET /v1/inventario/movimientos` | A | `producto_id`, `pagina` | `select` con RLS + nombre del usuario y `numero` de la venta, del más reciente al más antiguo | INV-03.4 |
| `GET /v1/exportar/:tabla` | A | `tabla` suma `inventario` (movimientos del rango) y `existencias` (actuales, sin rango) | Filas planas | REP-04.6 |

- Los esquemas zod nuevos van en `shared/src/esquemas.ts`: `esquemaEntrada`, `esquemaAjuste` y `existencias_iniciales` en `esquemaProducto`, todos con los mismos límites que SQL.
- `Producto` (tipo compartido) suma `existencias: number`.

### 15.7 Web
- **Tope en el carrito (INV-04.1, INV-04.2):**
  - **`carrito.ts`:** el reducer sigue sin conocer el stock. Se agregan funciones puras:
    - `unidadesProducto(items, producto_id)`: suma todas las líneas del producto;
    - `excedentes(items, existencias: ReadonlyMap<string, number>)`: lista de `{producto_id, nombre, disponible}` cuyas unidades superan las existencias; un producto que no está en el mapa no se revisa;
    - `mensajeTope(nombre, disponible)`: "Solo quedan N unidades de «X».", "Solo queda 1 unidad de «X»." o "No quedan unidades de «X».";
    - `textoQuedan(nombre, disponible)`: la misma frase sin "Solo", para el aviso de la línea.
  - **`CarritoProvider`:**
    - guarda en memoria (no en el dispositivo) un mapa de existencias que `VentaPage` actualiza con `actualizarExistencias(productos)` cada vez que llega la lista de productos;
    - `puedeAgregar(producto)` dice si cabe una unidad más sin cambiar el carrito (lo usa el botón Rebaja);
    - `agregar(producto, rebaja?)` y `fijarCantidad(clave, n)` devuelven `{ ok: true } | { ok: false, mensaje }` y no cambian el estado si se pasaría del tope;
    - la pantalla muestra el mensaje en un toast;
    - `hayInvalidas` también es verdadero si `excedentes` no está vacío.
  - **`CuadriculaProductos`:** las tarjetas no muestran el número (decisión P14). El botón "Rebaja" revisa el tope antes de abrir el diálogo.
  - **`PanelCarrito`:** si un producto queda en `excedentes` después de refrescar (INV-04.5), la primera línea del producto muestra `role="alert"` con "Quedan N unidades de «X». Ajusta la cantidad." y "Cobrar" se deshabilita.
  - **`CobrarModal`:**
    - con `409 STOCK_INSUFICIENTE`: toast con el mensaje, invalidar `['productos']` y cerrar el cobro; el carrito se conserva y las líneas quedan marcadas;
    - con éxito: también invalidar `['productos']`, para que el tope siga las existencias reales.
- **Pestaña Inventario (INV-06):**
  - Ruta `/inventario`, rol mínimo cajero, sin `RequiereTurno`, en el menú de todos los roles.
  - Carpeta `web/src/features/inventario/` (`api.ts`, `InventarioPage.tsx`, `DialogosInventario.tsx` con los tres diálogos):
    - **`InventarioPage`:**
      - buscador (misma normalización que la venta), filtro por categoría e interruptor "Solo agotados";
      - una lista de filas (`<li aria-label={nombre}>`) en todos los anchos, con nombre, categoría y existencias (`.cifra`, a la derecha); en escritorio las acciones quedan en la misma fila;
      - ordenada por nombre; la consulta espera al perfil para saber si pide `todos=1`;
      - insignias "Agotado" (peligro) e "Inactivo", con texto;
      - el cajero usa `GET /productos` (solo activos) y no ve acciones; el admin usa `todos=1` y cada fila tiene "Entrada", "Ajuste" e "Historial".
    - **`DialogoEntrada`:** cantidad (`CampoNumero`, `data-autofocus`), nota opcional y la vista previa en vivo "15 → 25".
    - **`DialogoAjuste`:** muestra las existencias actuales, pide el conteo físico, muestra la diferencia en vivo ("−3" o "+2", con signo y texto) y pide el motivo obligatorio. "Guardar" queda deshabilitado si no hay cambio.
    - **`DialogoHistorial`:** lista paginada con tipo ("Entrada", "Ajuste", "Venta #N", "Anulación venta #N"), cantidad con signo, existencias resultantes, usuario, fecha y nota.
  - Tras una entrada o un ajuste, se invalidan `['productos']` y `['inventario', producto_id]` (INV-06.4).
- **`ProductoFormPage`:**
  - al crear: campo "Existencias iniciales" (opcional, 0 por defecto);
  - al editar: solo lectura "Existencias: N", con un enlace a Inventario.
- **Auditoría (`textosAuditoria.ts`):**
  - "Entrada de inventario" → "Arepa: +10 (5 → 15) · nota";
  - "Ajuste de inventario" → "Arepa: 15 → 12 (−3) · motivo".
- **Exportar:**
  - hoja "Inventario": fecha, producto, tipo, cantidad, existencias después, usuario y nota o "Venta #N";
  - hoja "Existencias": producto, categoría, estado y existencias;
  - `hayDatos` no cuenta la hoja "Existencias", porque no depende del rango: un rango sin movimientos sigue avisando que no hay datos (REP-04.4).

### 15.8 Pruebas
- **pgTAP `14_inventario.test.sql`:**
  - el grant por columna: `authenticated`, incluso admin, no puede `update existencias` (`42501`);
  - entrada y ajuste: validaciones, `SIN_PERMISO` para el cajero, `AJUSTE_SIN_CAMBIO`, producto inactivo permitido, filas de auditoría;
  - la venta descuenta y crea un movimiento por producto, también con líneas fija y rebajada del mismo producto;
  - `STOCK_INSUFICIENTE` con su detalle, sumando todas las líneas;
  - `PRECIO_CAMBIO` gana sobre `STOCK_INSUFICIENTE`;
  - un reintento idempotente no descuenta;
  - las anulaciones directa y aprobada devuelven unidades, y la solicitud, el rechazo y la devolución no;
  - anular una venta sin movimientos (anterior al inventario) no suma;
  - la invariante Σ movimientos = existencias después de todo lo anterior;
  - los movimientos son inmutables;
  - una venta no cambia `actualizado_en` ni genera `producto_actualizado`.
- **Ajustes a lo existente:**
  - `pruebas.crear_producto` (en `_ayudas.psql`) recibe `p_existencias default 1000` y las carga con `mover_existencias`, para que las pruebas anteriores sigan vendiendo;
  - `seed.sql` hace lo mismo con los productos de ejemplo;
  - `e2e/ayudas.ts`: `crearProducto` acepta `existencias` (por defecto 100).
- **API:** los esquemas, las rutas nuevas con su rol y la traducción de `STOCK_INSUFICIENTE`, `AJUSTE_SIN_CAMBIO` y `CANTIDAD_INVALIDA`.
- **Unitarias (web):**
  - `excedentes` y `mensajeTope`;
  - el provider rechaza pasar del tope al tocar, en una rebaja y al escribir la cantidad;
  - `PanelCarrito` marca los excedentes;
  - `CobrarModal` con `STOCK_INSUFICIENTE`;
  - `InventarioPage` por rol (el cajero sin acciones ni inactivos);
  - los diálogos de entrada y ajuste, el historial, el formulario de producto, los textos de auditoría y la exportación.
- **E2E `inventario.spec.ts`:**
  1. El admin crea un producto con 3 existencias iniciales, registra una entrada de 2 y un ajuste a 4 con motivo, y revisa el historial.
  2. El cajero lo ve en solo lectura.
  3. En la venta, una unidad fija y otra rebajada, más dos fijas, llegan al tope; la quinta se rechaza con "Solo quedan 4…".
  4. Se cobra; Inventario muestra "Agotado".
  5. El admin anula la venta y las existencias vuelven a 4.
- **Cierre (preferencia del usuario):** sin capturas de pantalla como prueba. La última tarea entrega una guía de verificación manual de los casos de uso en `specs/verificacion-inventario.md`.

### 15.9 Despliegue
- La migración deja todos los productos en 0, así que en producción **ninguno se puede vender hasta que el admin registre sus entradas** (INV-01.4). La guía de verificación incluye ese paso inicial.
- `npm run gen:types` regenera `shared/src/database.ts`.

---

## 16. Reinicio de datos de prueba — [NFR-13, ANUL-04.2, INV-03.3]

> `[CAMBIO: PROMO, §18.3]` El reinicio también vacía `public.promociones`.

Pedido después de la fase 10. Borra los datos de operación de producción y conserva `perfiles`, los usuarios de Auth y la `auditoria`.

### 16.1 Función SQL `interno.reiniciar_datos(p_ejecutado_por text, p_corrida text) returns jsonb`
Migración nueva `20261201001100_reinicio.sql`. Es `security definer`, con dueño `postgres`.

Pasos, en la transacción de la llamada:
1. **Valida** que `p_ejecutado_por` y `p_corrida` no estén vacíos (`DATOS_INVALIDOS`).
2. **Cuenta** las filas de `ventas`, `venta_items`, `pagos`, `turnos`, `movimientos`, `productos` e `inventario_movimientos`, para la constancia.
3. **Desactiva** el trigger `inventario_mov_sin_truncate`, que impide vaciar los movimientos de inventario (INV-03.3).
4. **Vacía las tablas:** `truncate pagos, venta_items, inventario_movimientos, movimientos, ventas, turnos, productos restart identity;`
   - sin `cascade`: están todas las tablas que apuntan a estas, así que si alguna vez otra tabla las referencia, el `truncate` falla en lugar de borrarla en silencio;
   - `restart identity` reinicia `ventas.numero`, así que la siguiente venta es la #1 (NFR-13.6);
   - `perfiles` y `auditoria` no están en la lista. La auditoría solo referencia `perfiles` (`usuario_id`); `entidad_id` no es una llave foránea, así que sus registros siguen siendo válidos.
5. **Reactiva** el trigger.
6. **Inserta la constancia** (NFR-13.10): `insert into auditoria (usuario_id, accion, entidad, entidad_id, detalle)`, con:
   - `usuario_id = null` (lo lanzó el sistema desde GitHub);
   - `accion = 'datos_reiniciados'` y `entidad = 'sistema'`;
   - `detalle = {ejecutado_por, corrida, borrados: {ventas, venta_items, pagos, turnos, movimientos, productos, inventario_movimientos}}`.
7. **Devuelve** `{borrados}`.

Si algo falla, la transacción revierte todo, también la desactivación del trigger: el DDL es transaccional en Postgres (NFR-13.9, NFR-13.11).

`revoke execute … from public, anon, authenticated, service_role` (NFR-13.12). Solo la ejecuta `postgres` por conexión directa a la base: la API no tiene un camino hasta ella.

### 16.2 Workflow `.github/workflows/reiniciar-datos.yml`
- **Disparo:** solo `workflow_dispatch` (NFR-13.1), con dos entradas:
  - `confirmacion` (texto): debe ser exactamente `REINICIAR`;
  - `alcance` (opciones `todo` o `solo_archivos`): `solo_archivos` sirve para reintentar el borrado de archivos si falló después de vaciar las tablas, sin volver a tocarlas.
- **Concurrencia:** grupo `produccion`, el mismo de `ci-cd.yml`, para que nunca corra a la vez que una migración o un despliegue.
- **Job `confirmar`** (sin secretos): falla con un mensaje claro si `confirmacion != 'REINICIAR'`. Así no se pide aprobación ni se toca nada (NFR-13.2).
- **Job `reiniciar`** (`needs: confirmar`, `environment: reinicio`): el entorno exige la aprobación del dueño antes de empezar (NFR-13.3). Pasos:
  1. `npm ci`, y `supabase link --project-ref $SUPABASE_PROJECT_REF --password $SUPABASE_DB_PASSWORD`.
  2. **Respaldo** (NFR-13.4, NFR-13.5), con `set -euo pipefail`:
     - `supabase db dump --linked --data-only --schema public -f respaldo/datos.sql`. Solo `public`: los archivos y sus filas de `storage.objects` vuelven con `storage cp`, y restaurar ambos duplicaría esas filas;
     - por cada bucket: si `storage ls -r --output-format json` (leído con `jq`) dice que tiene archivos, `supabase storage cp -r ss:///<bucket> respaldo --experimental --linked`, que deja `respaldo/<bucket>/…`. Si listar falla, el respaldo se detiene;
     - `tar czf - respaldo | gpg --batch --yes --pinentry-mode loopback --symmetric --cipher-algo AES256 --passphrase-fd 0 …`, con la clave tomada de `RESPALDO_CLAVE`, sin pasarla por la línea de comandos;
     - si `RESPALDO_CLAVE` está vacía, el paso falla antes de respaldar;
     - `actions/upload-artifact` sube **solo** el `.gpg`, con `retention-days: 7`; el respaldo sin cifrar se borra del runner.

     Si algo de esto falla, el job se detiene y no se borra nada.
  3. **Tablas** (solo con `alcance = todo`): `psql "$URL" -v ON_ERROR_STOP=1 -v actor="$ACTOR" -v corrida="$CORRIDA"`, con el SQL por la entrada estándar: `select interno.reiniciar_datos(:'actor', :'corrida');`.
     - `URL` es `supabase/.temp/pooler-url`, que `supabase link` deja en el modo sesión (puerto 5432); la contraseña llega por `PGPASSWORD`.
     - `ACTOR` (`github.actor`) y `CORRIDA` (la URL de la corrida) llegan como variables de entorno y se citan con `:'…'`; nunca se concatenan en el SQL. Por eso el SQL va por la entrada estándar y no con `-c`, donde `psql` no reemplaza variables.
  4. **Archivos** (NFR-13.8): **archivo por archivo**, nunca `storage rm -r ss:///<bucket>`. Probado en local: esa orden borra el bucket entero, con su configuración (público, tamaño máximo y tipos permitidos), y la subida de fotos dejaría de funcionar.
     - Por bucket: `storage ls -r … --output-format json`, y `jq` normaliza cada ruta a `ss:///<bucket>/<carpeta>/<archivo>`, porque contra producción la CLI devolvió rutas sin la `/` inicial (primer uso real, T11.04). Luego `xargs -r -n 50 npx supabase storage rm --experimental --linked --yes`, sin `-r`.
     - Va después de confirmar las tablas porque Storage no es transaccional. Si falla, se reintenta con `alcance = solo_archivos`.
     - **Comprobación final** con `psql`: los dos buckets existen en `storage.buckets` y no quedan filas en `storage.objects` de esos buckets; si no, el job falla y pide reintentar.
  5. **Resumen:** escribe en `$GITHUB_STEP_SUMMARY` las filas borradas y el nombre del artefacto de respaldo.
- **Permisos:** `contents: read`. No usa la llave `service_role`: la CLI la obtiene en el momento con `SUPABASE_ACCESS_TOKEN` para las órdenes de Storage, así que no se agrega ningún secreto nuevo con esa llave (NFR-06).

### 16.3 Preparación en GitHub (una vez, la hace el dueño)
1. **Crear el entorno:** en Settings → Environments, crear `reinicio` y, en *Required reviewers*, agregarse uno mismo.
2. **Agregar los secretos** en ese entorno:
   - `RESPALDO_CLAVE`: una frase larga que guardas fuera de GitHub, por ejemplo en tu gestor de contraseñas. Sin ella, el respaldo no se puede abrir.
   - `SUPABASE_ACCESS_TOKEN` y `SUPABASE_DB_PASSWORD`, si hoy solo están en el entorno `produccion`.
3. **Variable:** `SUPABASE_PROJECT_REF` debe estar disponible para el entorno; ya existe a nivel de repositorio.

### 16.4 Restaurar un respaldo (si hiciera falta)
1. **Descifrar:** `gpg -d respaldo-<corrida>.tar.gz.gpg | tar xz` (pide la clave).
2. **Restaurar las tablas:** `psql "$URL" -f respaldo/datos.sql`, sobre las tablas vacías.
3. **Restaurar los archivos:** `supabase storage cp -r respaldo/productos ss:/// --experimental --linked`, y lo mismo para `recibos`. Con destino `ss:///`, cada archivo vuelve a `/<bucket>/<carpeta>/<archivo>`; el ida y vuelta se probó en local.

Estos pasos quedan en `specs/reinicio-datos.md`, junto con el procedimiento para lanzar el workflow.

### 16.5 Web
- `ACCIONES.datos_reiniciados = 'Reinicio completo de datos'`.
- `describirAuditoria` arma: "Reinicio completo de datos por @usuario · 120 ventas, 8 productos, 15 turnos, … borrados". El enlace a la corrida va como texto.
- Nada más cambia. Después del reinicio:
  - un turno abierto deja de existir: la app pide abrir uno nuevo (TURNO-01);
  - un carrito guardado en el dispositivo con productos borrados se rechaza al cobrar con `PRODUCTO_INACTIVO`.

  Se recomienda lanzarlo cuando nadie esté vendiendo.

### 16.6 Pruebas
- **pgTAP `15_reinicio.test.sql`:**
  1. Prepara productos, ventas con rebaja, pagos, turnos, egresos, una devolución, movimientos de inventario y auditoría.
  2. Llama a `interno.reiniciar_datos('dueño', 'https://…')` y comprueba:
     - las 7 tablas quedan vacías;
     - `perfiles` y `auth.users` conservan las mismas filas;
     - la auditoría conserva todos sus registros anteriores, más uno `datos_reiniciados` con el detalle y los conteos exactos;
     - la siguiente venta es la #1;
     - el trigger de inmutabilidad vuelve a funcionar (`truncate` y `delete` de `inventario_movimientos` → `INVENTARIO_INMUTABLE`);
     - `authenticated` y `service_role` no pueden ejecutarla (`42501`);
     - un argumento vacío → `DATOS_INVALIDOS`, sin borrar nada.
- **Web:** el texto de auditoría de `datos_reiniciados`.
- **Workflow:** una prueba de Vitest revisa la estructura del archivo como texto, y la sintaxis se comprueba con `ruby -ryaml`. No se agrega `actionlint` ni un parser de YAML como dependencia. El workflow se revisa a mano y se prueba en el primer uso real con su respaldo. Para un ensayo sin riesgo, la guía incluye correrlo con una confirmación incorrecta y comprobar que el job `confirmar` falla y no se pide aprobación.

---

## 17. Tema claro y oscuro, acento morado — [NFR-14, NFR-05.1, NFR-02]

Pedido después de la fase 11. Reemplaza el "tema oscuro único" de §8.11: la estructura (capas, tipografía, componentes) se mantiene, cambian los valores de los tokens según el tema.

### 17.1 Tokens
- Los nombres de los tokens se conservan, así que las pantallas no cambian de clases:
  - `marca` es el relleno del acento (botón principal);
  - `marca-oscura` es el acento como texto, enlace, casilla o borde activo;
  - `marca-suave` es el fondo activo;
  - `sobre-marca` es el texto sobre el relleno.
- **Dos tokens nuevos:**
  - `marca-hover`: el fondo del botón principal al pasar el mouse. Hoy es `marca-oscura`, que en claro es un morado oscuro y no se lee con `sobre-marca`.
  - `foco`: el anillo de foco y el borde de foco de los campos. En claro, el pastel no llega a 3:1 sobre blanco.
- **Estructura CSS** (`index.css`):
  - `@theme { … }` lleva los valores **oscuros**, que son los de por defecto;
  - `:root[data-tema='claro'] { … }` redefine las mismas variables con los valores claros. Tailwind v4 genera las utilidades con `var(--color-…)`, así que no hace falta duplicar clases;
  - `color-scheme: dark` por defecto y `light` en `[data-tema='claro']` (NFR-14.9);
  - `@custom-variant dark (&:where([data-tema='oscuro'], [data-tema='oscuro'] *));` sirve solo para excepciones, como la intensidad de sombras y velos.

| Token | Oscuro | Claro | Uso |
| --- | --- | --- | --- |
| `fondo` | `#0b0c0e` | `#f6f5fa` | Lienzo |
| `superficie` / `-2` / `-3` | `#141519` / `#1c1d22` / `#25262c` | `#ffffff` / `#f3f1f8` / `#e9e6f2` | Capas |
| `linea` | `rgb(255 255 255 / 0.08)` | `rgb(23 20 31 / 0.10)` | Bordes finos (decorativos) |
| `borde` | `#6b7079` | `#7f7a8c` | Bordes de controles (≥ 3:1) |
| `texto` / `-suave` / `-tenue` | `#f4f5f6` / `#a1a6ae` / `#8d929b` | `#17141f` / `#4d4858` / `#5c5768` | Jerarquía de texto |
| `marca` | `#b6a3f2` | `#c3b1f6` | Relleno del acento (morado pastel) |
| `marca-hover` | `#cbbdf8` | `#b09bee` | Relleno al pasar el mouse |
| `marca-oscura` | `#cbbdf8` | `#6545c0` | Acento como texto y controles |
| `marca-suave` | `#221c38` | `#ece6fc` | Fondo activo |
| `sobre-marca` | `#1a1033` | `#22154a` | Texto sobre el relleno |
| `foco` | `#b6a3f2` | `#6545c0` | Anillo de foco |
| `peligro` / `-suave` / `sobre-peligro` | `#f87171` / `#3a1517` / `#2b0a0a` | `#c62828` / `#fdecec` / `#ffffff` | Faltante, error |
| `exito` / `-suave` | `#4ade80` / `#0f2a1a` | `#1f7a3d` / `#e6f4ea` | Cuadre, activo; deja de ser el acento (NFR-14.7) |
| `alerta` / `-suave` | `#fbbf24` / `#3a2a08` | `#8a5a00` / `#fdf3dc` | Sobrante, aviso |

Los valores se comprobaron con la fórmula de WCAG:
- todos los pares de texto de la prueba de contraste dan ≥ 4,5:1 en los dos temas;
- `borde` da ≥ 3,38:1 y `foco` ≥ 5,9:1 sobre las superficies.

### 17.2 Ajustes de clases (pocos)
- `Boton` primario y el enlace de `ResumenTurnoPage`: `hover:bg-marca-oscura` pasa a `hover:bg-marca-hover`.
- `:focus-visible` y `focus:border-marca` (buscador de la venta) pasan a usar `foco`.
- `accent-marca` (casillas) pasa a `accent-marca-oscura`, para que la casilla marcada se vea en claro.
- `LoginPage`: el título `text-marca` pasa a `text-marca-oscura`.
- Sombras de avisos y del contador de la tarjeta: `shadow-black/40` pasa a `shadow-black/15 dark:shadow-black/40`.
- El velo de los modales (`bg-black/60`) se queda igual en los dos temas.
- También pasan a `foco` el borde de foco de `Campo` (todos los campos), y a `marca-oscura` el borde del indicador de carga (`Cargando`), para que se vean sobre blanco.

### 17.3 Preferencia y aplicación
- **`web/src/lib/tema.ts`:**
  - `type Preferencia = 'sistema' | 'claro' | 'oscuro'`; `CLAVE_TEMA = 'caja:tema'`;
  - `leerPreferencia(almacen)`: un valor desconocido o un error de almacenamiento cuentan como `'sistema'`;
  - `resolverTema(pref, prefiereOscuro)` devuelve `'claro' | 'oscuro'`;
  - `aplicarTema(tema)` fija `document.documentElement.dataset.tema` y el `content` de `<meta name="theme-color">` (el `fondo` del tema).
- **`TemaProvider`** (en `App`, por encima del router, así que también cubre el login):
  - guarda la preferencia;
  - escucha `matchMedia('(prefers-color-scheme: dark)')` y, con `'sistema'`, reaplica al cambiar el dispositivo (NFR-14.2);
  - `useTema()` expone `{ preferencia, tema, elegir(pref) }`;
  - `elegir` guarda la preferencia en el dispositivo y la aplica (NFR-14.4).
- **Sin destello** (NFR-14.5): la CSP solo permite scripts propios (`script-src 'self'`), así que no puede ser un script en línea.
  - `web/public/tema.js` es un script clásico (no módulo) que se carga en `<head>` antes del CSS y del bundle: lee `caja:tema`, resuelve con `matchMedia` y aplica `data-tema` y `theme-color`;
  - envuelve todo en `try/catch`: si falla, queda el oscuro de `@theme`;
  - una prueba ejecuta `tema.js` en jsdom con las mismas entradas que `lib/tema.ts`, para que no se separen;
  - el `globPatterns` de Workbox ya incluye `*.js`, así que queda en caché para usarse sin conexión.
- **`index.html`:** `<meta name="theme-color">` inicial oscuro (`tema.js` lo corrige) y `<script src="/tema.js"></script>`.
- **Un solo `theme-color`:** `vite-plugin-pwa` inyectaba un segundo `<meta name="theme-color">` desde el manifiesto, después de `tema.js`, y la barra podía quedar oscura en modo claro. Se desactiva con `pwaAssets.injectThemeColor: false` (lo detectó el E2E).
- **Manifiesto:** `theme_color` y `background_color` siguen en el fondo oscuro, porque el manifiesto admite un solo valor y el icono es oscuro. La barra del sistema la ajusta la etiqueta meta.

### 17.4 Selector arriba a la derecha (NFR-14.3) `[CAMBIO tras revisar la fase 12: antes iba en el menú con nombres]`
- **`SelectorTema`:**
  - es un `role="radiogroup"` con `aria-label="Tema"` y tres `role="radio"` **solo con ícono**: monitor ("Sistema"), sol ("Claro") y luna ("Oscuro");
  - cada opción lleva `aria-label` con su nombre y `title` como descripción emergente; con "Sistema", el `title` dice "Sistema (ahora claro)" u "(ahora oscuro)";
  - cada opción mide 44 × 44 px; solo la activa entra en el orden de tabulación y las flechas mueven la selección;
  - la opción activa usa `bg-marca-suave text-marca-oscura`.
- **Dónde va:**
  - **Celular (< 1024 px):** en la barra superior, a la derecha, entre la marca y "Menú". Por debajo de 380 px, el texto "Menú" se oculta a la vista; el botón conserva su nombre accesible y sus tres rayas.
    - **`SelectorTemaCompacto`** `[CAMBIO tras desplegar la fase 14: con la campana, el radiogroup de 3 botones cortaba "Kioski" a 390 px]`: un solo botón de 44 px de alto con el ícono de la preferencia actual y una flecha, `aria-label="Tema: <nombre>"`, `title` como en el radiogroup, `aria-haspopup="menu"` y `aria-expanded`.
      - Abre un `role="menu"` (`aria-label="Tema"`) bajo el botón, alineado a la derecha, con tres `role="menuitemradio"` (ícono + nombre; "Sistema" suma "ahora claro/oscuro") y `aria-checked` en la elegida.
      - Al abrir, el foco va a la opción elegida; flechas arriba/abajo (y Inicio/Fin) mueven el foco; Enter, espacio o clic eligen y cierran; Esc, Tab o tocar fuera cierran. Al cerrar, el foco vuelve al botón.
      - Campana (solo admins) y tema van en **un mismo grupo** con un borde y una línea divisoria entre los dos (`[🔔 | 🖥 ▾]`); dentro del grupo, los botones no llevan borde propio.
    - El ingreso y el escritorio conservan el radiogroup de tres botones.
  - **Escritorio:** una barra superior delgada sobre el contenido (`h-16`, como la cabecera de la barra lateral, con borde inferior) con el selector a la derecha.
    - En Venta, el grid y la columna del carrito pasan de `h-dvh` a `h-[calc(100dvh-4rem)]` (`sticky top-16`), para que el total y "Cobrar" sigan visibles sin desplazar.
    - Un selector flotante taparía acciones que ya viven arriba a la derecha, como "Nuevo producto" o "Vaciar".
  - **Ingreso:** fijo arriba a la derecha (`fixed top-3 right-3`). En el DOM va al final, para que el primer Tab llegue a "Usuario" (lo detectó el E2E de teclado).
- El menú ya no lleva el selector.

### 17.5 Icono
- La fuente es `public/icono.png` (1024 × 1024): la imagen de marca Kioski (sombrero, "K" con kiosco y el nombre) en morado sobre azul noche `#17132a` `[CAMBIO: antes public/icono.svg]`.
  - Es un cuadrado sin esquinas redondeadas ni blancas: Android, iOS y el escritorio aplican cada uno su propio redondeo.
- Los PNG (64, 192, 512, maskable, `apple-touch-icon` y `favicon.ico`) los genera `vite-plugin-pwa` (`pwaAssets`) desde esa imagen en cada compilación; no están en el repositorio.
  - `maskable` lleva 15 % de margen y fondo `#17132a`: el recorte circular de Android no corta el nombre.
  - `apple-touch-icon` y los demás, sin margen y con el mismo fondo.
- `icono.png` (~600 KB) no se precarga en el service worker (`globIgnores`): solo sirve de fuente.
- **Dentro de la app:** la marca del menú usa `/pwa-64x64.png` (32 px) en lugar de la "K" de texto, y el ingreso muestra `/pwa-192x192.png` (112 px) sobre el título. Ambos con `alt=""`: el texto "Kioski" ya nombra la app.
- `marca.test.ts` falla si la imagen falta o tiene esquinas claras, porque el generador solo advierte y la compilación seguiría sin iconos.

### 17.6 Pruebas
- **`contraste.test.ts`:** lee los dos bloques (`@theme` y `[data-tema='claro']`) y aplica a cada tema los mismos pares, más tres:
  - `sobre-marca` sobre `marca-hover`;
  - `marca-oscura` sobre `superficie` y `superficie-2` (texto y casillas);
  - `foco` ≥ 3:1 sobre `fondo`, `superficie` y `superficie-2`.
  También comprueba que el bloque claro redefine **todos** los tokens de color del oscuro, para que ninguno quede con el valor del otro tema.
- **`tema.test.ts`:**
  - `leerPreferencia`, con valores válidos, desconocidos y almacenamiento que falla;
  - `resolverTema`;
  - `TemaProvider`: sigue al sistema y reacciona al cambio del `matchMedia` falso; con "Claro" u "Oscuro" ignora el sistema; recuerda la elección;
  - `tema.js` en jsdom da el mismo resultado que `lib/tema.ts` para cada combinación.
- **`AppShell` e ingreso:** el selector está en la barra superior (no en el menú) para cajero y admin, y en la pantalla de ingreso; marca la opción activa con `aria-checked` y cambia `data-tema`; con "Sistema" el `title` dice el tema actual.
- **E2E `tema.spec.ts`** (móvil y escritorio):
  1. Con `colorScheme: 'light'` emulado, `data-tema` es `claro` desde la carga y el fondo de `body` es claro.
  2. Con `'dark'`, es `oscuro`.
  3. Elegir "Oscuro" en el selector de arriba con el sistema claro, recargar: sigue `oscuro`, sin pasar por `claro`. Se revisa el atributo en `DOMContentLoaded`, antes de que cargue el bundle.
  4. Volver a "Sistema" retoma el tema del dispositivo.
- **Cierre:** sin capturas. Una guía corta de verificación manual en `specs/verificacion-tema.md`.

### 17.7 Nombre "Kioski" (NFR-02.1, REP-04.3) `[NUEVO tras revisar la fase 12]`
- **Dónde aparece:**
  - `index.html`: `<title>` y `apple-mobile-web-app-title`;
  - manifiesto: `name` y `short_name`;
  - `Marca` de `AppShell`: letra "K" y texto "Kioski";
  - título de la pantalla de ingreso;
  - `libro.creator` del Excel, y el archivo exportado pasa a llamarse `kioski_<desde>_<hasta>.xlsx`.
- **Qué no cambia:** las claves internas del almacenamiento (`caja:tema`, `caja:refresh`, `carrito:<uid>`), el nombre del repositorio y los dominios. Cambiarlas cerraría las sesiones y borraría carritos y preferencias guardadas.
- Las pruebas que esperan el título "Caja" pasan a "Kioski".

---

## 18. Promociones por producto — [PROMO-01..05, VENTA-01.2, VENTA-04.3, REP-02.6, REP-04.5, AUD-01]

Cambio pedido después del despliegue. Todo va en una migración nueva, `20261201001200_promociones.sql`; las ya aplicadas no se editan.

### 18.1 Modelo único: paquetes
Los dos tipos se reducen a la misma cosa, una lista de **paquetes** `{cantidad, precio}` (precio total del paquete), más la unidad suelta a precio establecido, que siempre existe:

| Tipo | Se guarda | Paquetes |
| --- | --- | --- |
| `lleva_paga` (2x1, 3x2, …) | `lleva` N (2–10), `paga` M (1 – N−1) | `[{N, M × precio}]`, calculado con el precio vigente: sigue al precio si este cambia (PROMO-01.1) |
| `escala` | `escala`: 1 a 10 filas `{cantidad 2–99, precio}`, cantidades sin repetir | las filas tal cual; la fila de 1 no se guarda, es el precio establecido |

Regla de validez (PROMO-01.2): cada paquete cumple `0 < precio < cantidad × precio establecido`. En `lleva_paga` se cumple siempre por construcción.

### 18.2 Cálculo: la combinación más barata (PROMO-03.1)
- Programación dinámica sobre `n` unidades (n ≤ 999, a lo sumo 11 paquetes): `mejor[0] = 0`; `mejor[i] = min(mejor[i − c] + p)` sobre los paquetes `(c, p)` con `c ≤ i`, incluida la unidad `(1, precio)`.
- **Desempate determinista:** con el mismo total gana el paquete de mayor cantidad. Así el "armado" sale igual en SQL y en TypeScript.
- Resultado: `{ total, armado: [{cantidad, precio, veces}] }`, ordenado de mayor a menor cantidad. Si el armado solo usa unidades sueltas, la línea **no** lleva promoción (`promocion = null` al guardar).
- La misma función vive en dos sitios, con una tabla de casos compartida que corre en ambos (igual que las rebajas, §14.1). La tabla es `CASOS_PROMOCION` en `promociones.ts`; una prueba de `shared` comprueba que `16_promociones.test.sql` trae cada caso:
  - SQL: `interno.paquetes_promocion(p_precio bigint, p_promo public.promociones) returns jsonb` y `interno.precio_con_promocion(p_precio bigint, p_promo public.promociones, p_cantidad integer) returns jsonb` (`stable`).
  - TypeScript: `shared/src/promociones.ts` → `paquetesPromocion(precio, promo)`, `precioConPromocion(precio, promo, cantidad)`, `etiquetaPromocion(precio, promo)` ("2x1", "3x2", "Lleva 4 paga 3", "3 por $ 38.000"), `describirArmado(armado)` ("3 por $ 38.000 + 1 × $ 15.000"; un 2x1 doble: "2x1 × 2"), `esPromocionValida(precio, promo)` con los errores por fila.
- Ejemplos de la tabla (los de PROMO-03.1): escala 15.000 / 2 = 28.000 / 3 = 38.000 → 4 = 53.000 `[3, 1]`, 5 = 66.000 `[3, 2]`, 6 = 76.000 `[3, 3]`; 2x1 a 15.000 → 3 = 30.000 `[2, 1]`; promoción inactiva → `n × precio`.

### 18.3 Migración `20261201001200_promociones.sql`
```sql
create table public.promociones (
  producto_id    uuid primary key references public.productos(id),
  tipo           text not null check (tipo in ('lleva_paga', 'escala')),
  lleva          integer,
  paga           integer,
  escala         jsonb,
  activa         boolean not null default true,
  actualizada_en timestamptz not null default now(),
  actualizada_por uuid references public.perfiles(id),
  constraint promociones_forma check (
    (tipo = 'lleva_paga' and lleva between 2 and 10 and paga between 1 and lleva - 1 and escala is null)
    or (tipo = 'escala' and lleva is null and paga is null
        and jsonb_typeof(escala) = 'array' and jsonb_array_length(escala) between 1 and 10))
);

alter table public.venta_items add column promocion jsonb;   -- copia: {tipo, lleva, paga, escala, armado}
alter table public.venta_items drop constraint venta_items_subtotal,
  add constraint venta_items_subtotal check (
    (promocion is null and subtotal = cantidad * precio_unitario)
    or (promocion is not null and precio_unitario = precio_lista and subtotal > 0 and subtotal < cantidad * precio_lista));
```
- En una línea con promoción, `precio_unitario = precio_lista` y el valor real está en `subtotal`. Así:
  - las rebajas siguen siendo las líneas con `precio_unitario < precio_lista` (§14), sin mezclarse;
  - el descuento por promoción es `cantidad × precio_lista − subtotal` donde `promocion is not null`;
  - `venta_items_linea_unica (venta_id, producto_id, precio_unitario)` sigue sirviendo: un producto tiene a lo sumo una línea a precio establecido, con o sin promoción.
- El contenido de `escala` (filas enteras, cantidades 2–99 sin repetir, precios válidos contra el precio vigente) lo valida `interno.validar_promocion(p_precio bigint, p_promo public.promociones)`, que lanza `PROMOCION_INVALIDA` con detail `{filas: [{cantidad, precio, maximo}]}`. La usan:
  - `guardar_promocion`;
  - un trigger `before update of precio on public.productos` (PROMO-01.3): si el producto tiene escala y el precio nuevo la invalida, rechaza el cambio con el mismo error. No mira si la promoción está activa: una inactiva también debe quedar válida para poder prenderla.
- **Permisos:** RLS con `select` para `authenticated` (el cajero la necesita en Venta); sin `insert`, `update` ni `delete` desde la API. Solo escriben las funciones:
  - `public.guardar_promocion(p_producto_id uuid, p_tipo text, p_lleva integer, p_paga integer, p_escala jsonb, p_activa boolean) returns public.promociones`: admin o superadmin (`SIN_PERMISO` si no), bloquea la fila del producto `for update`, valida, hace upsert, normaliza la escala (ordenada por cantidad) y audita.
  - `public.quitar_promocion(p_producto_id uuid)`: mismas reglas; si no había promoción, no hace nada ni audita.
  - Activar o desactivar es `guardar_promocion` con otro `p_activa`.
  - Auditoría `promocion_cambiada` (PROMO-02.6) con `{producto_id, nombre, anterior, nueva}`, donde cada uno es la promoción en JSON o `null`. Si nada cambió, no audita.
- **`registrar_venta`** (`create or replace`, misma firma):
  - Cada ítem acepta `subtotal bigint` opcional: el total que el cliente espera para esa línea.
  - Orden de validaciones: `PRODUCTO_INACTIVO` → `PRECIO_CAMBIO` → `REBAJA_INVALIDA` → **`PROMOCION_CAMBIO`** → `STOCK_INSUFICIENTE` → pagos.
  - Para la línea sin rebaja de un producto con promoción activa, calcula `interno.precio_con_promocion` leyendo `promociones` después de bloquear el producto (como `guardar_promocion` también lo bloquea, no hay carreras).
  - Si el `subtotal` enviado no coincide con el calculado, o falta y la promoción aplica → `PROMOCION_CAMBIO` con detail `{cambios: [{producto_id, nombre, promocion (actual o null), subtotal}]}`, acumulando todos los productos, igual que `PRECIO_CAMBIO`.
  - Las líneas con rebaja ignoran la promoción (PROMO-03.3).
  - Inserta la línea con `subtotal` calculado y `promocion = {tipo, lleva, paga, escala, armado}` solo si el armado usa algún paquete; el total de la venta es `Σ subtotal`.
  - La auditoría `venta_con_rebaja` no cambia; las promociones no auditan por venta (PROMO-05.5).
- **`reporte_tablero`:** agrega `promociones: {unidades, valor}` con `valor = Σ (cantidad × precio_lista − subtotal)` y `unidades = Σ cantidad` de las líneas con `promocion is not null` en ventas no anuladas. `por_producto` ya suma `subtotal`, así que no cambia.
- **Reinicio (§16):** `interno.reiniciar_datos` agrega `public.promociones` al `truncate` y a los conteos (`'promociones'`). Sin `cascade`, por eso es obligatorio: la nueva clave foránea hacia `productos` haría fallar el reinicio. La guía `specs/reinicio-datos.md` la menciona en "Se borra".
- Anulaciones, `resumen_turno` y cierre no cambian: trabajan con `ventas.total` y los movimientos de inventario.
- `shared/src/database.ts` se regenera.

### 18.4 Errores
| Código | HTTP | Mensaje |
| --- | --- | --- |
| `PROMOCION_INVALIDA` | 400 | Cada paquete de la promoción debe costar menos que sus unidades a precio normal. |
| `PROMOCION_CAMBIO` | 409 | La promoción de un producto cambió. Revisa el nuevo total. |

Se agregan a `shared/errores.ts`; la prueba de cobertura los exige en SQL y en el catálogo.

### 18.5 Microservicio (`caja-api`)
- **Esquemas zod** (`shared/esquemas.ts`):
  - `esquemaPromocion`: unión por `tipo` (`lleva_paga` con `lleva`/`paga`; `escala` con 1–10 filas `{cantidad, precio}` sin cantidades repetidas) más `activa`.
  - `esquemaItemVenta` suma `subtotal: montoPositivo.optional()`.
- **Rutas:**
  - `PUT /v1/productos/:id/promocion` → `guardar_promocion`; responde la promoción.
  - `DELETE /v1/productos/:id/promocion` → `quitar_promocion`; 204.
  - `GET /v1/productos` y `GET /v1/productos/:id` incluyen `promocion` (embebida con `promociones(tipo, lleva, paga, escala, activa)`, o `null`).
  - `PATCH /v1/productos/:id` traduce `PROMOCION_INVALIDA` del trigger al cambiar el precio.
  - `GET /v1/ventas/:id` y `GET /v1/reportes/exportar` devuelven `subtotal` y `promocion` de cada ítem.
- **Tipos** (`shared/tipos.ts`): `Promocion`, `Producto.promocion: Promocion | null`, `ItemVenta.promocion`.

### 18.6 Web
- **Carrito (`carrito.ts`):**
  - `ItemCarrito` suma `promocion: Promocion | null`, copiada del producto al agregar (solo en la línea a precio establecido; las rebajas la llevan en `null`).
  - `subtotalLinea(i)` = `precioConPromocion(precio_lista, promocion, cantidad).total` si la línea es fija y la promoción está activa; si no, `precioCobrado(i) × cantidad`. `totalCarrito` pasa a sumar `subtotalLinea`.
  - `promocionadoCarrito(items)` = `Σ (cantidad × precio_lista − subtotalLinea)` de las líneas con promoción aplicada; `rebajadoCarrito` no cambia.
  - `agregar(producto, rebaja?)`: si no hay rebaja y la promoción activa es `lleva_paga`, suma `lleva` unidades; si no, 1 (PROMO-04.2, PROMO-04.3).
  - `actualizarPrecios` sigue igual y se suma `actualizarPromociones(cambios)`, que cambia la `promocion` de las líneas a precio establecido (si nada cambió, devuelve el mismo arreglo). Lo usan `PROMOCION_CAMBIO` y el refresco de la lista de productos (`actualizarExistencias` también pasa la promoción vigente).
  - `promocion` es opcional en `ItemCarrito`: `esCarritoValido` acepta un carrito guardado sin ella, así que no se pierde lo que estaba en curso al actualizar la app.
- **Tope (INV-04):** `puedeAgregar` recibe cuántas unidades se piden. En un 2x1 con 1 sola unidad disponible, agrega 1 y avisa "Solo quedan 1 unidades de «X»: la promoción no se completa" (con el plural correcto); con 0, el aviso de siempre.
- **`CuadriculaProductos`:** insignia de texto en la esquina superior de la tarjeta (`etiquetaPromocion`), con `bg-marca` y texto `sobre-marca`; el nombre accesible del botón principal suma la oferta: "Agregar Pulsera, $ 15.000, promoción 3 por $ 38.000". En un 2x1, el contador de la tarjeta muestra las unidades reales.
- **`PanelCarrito`:** en la línea con promoción aplicada:
  - insignia "Promo";
  - total de la línea y, tachado, `cantidad × precio_lista` (`<del>` con texto oculto "antes");
  - debajo, `describirArmado`.
  - Con promoción pero sin paquete aplicado (1 pulsera), la línea se ve normal y suma una pista: "Lleva 2 por $ 28.000".
- **`CobrarModal`:**
  - bajo el total, lo que aplique: "Precio establecido ~~$Y~~ · Rebajas −$X · Promociones −$Z";
  - envía `subtotal` en cada ítem; la firma de idempotencia lo incluye;
  - `409 PROMOCION_CAMBIO` → `actualizarPromociones(cambios)`, aviso "Nuevo total: $N" y el cobro sigue abierto para confirmar, igual que `PRECIO_CAMBIO`.
- **Producto, pestañas "Datos" y "Promoción"** (`ProductoFormPage`):
  - `role="tablist"` con dos `role="tab"` y flechas; la pestaña activa va en la URL (`?pestana=promocion`) para volver a ella al recargar.
  - En un producto nuevo, "Promoción" está deshabilitada con la pista "Guarda el producto para agregar una promoción".
- **`PestanaPromocion`** (nueva, `features/productos/PestanaPromocion.tsx`):
  - Sin promoción: dos botones, "Lleva N, paga M" y "Precio por cantidad".
  - **Lleva N, paga M:** atajos "2x1" y "3x2" y dos campos numéricos (N 2–10, M 1–N−1).
  - **Precio por cantidad:** la fila "1 unidad = precio establecido" fija, filas editables (cantidad y `CampoMonto` precio total), "Agregar fila" (máximo 10) y quitar fila. Un solo encabezado visible ("Cantidad", "Precio total") sobre una grilla fija (`5.5rem · 1fr · 44 px`); las etiquetas por fila ("Cantidad de la fila N") quedan solo para lectores de pantalla (`Campo` con `etiquetaOculta`), así no se parten en dos líneas y las columnas quedan alineadas `[CAMBIO tras revisar la fase 13]`. Cada fila muestra su precio por unidad ("$ 12.667 c/u") y el error en línea si no cumple PROMO-01.2, con el máximo.
  - Interruptor "Promoción activa" (`role="switch"`).
  - **Vista previa** (PROMO-02.3): tabla de 1 a 6 unidades con total, armado y ahorro, calculada con `precioConPromocion`.
  - "Guardar" (deshabilitado mientras haya errores) y "Quitar promoción" con confirmación.
  - Al guardar o quitar, invalida las consultas de productos (lista y venta) y vuelve a la lista de productos, igual que al guardar los datos `[CAMBIO tras revisar la fase 13]`.
- **Lista de productos:** insignia "2x1", "3x2" o "Promo" en los que tienen promoción activa (PROMO-02.5).
- **Formulario Datos:** si guardar el precio devuelve `PROMOCION_INVALIDA`, muestra "La promoción tiene filas que quedarían más caras que el precio nuevo: ajústalas primero" con enlace a la pestaña Promoción.
- **`DetalleVenta`:** las líneas con `promocion` muestran la insignia "Promo", el subtotal, el total a precio establecido tachado y el armado guardado.
- **Tablero:** indicador "Promociones" con `$X` y "N unidades", junto al de rebajas.
- **Exportar:** en la hoja Ítems, la columna "Subtotal" pasa a llamarse "Total línea" (`subtotal`), y se suman "Promoción" (`describirArmado` de la copia guardada) y "Descuento promoción".
- **Auditoría:** `ACCIONES.promocion_cambiada = 'Promoción cambiada'`. `describirAuditoria` arma "Pulsera · sin promoción → 2 por $ 28.000, 3 por $ 38.000 (activa)" o "Pulsera · 2x1 desactivada".

### 18.7 Pruebas
- **pgTAP `16_promociones.test.sql`:**
  - forma de la tabla (`check`), RLS de lectura y escritura solo por funciones;
  - `guardar_promocion` y `quitar_promocion`: permisos (cajero → `SIN_PERMISO`), validación por fila (borde: precio = `cantidad × precio` rechazado, un peso menos aceptado), upsert, activar y desactivar, auditoría con anterior y nueva, y nada auditado si no cambia;
  - trigger del precio: un cambio que invalida la escala se rechaza, uno válido pasa, `lleva_paga` nunca bloquea;
  - `precio_con_promocion`: la tabla de casos compartida;
  - `registrar_venta`: escala 1–6 unidades, 2x1 par e impar, línea rebajada más línea con promoción del mismo producto (la rebaja no cuenta), `PROMOCION_CAMBIO` por promoción editada, desactivada o `subtotal` ausente, una venta sin paquete aplicado guarda `promocion null`, total y `check` de `venta_items`, existencias descontadas;
  - anulación: devuelve las unidades y el tablero excluye el descuento;
  - `reporte_tablero.promociones`;
  - reinicio: `15_reinicio` cuenta y vacía `promociones`.
- **Unitarias:**
  - `shared/promociones.ts`: tabla compartida, desempate, etiquetas, armado y validez;
  - zod;
  - reducer (2x1 agrega 2, escala recalcula, rebaja aparte, `actualizarProductos`, carrito antiguo sin `promocion`);
  - tope del 2x1 con 1 unidad;
  - `PestanaPromocion` (atajos, filas, errores, vista previa, guardar y quitar);
  - pestañas del producto;
  - `CuadriculaProductos`, `PanelCarrito`, `CobrarModal` (`PROMOCION_CAMBIO`), `DetalleVenta`, tablero, exportación y textos de auditoría.
- **API:** rutas de promoción (admin sí, cajero `SIN_PERMISO`), producto con `promocion` embebida, `subtotal` en la venta y traducción de los dos errores.
- **E2E `promociones.spec.ts`** (móvil y escritorio): el admin configura la escala de pulseras y un 2x1 en otro producto → en Venta, 4 pulseras = $53.000 y un toque en el 2x1 agrega 2 por el precio de 1 → cobrar → el detalle muestra las promociones → el tablero muestra el descuento.

---

## 19. Notificaciones a los admins — [NOTIF-01..05, NFR-11.4, NFR-13.6, REP-01]

Cambio pedido después de la fase 13. Va en una migración nueva, `20261201001300_notificaciones.sql`; las ya aplicadas no se editan. Tres piezas:

```
cajero ──POST /movimientos o /solicitar-anulacion──▶ caja-api ──RPC──▶ Postgres
                                                        │          trigger: una fila en `notificaciones`
                                                        │          por admin (misma transacción, NOTIF-01.4)
                                                        └─ waitUntil: enviarPush() ──▶ servicio push del navegador
                                                                                        (FCM, Mozilla, Apple)
admin ◀── service worker: showNotification ──────────────────────────────────────────────┘
  └─ toca ──▶ /admin/pendientes?notificacion=<id> ──▶ resalta la solicitud (NOTIF-04)
  └─ campana (polling 60 s, junto al contador de pendientes) ──▶ GET /v1/notificaciones
```

### 19.1 Modelo de datos
```sql
create table public.notificaciones (
  id              uuid primary key default gen_random_uuid(),
  destinatario_id uuid not null references public.perfiles(id),
  tipo            text not null check (tipo in ('egreso_pendiente', 'anulacion_solicitada')),
  movimiento_id   uuid references public.movimientos(id),
  venta_id        uuid references public.ventas(id),
  origen_id       uuid not null references public.perfiles(id),   -- quien registró o solicitó
  titulo          text not null,                                  -- "Egreso pendiente"
  cuerpo          text not null,                                  -- "$ 25.000 · Bolsa de hielo · Andrés Ríos"
  creada_en       timestamptz not null default now(),
  leida_en        timestamptz,
  resuelta_en     timestamptz,                                    -- copia del resultado de la solicitud
  resultado       text check (resultado in ('aprobada', 'rechazada')),
  resuelta_por    uuid references public.perfiles(id),
  push_enviado_en timestamptz,                                    -- marca del envío (19.4)
  constraint notificaciones_solicitud check (
    (tipo = 'egreso_pendiente' and movimiento_id is not null and venta_id is null)
    or (tipo = 'anulacion_solicitada' and venta_id is not null and movimiento_id is null)),
  constraint notificaciones_resuelta check ((resuelta_en is null) = (resultado is null))
);
create index notificaciones_bandeja_idx on public.notificaciones (destinatario_id, creada_en desc);
create index notificaciones_movimiento_idx on public.notificaciones (movimiento_id) where movimiento_id is not null;
create index notificaciones_venta_idx on public.notificaciones (venta_id) where venta_id is not null;
create index notificaciones_creada_idx on public.notificaciones (creada_en);

create table public.suscripciones_push (
  id          uuid primary key default gen_random_uuid(),
  usuario_id  uuid not null references public.perfiles(id),
  endpoint    text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh      text not null check (char_length(p256dh) between 80 and 100),
  auth        text not null check (char_length(auth) between 16 and 30),
  creada_en   timestamptz not null default now()
);
create index suscripciones_push_usuario_idx on public.suscripciones_push (usuario_id);
```
- El resultado se **copia** en la notificación en lugar de leerse de la solicitud. Una anulación rechazada que se vuelve a pedir (NOTIF-01.6) reutiliza la misma venta, así que su estado actual no dice nada de la notificación vieja. Con la copia, cada notificación guarda el resultado de su propia solicitud.
- El texto se arma una sola vez en SQL. `interno.formato_cop(bigint) returns text` da `$ 25.000`: separador de miles con punto, sin depender de `lc_numeric`.
  - Cuerpo de un egreso: `<monto> · <concepto> · <nombre>`.
  - Cuerpo de una anulación: `Venta #<numero> · <total> · <motivo> · <nombre>`.
  - El concepto y el motivo se recortan a 80 caracteres con "…".

### 19.2 Triggers y funciones
- **`interno.notificar_admins(p_tipo, p_movimiento_id, p_venta_id, p_origen_id, p_titulo, p_cuerpo)`**:
  - inserta una fila por cada perfil con `rol in ('admin','superadmin') and activo` y `id <> p_origen_id`;
  - antes borra las notificaciones con `creada_en < now() - interval '30 days'` (NOTIF-05.5). No hace falta `pg_cron` y se aprovecha el índice por fecha.
- **Disparadores** (`security definer`, `set search_path = ''`):
  - `after insert on movimientos` cuando `new.tipo = 'egreso' and new.estado = 'pendiente'` → `egreso_pendiente` (NOTIF-01.1). Un egreso autoaprobado de un admin nace `aprobado` y no dispara nada (NOTIF-01.3). Las devoluciones de un cajero son egresos pendientes, así que también notifican.
  - `after update of estado on ventas` cuando pasa a `anulacion_solicitada` → `anulacion_solicitada`, excluyendo a `new.solicitada_por` (NOTIF-01.2, NOTIF-01.6).
  - `after update of estado on movimientos` cuando `old.estado = 'pendiente'` y `after update of estado on ventas` cuando `old.estado = 'anulacion_solicitada'`:
    - ponen `resuelta_en`, `resultado`, `resuelta_por` y `leida_en = coalesce(leida_en, now())` en las notificaciones sin resolver de esa solicitud, para todos los destinatarios (NOTIF-02.6);
    - `resuelta_por` sale de `revisado_por`; en una anulación aprobada sale de `anulada_por` y en una rechazada de `rechazada_por`.
  - `after update of rol, activo on perfiles` cuando deja de ser admin activo → borra sus `suscripciones_push` (NOTIF-03.8). Sus notificaciones quedan, pero la RLS ya no se las muestra.
- **RPC** (`public`, `security definer`, todas con `interno.usuario_operativo()` + `interno.exigir_admin` salvo la indicada):

| Función | Qué hace |
| --- | --- |
| `mis_notificaciones(p_limite int default 30) returns jsonb` | Últimas `p_limite` (1–50) del llamador, con `origen_nombre`, `resuelta_por_nombre`, `numero` de la venta, y `sin_leer` total. |
| `notificacion(p_id uuid) returns jsonb` | Una notificación del llamador (o `NO_ENCONTRADO`); la usa Pendientes al llegar desde un toque. |
| `marcar_notificaciones_leidas(p_ids uuid[] default null) returns integer` | `null` = todas las del llamador. Solo filas propias; devuelve cuántas cambió. |
| `contar_notificaciones() returns integer` | No leídas del llamador. |
| `guardar_suscripcion_push(p_endpoint text, p_p256dh text, p_auth text) returns void` | Upsert por `endpoint`. Si el endpoint era de otro usuario (celular compartido), pasa a ser del llamador. |
| `borrar_suscripcion_push(p_endpoint text) returns void` | **Cualquier usuario autenticado** (el cerrar sesión de un cajero no debe fallar). Borra solo si es suya; si no existe, no hace nada. |

- **RLS:**
  - `notificaciones`: `select` solo con `destinatario_id = auth.uid()` y rol admin activo; sin `insert`, `update` ni `delete` desde la API.
  - `suscripciones_push`: RLS activada **sin ninguna política** para `authenticated`. Solo la escriben las funciones de arriba y solo la lee `service_role` (19.4). Así ninguna respuesta lleva suscripciones de otros (NFR-05.2).
- **Reinicio (§16):** `interno.reiniciar_datos` agrega `public.notificaciones` al `truncate` y a los conteos. Va antes de `movimientos` y `ventas` por las claves foráneas. `suscripciones_push` se conserva (NFR-13.6) y `specs/reinicio-datos.md` lo menciona.
- Ninguna de estas tablas audita (NOTIF-05.7). `shared/src/database.ts` se regenera.

### 19.3 Errores
No hay códigos nuevos:
- un cajero que llama a las RPC de notificaciones o a `guardar_suscripcion_push` recibe `SIN_PERMISO`;
- una notificación ajena o inexistente da `NO_ENCONTRADO`;
- las formas inválidas dan `VALIDACION`.

### 19.4 Envío push desde el Worker
- **Sin dependencias nuevas:** `api/src/lib/webpush.ts` implementa el estándar con Web Crypto, que existe en Workers y en Node 20:
  - **VAPID (RFC 8292):** JWT ES256 con `aud` = origen del endpoint, `exp` = ahora + 12 h y `sub` = `VAPID_SUBJECT`. Cabecera `Authorization: vapid t=<jwt>, k=<llave pública>`.
  - **Cifrado `aes128gcm` (RFC 8291):** ECDH P-256 con una llave efímera por mensaje y HKDF-SHA-256 → CEK y nonce, un solo registro con relleno `0x02`. Cabeceras `Content-Encoding: aes128gcm`, `TTL: 86400`, `Urgency: high` y `Topic: <tipo>-<id de la solicitud>`; el `Topic` reemplaza un mensaje pendiente de la misma solicitud (NOTIF-03.4).
  - La función recibe la sal y la llave efímera inyectables, para probarla con el **vector de prueba del apéndice A de RFC 8291** byte a byte.
- **Contenido** (JSON, cifrado):
  `{ titulo, cuerpo, url: "/admin/pendientes?notificacion=<id>", tag: "<tipo>-<id de la solicitud>", notificacion_id }`
- **`api/src/lib/notificar.ts` → `enviarPendientes(env, solicitud)`**, con `solicitud = { movimiento_id } | { venta_id }`:
  1. Con `clienteServicio(env)` lee las notificaciones de esa solicitud con `push_enviado_en is null`, junto con las `suscripciones_push` de sus destinatarios. Es la única lectura nueva con `service_role` (NFR-11.4 `[CAMBIO: NOTIF]`). Ocurre solo después de que la RPC del usuario terminó bien, y filtra por la solicitud que esa RPC acaba de crear, nunca por datos del cliente.
  2. Envía en paralelo con `Promise.allSettled` y un `AbortSignal.timeout(5000)` por envío.
  3. Si la respuesta es 404 o 410, borra esa suscripción (NOTIF-03.6). Otro error solo se registra como `push_fallido` con el código HTTP y el host del endpoint, nunca el endpoint completo ni las llaves (NOTIF-05.4).
  4. Pone `push_enviado_en = now()` en esas notificaciones, para que un reintento no las mande dos veces.
- **Quién lo llama:**
  - `POST /v1/movimientos` cuando la respuesta trae `tipo = 'egreso' and estado = 'pendiente'`;
  - `POST /v1/ventas/:id/solicitar-anulacion` siempre que tenga éxito.
  - Lo hacen con `c.executionCtx.waitUntil(enviarPendientes(...).catch(registrarFallo))`: la respuesta al cajero sale sin esperar el push y un fallo nunca la cambia (NOTIF-03.5). En las pruebas de Node, donde no hay `executionCtx`, un `alFondo(c, promesa)` la espera.
  - Si faltan las llaves VAPID, como en un entorno local sin configurar, `enviarPendientes` no hace nada y la campana sigue funcionando.
- **Llaves:**
  - secretos del Worker `VAPID_PUBLIC_KEY` (base64url, 65 bytes sin comprimir) y `VAPID_PRIVATE_KEY` (base64url, 32 bytes `d`);
  - variable `VAPID_SUBJECT = "https://caja-project.pages.dev"` en `wrangler.toml`, sin correo personal.
  - `npm run vapid -w api` (`api/scripts/vapid.mjs`) genera un par e imprime los comandos `wrangler secret put`. Las de desarrollo van en `api/.dev.vars`, ignorado por git, y `.dev.vars.example` lleva solo los nombres.
  - En producción, el dueño las sube una vez (§19.9). Si se cambian, las suscripciones existentes dejan de servir y cada admin debe activarlas otra vez.

### 19.5 Microservicio (`caja-api`)
- **`api/src/rutas/notificaciones.ts`** (todas con `autenticacion`):

| Ruta | RPC | Respuesta |
| --- | --- | --- |
| `GET /v1/notificaciones` | `mis_notificaciones(30)` | `{ items: Notificacion[], sin_leer }` |
| `GET /v1/notificaciones/:id` | `notificacion` | `Notificacion` |
| `POST /v1/notificaciones/leidas` `{ ids?: uuid[] (1–50) }` | `marcar_notificaciones_leidas` | `{ cambiadas }` |
| `GET /v1/push/llave` | — | `{ llave_publica }` o `{ llave_publica: null }` si no hay VAPID |
| `PUT /v1/push/suscripcion` `{ endpoint, keys: { p256dh, auth } }` | `guardar_suscripcion_push` | 204 |
| `DELETE /v1/push/suscripcion` `{ endpoint }` | `borrar_suscripcion_push` | 204 |

- `GET /v1/reportes/pendientes/contador` pasa a responder `{ total, notificaciones }`, con `contar_pendientes` y `contar_notificaciones` en paralelo. Así la campana no suma peticiones al polling de 60 s que ya existe (§7.5). El cliente sigue leyendo `total`.
- **Esquemas zod** (`shared/esquemas.ts`):
  - `esquemaSuscripcionPush`: endpoint `https://`, a lo sumo 1000 caracteres, y llaves base64url con las longitudes del 19.1;
  - `esquemaMarcarLeidas`.
- **Tipos** (`shared/tipos.ts`): `Notificacion` = `{ id, tipo, movimiento_id, venta_id, numero, titulo, cuerpo, origen_nombre, creada_en, leida_en, resuelta_en, resultado, resuelta_por_nombre }`.
- `Bindings` suma `VAPID_PUBLIC_KEY?`, `VAPID_PRIVATE_KEY?` y `VAPID_SUBJECT?`.
- Los cuerpos con endpoints no se registran: el middleware `registro` ya omite cuerpos, y se agrega una prueba.

### 19.6 Service worker
- Se mantiene `generateSW`. Workbox carga un archivo propio con `workbox.importScripts: ['sw-notificaciones.js']`, servido desde `web/public/` y precargado.
- **`web/public/sw-notificaciones.js`** (JavaScript plano, sin build):
  - `push`:
    - lee el JSON y hace `showNotification(titulo, { body: cuerpo, tag, renotify: true, icon: '/pwa-192x192.png', badge: '/pwa-64x64.png', data: { url } })`;
    - en paralelo, `postMessage({ tipo: 'notificacion' })` a las ventanas abiertas, para refrescar la campana y la bandeja (NOTIF-03.9);
    - si el JSON viene mal, muestra "Kioski · Tienes una solicitud pendiente" con `url = /admin/pendientes`.
  - `notificationclick`:
    - cierra la notificación y busca una ventana del mismo origen;
    - si la hay, le hace `focus()` y `postMessage({ tipo: 'abrir', url })`, y la app navega dentro de la SPA sin recargar (NOTIF-04.2);
    - si no la hay, `clients.openWindow(url)`.
  - `pushsubscriptionchange`: vuelve a suscribirse con la misma llave (`oldSubscription.options.applicationServerKey`) y avisa a las ventanas con `postMessage({ tipo: 'suscripcion' })`.
    - El service worker no tiene la sesión del usuario (el token vive en la memoria de la app), así que **no llama a la API**. La app registra la suscripción nueva con `sincronizarPush` al recibir ese aviso o la próxima vez que se abra (19.7) `[CAMBIO en T14.04]`.
  - Solo abre rutas propias (`/…`); si el contenido trae otra URL, abre `/admin/pendientes`.

### 19.7 Web
- **`features/notificaciones/`:**
  - `api.ts`: `apiNotificaciones` y las claves de TanStack Query.
  - `push.ts`: funciones puras más un envoltorio fino del navegador:
    - `estadoPush()` → `'no-soportado' | 'ios-sin-instalar' | 'bloqueado' | 'inactivo' | 'activo'`. iOS se detecta por `navigator.standalone === false` en iPhone o iPad, o por la falta de `PushManager` fuera de modo standalone. Se prueba con un `navigator` falso.
    - `activarPush(cliente)`: `Notification.requestPermission()` (solo desde el clic, NOTIF-03.2) → `GET /v1/push/llave` → `registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })` → `PUT /v1/push/suscripcion`.
    - `desactivarPush(cliente)`: `subscription.unsubscribe()` → `DELETE`.
    - `sincronizarPush(cliente)`: si el navegador tiene una suscripción, la vuelve a guardar. Es idempotente y se llama al abrir la campana.
  - **`Campana.tsx`** en el encabezado de `AppShell`, a la izquierda del selector de tema, solo si `tieneRol(perfil.rol, 'admin')`:
    - botón con ícono de campana, `aria-label="Notificaciones, N sin leer"` y un número sobre el ícono si `N > 0` (99+ como tope);
    - abre un panel (popover en escritorio, hoja inferior a pantalla completa en móvil, con `Modal`) con:
      - "Marcar todas como leídas";
      - la lista: punto "Nueva" con texto oculto para lectores de pantalla, título, cuerpo, "hace 5 min" (`Intl.RelativeTimeFormat('es')`) y la insignia "Pendiente", o "Aprobada · Laura Gómez" / "Rechazada · Laura Gómez";
      - "No tienes notificaciones" cuando está vacía;
      - al pie, el bloque del estado push con el texto y la acción de NOTIF-03.7.
    - La lista se pide al abrir (`GET /v1/notificaciones`), no en el polling.
    - Tocar un ítem navega a `/admin/pendientes?notificacion=<id>` y cierra el panel.
  - **Número:** sale del mismo `useQuery` del contador de pendientes (`clavesPendientes.contador`). Ya refresca cada 60 s y con `refetchOnWindowFocus` (NOTIF-02.2).
  - **`EscuchaServiceWorker`**, montado en `AppShell`, escucha los mensajes del SW:
    - `notificacion` → invalida las consultas `clavesPendientes.contador`, `clavesPendientes.lista` y `notificaciones`;
    - `abrir` → `navigate(url)`. Si hay un cobro en curso (`cobroEnCurso`), espera a que termine, igual que el aviso de actualización (NFR-02.3).
    - `suscripcion` → `sincronizarPush`.
  - **Al abrir la app** (montaje de `AppShell` de un admin), `sincronizarPush` vuelve a guardar la suscripción del navegador, si la hay. Es una petición por apertura y cubre las suscripciones renovadas con la app cerrada.
- **Pendientes** (`PendientesPage`) con `?notificacion=<id>`:
  1. `GET /v1/notificaciones/:id` y `POST /leidas { ids: [id] }`.
  2. Si sigue pendiente y está en la lista, resalta la fila: `ring-2 ring-marca`, la insignia "Nueva", `scrollIntoView({ block: 'center' })` y el foco en la fila (`tabIndex=-1`, `aria-describedby` hacia la insignia). La lista ya está ordenada; si la fila no ha llegado todavía, por ejemplo con la bandeja en caché, se refresca la lista una vez.
  3. Si ya está resuelta, muestra el aviso `info` "Esta solicitud ya fue revisada por <nombre>: <aprobada | rechazada>." y deja la bandeja normal (NOTIF-04.4).
  4. Si da `NO_ENCONTRADO`, por ejemplo porque se borró en un reinicio, muestra "La notificación ya no existe." y la bandeja.
  5. El resaltado vive en el estado de la página: se va al resolver esa fila o al salir (NOTIF-04.6). Se quita `?notificacion` de la URL con `replace`, para que recargar no repita el aviso.
- **`InvitacionPush`** (NOTIF-03.10 `[NUEVO tras desplegar la fase 14]`), montada en `AppShell` solo para admins:
  - al montarse calcula `estadoPush()` y pide la llave (`clavesNotificaciones.llave`, la misma consulta de la campana);
  - se muestra con `Modal` si el estado es `inactivo`, hay llave, no hay cobro en curso y `caja:push-pospuesto` (en `almacenLocal`, por dispositivo) no tiene una fecha de menos de 7 días;
  - texto: "Te avisamos al momento cuando un cajero registre un egreso o pida anular una venta, aunque Kioski esté cerrado.";
  - **Activar** llama a `activarPush` dentro del toque (iOS solo deja pedir el permiso así): `activo` → aviso de éxito; `bloqueado` → aviso "Las bloqueaste en el navegador: actívalas en los ajustes de Kioski."; `sin-llave` → aviso de no disponible. En todos los casos se cierra;
  - **Ahora no** guarda la fecha en `caja:push-pospuesto` y se cierra; Esc o la X cuentan igual.
- **Campana:** "Marcar todas como leídas" va en una línea (`text-sm`, sin partirse) y solo se muestra si hay alguna sin leer `[CAMBIO tras desplegar la fase 14]`.
- **Sin sesión** (NOTIF-04.3): `RequiereSesion` ya guarda `desde` con la búsqueda incluida y el ingreso vuelve allí. Un cajero que llega con esa URL cae en `RequiereRol` (NOTIF-04.5).
- **Cerrar sesión** (`SesionProvider.salir`):
  - antes de `apiAuth.salir`, hace `desactivarPush` con `catch` silencioso y un límite de 3 s, para no bloquear la salida (NOTIF-03.8);
  - el servidor también borra las suscripciones si el usuario pierde el rol (19.2).

### 19.8 Pruebas
- **pgTAP `17_notificaciones.test.sql`:**
  - forma y `check` de las tablas;
  - egreso de cajero → una fila por admin y superadmin activo; ninguna para admins inactivos ni cajeros; el texto con `formato_cop`;
  - egreso de admin (autoaprobado), ingreso, anulación directa y revisión → ninguna notificación (NOTIF-01.3);
  - solicitud de anulación: excluye a quien la pide; volver a pedirla tras un rechazo crea filas nuevas y no toca las viejas (NOTIF-01.6);
  - si la solicitud falla (`TURNO_CERRADO`), no queda ninguna fila (NOTIF-01.4);
  - resolver un egreso o una anulación copia el resultado y `resuelta_por`, y marca leídas las de todos;
  - RLS: un admin no ve las de otro; el cajero no ve nada y recibe `SIN_PERMISO` en las RPC;
  - `marcar_notificaciones_leidas`: con ids ajenos no cambia nada;
  - `suscripciones_push`: `authenticated` no puede leerla ni escribirla directamente; `guardar` hace upsert y reasigna el endpoint; un cajero no puede guardar pero sí borrar; pasar a cajero o desactivar borra las suscripciones;
  - limpieza de más de 30 días;
  - `15_reinicio`: vacía `notificaciones` y conserva `suscripciones_push`.
- **API:**
  - `webpush.test.ts`: el vector de RFC 8291, apéndice A (cifrado byte a byte con sal y llave efímera fijas), más un JWT VAPID verificado con la llave pública;
  - `notificaciones.test.ts`, con un servidor push falso:
    - rutas y permisos;
    - un egreso de cajero produce un envío por cada suscripción de admin, con las cabeceras `TTL`, `Topic` y `Urgency`;
    - un 410 borra la suscripción;
    - un 500 o un tiempo agotado no cambia la respuesta 201;
    - sin VAPID no se envía nada;
    - `push_enviado_en` evita duplicados;
    - el contador devuelve `notificaciones`;
    - los logs no incluyen el endpoint.
- **Web (Vitest):**
  - `push.ts`: cada estado, activar y desactivar con fakes;
  - `Campana`: número, accesibilidad, lista, marcar todas, estados push, oculta para el cajero;
  - `PendientesPage` con `?notificacion`: resalta y enfoca, "ya revisada", "ya no existe";
  - `EscuchaServiceWorker`;
  - salir desactiva el push;
  - `sw-notificaciones.js`, evaluado con un `self` falso: `push`, contenido inválido, clic con y sin ventana abierta.
- **E2E `notificaciones.spec.ts`** (móvil y escritorio): el cajero registra un egreso → el admin, en otro contexto, ve "1" en la campana tras el refresco → abre la campana, toca la notificación → Pendientes con la fila resaltada y enfocada → la aprueba → en la campana aparece "Aprobada · …".
  - El push real no se prueba en E2E: Playwright no tiene un servicio push.
  - El flujo push se comprueba a mano en un celular, con la guía `specs/verificacion-notificaciones.md` (Android Chrome, iPhone instalado y PC).

### 19.9 Despliegue
- **Una vez, antes del primer despliegue con push:** `npm run vapid -w api` y luego `npx wrangler secret put VAPID_PUBLIC_KEY --env production` y `VAPID_PRIVATE_KEY`, como los secretos de Supabase (§12.1).
  - Si no están, todo funciona salvo el envío push: la llave pública responde `null` y la campana dice "Notificaciones no disponibles todavía".
  - El CI no necesita estas llaves: las pruebas generan las suyas.
- El orden del CI/CD no cambia: migración → API → web.

---

## 20. Cobrar por encima del precio establecido — [VENTA-09, REP-02.7, REP-04.5, AUD-01, NFR-13.6]

Cambio pedido después de desplegar la fase 14. Reutiliza el camino de la rebaja (VENTA-08): el ítem sigue mandando `rebaja` con el precio cobrado, y ahora ese precio puede ser mayor que el establecido. No cambia la firma de ninguna RPC ni el contrato de `POST /ventas`.

### 20.1 Regla del rango
- Precio cobrado válido: `minimo ≤ cobrado ≤ maximo` y `cobrado ≠ precio`, con `minimo = ⌈precio × 0,6⌉` (§14.1) y `maximo = precio × 2` (aumento máximo del 100 %).
- Un `cobrado > precio` además exige el ajuste `permitir_aumento` prendido.
- Misma regla en dos sitios, con casos compartidos:
  - SQL: `interno.precio_maximo_aumento(p bigint) returns bigint` (`immutable`, `p * 2`).
  - TypeScript (`shared/src/rebajas.ts`): `AUMENTO_MAXIMO_PCT = 100`, `precioMaximoAumento(precio)`, `esPrecioEspecialValido(precio, cobrado, permitirAumento)` y `porcentajeAumento(precio, cobrado)` (un decimal). `esRebajaValida` queda igual: es el caso `permitirAumento = false`.
- Ejemplo: $18.000 → de $10.800 a $36.000; $20.000 es un aumento de $2.000 (11,1 %).

### 20.2 Migración `20261201001400_ajustes.sql`
```sql
create table public.ajustes (
  id boolean primary key default true check (id),              -- una sola fila
  permitir_aumento boolean not null default false,
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid references public.perfiles(id)
);
insert into public.ajustes default values;
alter table public.ajustes enable row level security;          -- sin políticas: solo por RPC

alter table public.venta_items drop constraint venta_items_rebaja_valida,
  add constraint venta_items_precio_valido
    check (precio_unitario * 10 >= precio_lista * 6 and precio_unitario <= precio_lista * 2);
```
- **`interno.exigir_superadmin(p_perfil)`** → `SIN_PERMISO` si el rol no es `superadmin`.
- **`public.ajustes_vigentes() returns jsonb`** (`security definer`, `stable`): cualquier usuario operativo (`usuario_operativo()`) lee `{permitir_aumento}`. La venta la necesita para todos los roles.
- **`public.cambiar_ajustes(p_permitir_aumento boolean) returns jsonb`** (`security definer`): `usuario_operativo()` + `exigir_superadmin`; bloquea la fila `for update`; si el valor cambia, lo guarda con `actualizado_en/por` y audita `ajuste_cambiado` con `{antes: {permitir_aumento}, despues: {permitir_aumento}}`. Si no cambia, no audita. Devuelve el ajuste vigente.
- **`registrar_venta`** (`create or replace`, mismo cuerpo que `20261201001200_promociones.sql`):
  - lee `permitir_aumento` con `for share` sobre la fila de `ajustes` antes de validar precios. Así, si el superadmin lo apaga en ese instante, la venta espera y ve el valor nuevo;
  - el paso de rango (§14.2) pasa a: `rebaja = precio`, `rebaja < minimo`, `rebaja > maximo` o (`rebaja > precio` y ajuste apagado) → `REBAJA_INVALIDA` con detail `{producto_id, nombre, precio, minimo, maximo}`, donde `maximo` es `precio − 1` con el ajuste apagado;
  - la auditoría `venta_con_rebaja` sigue igual (solo líneas con `precio_unitario < precio_lista`); se agrega `venta_con_aumento` con la misma forma para las líneas con `precio_unitario > precio_lista` y `porcentaje = round((precio_unitario − precio_lista) × 100 / precio_lista, 1)`.
- **`reporte_tablero`** (`create or replace`, mismo cuerpo que en promociones): agrega `aumentos: {unidades, valor}` con `valor = Σ (precio_unitario − precio_lista) × cantidad` de las líneas con `precio_unitario > precio_lista`, sin ventas anuladas. `rebajas` ya filtra `precio_unitario < precio_lista`, así que no incluye aumentos.
- `reiniciar_datos` no se toca: no borra `ajustes` (NFR-13.6).
- Permisos: `ajustes_vigentes` y `cambiar_ajustes` solo para `authenticated`; revocados a `public` y `anon`.
- `shared/src/database.ts` se regenera.

### 20.3 Errores
Sin códigos nuevos. `REBAJA_INVALIDA` cambia su mensaje a "El precio a cobrar está fuera del rango permitido." para que sirva a rebajas y aumentos. `SIN_PERMISO` ya existe.

### 20.4 API (`caja-api`)
- `esquemaItemVenta`: el `refine` usa `esPrecioEspecialValido(precio, rebaja, true)`. La API no conoce el ajuste: deja pasar hasta el doble y la base decide si el aumento está permitido.
- Nueva `rutas/ajustes.ts`:
  - `GET /ajustes` (autenticación) → `ajustes_vigentes()` → `{permitir_aumento}`;
  - `PUT /ajustes` (autenticación + `requiereRol('superadmin')`, cuerpo `esquemaAjustes = {permitir_aumento: boolean}`) → `cambiar_ajustes()`. La base vuelve a exigir superadmin.
- `shared/src/tipos.ts`: `Ajustes = { permitir_aumento: boolean }`; `Tablero` suma `aumentos`.

### 20.5 Web
- **`features/ajustes/`:** `api.ts` (`clavesAjustes.vigentes`, `obtener`, `guardar`) y `useAjustes()`: `useQuery` con `staleTime` 30 s, `refetchInterval` 60 s y refresco al volver a la pestaña. Mientras carga o si falla, se asume apagado.
- **`AjustesPage` (`/superadmin/ajustes`):** guarda `RequiereRol superadmin`, como Usuarios. Opción "Ajustes" en el menú, debajo de Usuarios. Un interruptor (`<button role="switch" aria-checked>`) "Permitir cobrar por encima del precio establecido" con la ayuda "Mientras esté prendido, cualquier usuario puede cobrar un producto hasta por el doble de su precio desde el botón Precio. Queda en auditoría." Al cambiar: `PUT /ajustes`, aviso "Ajuste guardado." e invalida `clavesAjustes`.
- **`carrito.ts`:**
  - `lineaInvalida(i, permitirAumento)` usa `esPrecioEspecialValido`;
  - `etiquetaLinea`: "Arepa (rebaja $ 4.000)" si es menor y "Arepa (precio $ 20.000)" si es mayor;
  - `rebajadoCarrito` suma solo las líneas con precio menor; nuevo `aumentadoCarrito`;
  - el reducer acepta precios hasta el doble; el diálogo y `lineaInvalida` aplican el ajuste.
- **`CarritoProvider`:** lee `useAjustes()` para `hayInvalidas` y expone `aumentado` y `permitirAumento`.
- **`CuadriculaProductos`:** con el ajuste prendido, el botón dice "Precio" (`aria-label="Cambiar precio de {nombre}"`, mismo ícono y tamaño). Apagado, sin cambios.
- **`DialogoRebaja`:** prop `permitirAumento`. Prendido: título "Cambiar precio", campo "Precio a cobrar", ayuda "Entre $mín y $máx · rebaja máxima 40 % · aumento máximo 100 %", y en vivo "Rebaja de $X (N %)" o "Aumento de $X (N %)". Apagado, sin cambios.
- **`PanelCarrito`:** insignia "Aumento" para precio mayor, con el establecido tachado. Si la línea es inválida por el ajuste apagado: "Ya no se permite cobrar por encima del precio establecido. Quítala."; si es por rango, el mensaje actual con el rango vigente.
- **`CobrarModal`:** "Aumentos +$X" junto a "Rebajas −$X"; el establecido tachado solo si difiere del total. Con `REBAJA_INVALIDA`, además de cerrar el cobro, invalida `clavesAjustes` para que las líneas queden marcadas.
- **`DetalleVenta`:** insignia "Aumento" si `precio_unitario > precio_lista`.
- **Tablero:** indicador "Aumentos" con valor y unidades, junto a "Rebajas".
- **Exportar:** "Rebaja" = `max(0, lista − cobrado)` y nueva columna "Aumento" = `max(0, cobrado − lista)`.
- **Auditoría:** `venta_con_aumento: 'Venta con aumento'` ("Venta #N · Arepa ×1 a $ 20.000 (antes $ 18.000, +11,1 %)") y `ajuste_cambiado: 'Cambio de ajustes'` ("Cobrar por encima del precio: apagado → prendido").

### 20.6 Pruebas
- **pgTAP `18_ajustes.test.sql`:**
  - fila única, apagada por defecto, sin acceso directo para `authenticated`;
  - `cambiar_ajustes`: cajero y admin → `SIN_PERMISO`; superadmin lo cambia, audita antes/después y no audita si no cambia;
  - `ajustes_vigentes` para un cajero;
  - venta con precio mayor: apagado → `REBAJA_INVALIDA`; prendido → acepta el doble exacto, rechaza un peso más y rechaza el precio igual;
  - venta con rebaja y aumento: total, dos filas de auditoría;
  - `check` de `venta_items` con el doble y doble + 1;
  - tablero `aumentos` y `rebajas` sin mezclarse;
  - `reiniciar_datos` conserva el ajuste.
- **Shared:** casos de `precioMaximoAumento` y `esPrecioEspecialValido`, y el esquema del ítem con aumento.
- **API:** `GET/PUT /ajustes` (superadmin sí; admin `SIN_PERMISO`; cuerpo inválido `VALIDACION`).
- **Web (Vitest):** página Ajustes (interruptor, aviso, oculta para admin); diálogo en ambos modos; carrito con aumento (etiqueta, insignia, línea inválida al apagar y "Cobrar" deshabilitado); cobro con "Aumentos"; tablero, exportar y auditoría.
- **E2E `aumentos.spec.ts`:** el superadmin prende el ajuste; un cajero cobra un producto de $18.000 a $20.000; el detalle muestra "Aumento"; el tablero muestra el aumento; el superadmin lo apaga (siempre, en `finally`) y el botón vuelve a decir "Rebaja". Las E2E corren en serie, así que el ajuste prendido no afecta a las demás.
