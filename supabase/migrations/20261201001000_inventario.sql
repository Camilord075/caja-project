-- Inventario (INV-01..06, design.md §15). Pedido después del despliegue: las migraciones anteriores no se editan.

-- ---------- Modelo (§15.1) ----------
create type public.tipo_mov_inventario as enum ('entrada', 'ajuste', 'venta', 'anulacion');

-- INV-01.4: los productos existentes quedan en 0 y sin movimientos (cumplen la invariante INV-03.2).
alter table public.productos
  add column existencias integer not null default 0 constraint productos_existencias_no_negativas check (existencias >= 0);

create table public.inventario_movimientos (
  id                  bigint generated always as identity primary key,
  producto_id         uuid not null references public.productos(id),
  tipo                public.tipo_mov_inventario not null,
  cantidad            integer not null check (cantidad <> 0),
  existencias_despues integer not null check (existencias_despues >= 0),
  venta_id            uuid references public.ventas(id),
  nota                text check (nota is null or char_length(nota) between 1 and 200),
  usuario_id          uuid not null references public.perfiles(id),
  creado_en           timestamptz not null default now(),
  constraint inventario_mov_venta check ((tipo in ('venta', 'anulacion')) = (venta_id is not null)),
  constraint inventario_mov_ajuste_con_motivo check (tipo <> 'ajuste' or nota is not null)
);
create index inventario_mov_producto_idx on public.inventario_movimientos (producto_id, creado_en desc, id desc);
create index inventario_mov_fecha_idx    on public.inventario_movimientos (creado_en);
create index inventario_mov_venta_idx    on public.inventario_movimientos (venta_id) where venta_id is not null;

-- INV-03.3: inmutable, también para service_role.
create function interno.inventario_inmutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'INVENTARIO_INMUTABLE';
end $$;

create trigger inventario_mov_inmutable
  before update or delete on public.inventario_movimientos
  for each row execute function interno.inventario_inmutable();
create trigger inventario_mov_sin_truncate
  before truncate on public.inventario_movimientos
  for each statement execute function interno.inventario_inmutable();

-- ---------- Nadie escribe existencias desde la API (§15.2, INV-01.3) ----------
revoke insert, update on public.productos from authenticated;
grant insert (id, nombre, categoria, precio, activo, foto_path) on public.productos to authenticated;
grant update (nombre, categoria, precio, activo, foto_path)     on public.productos to authenticated;

-- Solo cambia actualizado_en si cambió el catálogo: una venta no "edita" el producto.
create or replace function interno.productos_actualizado_en() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (old.nombre, old.categoria, old.precio, old.foto_path, old.activo)
     is distinct from (new.nombre, new.categoria, new.precio, new.foto_path, new.activo) then
    new.actualizado_en := now();
  else
    new.actualizado_en := old.actualizado_en;
  end if;
  return new;
end $$;

-- ---------- RLS (§15.4) ----------
alter table public.inventario_movimientos enable row level security;
revoke all on public.inventario_movimientos from anon, authenticated;
grant select on public.inventario_movimientos to authenticated;
create policy inventario_mov_select on public.inventario_movimientos for select to authenticated
  using ((select interno.perfil_activo()) and (select interno.es_admin()));

