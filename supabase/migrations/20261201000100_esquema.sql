-- Esquema base (design.md §2). Montos en pesos como bigint, fechas timestamptz.
create extension if not exists pgcrypto with schema extensions;

create type public.rol_usuario        as enum ('cajero', 'admin', 'superadmin');
create type public.estado_turno       as enum ('abierto', 'cerrado_pendiente', 'cerrado');
create type public.estado_venta       as enum ('activa', 'anulacion_solicitada', 'anulada');
create type public.metodo_pago        as enum ('efectivo', 'transferencia', 'datafono');
create type public.subtipo_transferencia as enum ('nequi', 'daviplata', 'bancolombia', 'otro');
create type public.tipo_movimiento    as enum ('ingreso', 'egreso');
create type public.estado_movimiento  as enum ('pendiente', 'aprobado', 'rechazado');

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