-- ---------- Único camino que cambia existencias (§15.3, INV-03.2) ----------
-- El llamador ya bloqueó la fila del producto con FOR UPDATE.
create function interno.mover_existencias(
  p_producto_id uuid, p_delta integer, p_tipo public.tipo_mov_inventario,
  p_usuario_id uuid, p_venta_id uuid default null, p_nota text default null
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_existencias integer;
begin
  update public.productos set existencias = existencias + p_delta
   where id = p_producto_id
  returning existencias into v_existencias;
  if not found then
    raise exception 'NO_ENCONTRADO';
  end if;
  insert into public.inventario_movimientos (producto_id, tipo, cantidad, existencias_despues, venta_id, nota, usuario_id)
  values (p_producto_id, p_tipo, p_delta, v_existencias, p_venta_id, p_nota, p_usuario_id);
  return v_existencias;
end $$;

-- ---------- Entradas y ajustes (INV-02) ----------
create function public.registrar_entrada(p_producto_id uuid, p_cantidad integer, p_nota text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
  v_prod public.productos;
  v_nota text := nullif(btrim(p_nota), '');
  v_despues integer;
begin
  v_yo := interno.usuario_operativo();
  perform interno.exigir_admin(v_yo);
  if p_cantidad is null or p_cantidad not between 1 and 99999 then
    raise exception 'CANTIDAD_INVALIDA';
  end if;
  if char_length(coalesce(v_nota, '')) > 200 then
    raise exception 'DATOS_INVALIDOS';
  end if;
  select * into v_prod from public.productos where id = p_producto_id for update;
  if not found then
    raise exception 'NO_ENCONTRADO';
  end if;

  v_despues := interno.mover_existencias(v_prod.id, p_cantidad, 'entrada', v_yo.id, null, v_nota);
  perform interno.auditar('inventario_entrada', 'producto', v_prod.id,
    jsonb_build_object('nombre', v_prod.nombre, 'cantidad', p_cantidad, 'antes', v_prod.existencias,
                       'despues', v_despues, 'nota', v_nota));
  return jsonb_build_object('producto_id', v_prod.id, 'existencias', v_despues);
end $$;

create function public.ajustar_existencias(p_producto_id uuid, p_conteo integer, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
  v_prod public.productos;
  v_motivo text := btrim(p_motivo);
  v_despues integer;
begin
  v_yo := interno.usuario_operativo();
  perform interno.exigir_admin(v_yo);
  if p_conteo is null or p_conteo not between 0 and 99999 then
    raise exception 'CANTIDAD_INVALIDA';
  end if;
  if v_motivo is null or char_length(v_motivo) not between 3 and 200 then
    raise exception 'MOTIVO_REQUERIDO';
  end if;
  select * into v_prod from public.productos where id = p_producto_id for update;
  if not found then
    raise exception 'NO_ENCONTRADO';
  end if;
  if p_conteo = v_prod.existencias then
    raise exception 'AJUSTE_SIN_CAMBIO';
  end if;

  v_despues := interno.mover_existencias(v_prod.id, p_conteo - v_prod.existencias, 'ajuste', v_yo.id, null, v_motivo);
  perform interno.auditar('inventario_ajuste', 'producto', v_prod.id,
    jsonb_build_object('nombre', v_prod.nombre, 'antes', v_prod.existencias, 'despues', v_despues,
                       'diferencia', v_despues - v_prod.existencias, 'motivo', v_motivo));
  return jsonb_build_object('producto_id', v_prod.id, 'existencias', v_despues);
end $$;

revoke execute on function interno.mover_existencias(uuid, integer, public.tipo_mov_inventario, uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.registrar_entrada(uuid, integer, text) from public, anon;
revoke execute on function public.ajustar_existencias(uuid, integer, text) from public, anon;
grant execute on function public.registrar_entrada(uuid, integer, text) to authenticated;
grant execute on function public.ajustar_existencias(uuid, integer, text) to authenticated;

-- ---------- Venta: descuenta existencias (INV-04.3, INV-04.4, INV-04.6, VENTA-04.1) ----------
-- Misma firma y mismo cuerpo que 20261201000900_rebajas.sql, más el bloqueo ordenado, STOCK_INSUFICIENTE y el descuento.
-- La rama 'repetida' (VENTA-06.2) sale antes: un reintento no descuenta dos veces.
create or replace function public.registrar_venta(p_clave uuid, p_items jsonb, p_pagos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
  v_turno public.turnos;
  v_venta public.ventas;
  v_prod public.productos;
  v_item record;
  v_pago record;
  v_total bigint := 0;
  v_suma bigint := 0;
  v_cambios jsonb := '[]'::jsonb;
  v_items jsonb;
  v_pagos jsonb;
  v_lineas_rebaja jsonb;
  v_pedido record;
  v_faltantes jsonb := '[]'::jsonb;
begin
  v_yo := interno.usuario_operativo();
  if p_clave is null then
    raise exception 'CLAVE_INVALIDA';
  end if;

  -- VENTA-06: si la venta ya existe, se devuelve sin duplicar.
  select * into v_venta from public.ventas where clave_idempotencia = p_clave;
  if found then
    if v_venta.usuario_id <> v_yo.id then
      raise exception 'CLAVE_INVALIDA';
    end if;
    return jsonb_build_object('venta_id', v_venta.id, 'numero', v_venta.numero, 'total', v_venta.total, 'repetida', true);
  end if;

  -- El cierre del turno toma FOR UPDATE: espera a que termine esta venta.
  select * into v_turno from public.turnos where usuario_id = v_yo.id and estado = 'abierto' for share;
  if not found then
    raise exception 'SIN_TURNO';
  end if;

  -- ---------- Ítems ----------
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'ITEMS_INVALIDOS';
  end if;
  begin
    select jsonb_agg(jsonb_build_object('producto_id', x.producto_id, 'cantidad', x.cantidad, 'precio', x.precio, 'rebaja', x.rebaja)) into v_items
      from jsonb_to_recordset(p_items) as x(producto_id uuid, cantidad integer, precio bigint, rebaja bigint);
  exception when others then
    raise exception 'ITEMS_INVALIDOS';
  end;
  -- Una línea por producto y precio cobrado (VENTA-08.4); una línea sin rebaja se identifica con 'fijo'.
  if exists (select 1 from jsonb_to_recordset(v_items) as x(producto_id uuid, cantidad integer)
              where x.producto_id is null or x.cantidad is null or x.cantidad not between 1 and 999)
     or (select count(distinct (x.producto_id, coalesce(x.rebaja::text, 'fijo'))) <> count(*)
           from jsonb_to_recordset(v_items) as x(producto_id uuid, rebaja bigint)) then
    raise exception 'ITEMS_INVALIDOS';
  end if;

  -- INV-04.3: bloquea los productos en orden de id antes de leerlos, para que dos ventas no se bloqueen en cruz.
  perform 1 from public.productos
   where id in (select x.producto_id from jsonb_to_recordset(v_items) as x(producto_id uuid))
   order by id for update;

  -- Primero PRECIO_CAMBIO para todos los productos (VENTA-04.5, VENTA-08.10)…
  for v_item in select * from jsonb_to_recordset(v_items) as x(producto_id uuid, cantidad integer, precio bigint, rebaja bigint) loop
    select * into v_prod from public.productos where id = v_item.producto_id for share;
    if not found or not v_prod.activo then
      raise exception 'PRODUCTO_INACTIVO'
        using detail = jsonb_build_object('producto_id', v_item.producto_id, 'nombre', coalesce(v_prod.nombre, ''))::text;
    end if;
    if v_item.precio is distinct from v_prod.precio
       and not v_cambios @> jsonb_build_array(jsonb_build_object('producto_id', v_prod.id)) then
      v_cambios := v_cambios || jsonb_build_object('producto_id', v_prod.id, 'nombre', v_prod.nombre, 'precio_actual', v_prod.precio);
    end if;
  end loop;
  if jsonb_array_length(v_cambios) > 0 then
    raise exception 'PRECIO_CAMBIO' using detail = jsonb_build_object('cambios', v_cambios)::text;
  end if;

  -- …después el rango de cada rebaja (VENTA-08.5) y el total con el precio cobrado.
  for v_item in select x.*, p.nombre, p.precio as precio_actual
                  from jsonb_to_recordset(v_items) as x(producto_id uuid, cantidad integer, precio bigint, rebaja bigint)
                  join public.productos p on p.id = x.producto_id loop
    if v_item.rebaja is not null
       and not (v_item.rebaja < v_item.precio_actual and v_item.rebaja >= interno.precio_minimo_rebaja(v_item.precio_actual)) then
      raise exception 'REBAJA_INVALIDA'
        using detail = jsonb_build_object('producto_id', v_item.producto_id, 'nombre', v_item.nombre, 'precio', v_item.precio_actual,
                                          'minimo', interno.precio_minimo_rebaja(v_item.precio_actual))::text;
    end if;
    v_total := v_total + v_item.cantidad * coalesce(v_item.rebaja, v_item.precio_actual);
  end loop;

  -- …y al final las existencias, sumando todas las líneas de cada producto (INV-04.1, INV-04.4).
  for v_pedido in select p.id, p.nombre, p.existencias, sum(x.cantidad)::integer as pedido
                    from jsonb_to_recordset(v_items) as x(producto_id uuid, cantidad integer)
                    join public.productos p on p.id = x.producto_id
                   group by p.id, p.nombre, p.existencias
                   order by p.nombre loop
    if v_pedido.existencias < v_pedido.pedido then
      v_faltantes := v_faltantes || jsonb_build_object('producto_id', v_pedido.id, 'nombre', v_pedido.nombre,
                                                       'disponible', v_pedido.existencias, 'pedido', v_pedido.pedido);
    end if;
  end loop;
  if jsonb_array_length(v_faltantes) > 0 then
    raise exception 'STOCK_INSUFICIENTE'
      using detail = jsonb_build_object('productos', v_faltantes, 'nombre', v_faltantes -> 0 ->> 'nombre',
                                        'disponible', (v_faltantes -> 0 ->> 'disponible')::integer)::text;
  end if;

  -- ---------- Pagos ----------
  if p_pagos is null or jsonb_typeof(p_pagos) <> 'array' or jsonb_array_length(p_pagos) not between 1 and 4 then
    raise exception 'PAGO_INVALIDO';
  end if;
  begin
    select jsonb_agg(jsonb_build_object('metodo', x.metodo::public.metodo_pago, 'subtipo', x.subtipo::public.subtipo_transferencia,
                                        'monto', x.monto, 'referencia', nullif(btrim(x.referencia), ''))) into v_pagos
      from jsonb_to_recordset(p_pagos) as x(metodo text, subtipo text, monto bigint, referencia text);
  exception when others then
    raise exception 'PAGO_INVALIDO';
  end;
  for v_pago in select * from jsonb_to_recordset(v_pagos) as x(metodo public.metodo_pago, subtipo public.subtipo_transferencia, monto bigint, referencia text) loop
    if v_pago.monto is null or v_pago.monto <= 0
       or (v_pago.metodo = 'transferencia') <> (v_pago.subtipo is not null)
       or char_length(coalesce(v_pago.referencia, '')) > 50 then
      raise exception 'PAGO_INVALIDO';
    end if;
    v_suma := v_suma + v_pago.monto;
  end loop;
  if (select count(distinct (x.metodo, coalesce(x.subtipo, ''))) <> count(*)
        from jsonb_to_recordset(v_pagos) as x(metodo text, subtipo text)) then
    raise exception 'PAGO_DUPLICADO';
  end if;
  if v_suma <> v_total then
    raise exception 'PAGOS_NO_CUADRAN' using detail = jsonb_build_object('total', v_total, 'suma', v_suma)::text;
  end if;

  -- ---------- Escritura ----------
  begin
    insert into public.ventas (clave_idempotencia, turno_id, usuario_id, total)
    values (p_clave, v_turno.id, v_yo.id, v_total)
    returning * into v_venta;
  exception when unique_violation then
    -- Doble envío simultáneo con la misma clave: devuelve la que ganó.
    select * into v_venta from public.ventas where clave_idempotencia = p_clave;
    if v_venta.usuario_id <> v_yo.id then
      raise exception 'CLAVE_INVALIDA';
    end if;
    return jsonb_build_object('venta_id', v_venta.id, 'numero', v_venta.numero, 'total', v_venta.total, 'repetida', true);
  end;

  insert into public.venta_items (venta_id, producto_id, nombre_producto, cantidad, precio_lista, precio_unitario, subtotal)
  select v_venta.id, p.id, p.nombre, x.cantidad, p.precio, coalesce(x.rebaja, p.precio), x.cantidad * coalesce(x.rebaja, p.precio)
    from jsonb_to_recordset(v_items) as x(producto_id uuid, cantidad integer, rebaja bigint)
    join public.productos p on p.id = x.producto_id;

  insert into public.pagos (venta_id, metodo, subtipo, monto, referencia)
  select v_venta.id, x.metodo, x.subtipo, x.monto, x.referencia
    from jsonb_to_recordset(v_pagos) as x(metodo public.metodo_pago, subtipo public.subtipo_transferencia, monto bigint, referencia text);

  -- INV-04.3: descuenta y deja un movimiento 'venta' por producto.
  perform interno.mover_existencias(x.producto_id, -sum(x.cantidad)::integer, 'venta', v_yo.id, v_venta.id)
     from jsonb_to_recordset(v_items) as x(producto_id uuid, cantidad integer)
    group by x.producto_id
    order by x.producto_id;

  -- VENTA-08.11: una fila de auditoría por venta con rebajas.
  select jsonb_agg(jsonb_build_object(
           'producto_id', vi.producto_id, 'nombre', vi.nombre_producto, 'cantidad', vi.cantidad,
           'precio_lista', vi.precio_lista, 'precio_unitario', vi.precio_unitario,
           'porcentaje', round((vi.precio_lista - vi.precio_unitario) * 100.0 / vi.precio_lista, 1))
           order by vi.nombre_producto, vi.precio_unitario desc)
    into v_lineas_rebaja
    from public.venta_items vi
   where vi.venta_id = v_venta.id and vi.precio_unitario < vi.precio_lista;
  if v_lineas_rebaja is not null then
    perform interno.auditar('venta_con_rebaja', 'venta', v_venta.id,
      jsonb_build_object('numero', v_venta.numero, 'turno_id', v_turno.id, 'lineas', v_lineas_rebaja));
  end if;

  return jsonb_build_object('venta_id', v_venta.id, 'numero', v_venta.numero, 'total', v_venta.total, 'repetida', false);
end $$;

-- ---------- Anulación: devuelve lo descontado (INV-05) ----------
-- Un solo punto para resolver_anulacion (aprobada) y anular_venta. Devuelve los movimientos 'venta' de esa venta,
-- así que una venta anterior al inventario (sin movimientos) no suma nada.
create function interno.ventas_devolver_existencias() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_linea record;
begin
  for v_linea in select m.producto_id, -sum(m.cantidad)::integer as unidades
                   from public.inventario_movimientos m
                  where m.venta_id = new.id and m.tipo = 'venta'
                  group by m.producto_id
                  order by m.producto_id loop
    perform 1 from public.productos where id = v_linea.producto_id for update;
    perform interno.mover_existencias(v_linea.producto_id, v_linea.unidades, 'anulacion', new.anulada_por, new.id);
  end loop;
  return null;
end $$;

create trigger ventas_devolver_existencias
  after update of estado on public.ventas
  for each row
  when (old.estado is distinct from 'anulada' and new.estado = 'anulada')
  execute function interno.ventas_devolver_existencias();

-- ---------- Exportación de movimientos (REP-04.6) ----------
create function public.reporte_inventario_movimientos(p_desde date, p_hasta date) returns table (
  creado_en timestamptz, producto text, tipo public.tipo_mov_inventario, cantidad integer,
  existencias_despues integer, usuario text, nota text, venta_numero bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform interno.exigir_admin(interno.usuario_operativo());
  return query
    select m.creado_en, p.nombre, m.tipo, m.cantidad, m.existencias_despues, u.nombre, m.nota, v.numero
      from public.inventario_movimientos m
      join public.productos p on p.id = m.producto_id
      join public.perfiles u on u.id = m.usuario_id
      left join public.ventas v on v.id = m.venta_id
     where m.creado_en <@ interno.rango_bogota(p_desde, p_hasta)
     order by m.creado_en, m.id;
end $$;

revoke execute on function interno.ventas_devolver_existencias() from public, anon, authenticated;
revoke execute on function public.reporte_inventario_movimientos(date, date) from public, anon;
grant execute on function public.reporte_inventario_movimientos(date, date) to authenticated;
