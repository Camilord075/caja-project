-- Precio de rebaja (VENTA-08, design.md §14).
-- Rebaja máxima del 40 %: precio_unitario ≥ ⌈precio_lista × 0,6⌉ y < precio_lista.
-- La misma regla está en shared/src/rebajas.ts.

-- ---------- Regla ----------
create function interno.precio_minimo_rebaja(p_precio bigint) returns bigint
language sql immutable set search_path = '' as $$
  select (p_precio * 6 + 9) / 10
$$;

-- ---------- venta_items: precio establecido y precio cobrado ----------
alter table public.venta_items add column precio_lista bigint;
update public.venta_items set precio_lista = precio_unitario;  -- ventas anteriores: sin rebaja
alter table public.venta_items
  alter column precio_lista set not null,
  add constraint venta_items_rebaja_valida
    check (precio_unitario <= precio_lista and precio_unitario * 10 >= precio_lista * 6),
  drop constraint venta_items_producto_unico,
  add constraint venta_items_linea_unica unique (venta_id, producto_id, precio_unitario);

-- ---------- registrar_venta con rebajas (design.md §5.3 y §14.2) ----------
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

-- ---------- Tablero: valor y unidades rebajadas (REP-02.5) ----------
create or replace function public.reporte_tablero(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
  v_rango tstzrange;
  v_ventas jsonb;
begin
  v_yo := interno.usuario_operativo();
  perform interno.exigir_admin(v_yo);
  v_rango := interno.rango_bogota(p_desde, p_hasta);

  select jsonb_build_object(
           'num', count(*) filter (where estado <> 'anulada'),
           'total', coalesce(sum(total) filter (where estado <> 'anulada'), 0),
           'ticket_promedio', coalesce(round(avg(total) filter (where estado <> 'anulada'))::bigint, 0),
           'anuladas_num', count(*) filter (where estado = 'anulada'),
           'anuladas_valor', coalesce(sum(total) filter (where estado = 'anulada'), 0))
    into v_ventas
    from public.ventas where creada_en <@ v_rango;

  return jsonb_build_object(
    'ventas', v_ventas,
    'por_metodo', coalesce((
      select jsonb_agg(jsonb_build_object('metodo', metodo, 'subtipo', subtipo, 'total', total) order by metodo::text, subtipo::text nulls first)
        from (select p.metodo, p.subtipo, sum(p.monto) as total
                from public.pagos p join public.ventas v on v.id = p.venta_id
               where v.creada_en <@ v_rango and v.estado <> 'anulada'
               group by p.metodo, p.subtipo) s), '[]'::jsonb),
    'por_usuario', coalesce((
      select jsonb_agg(jsonb_build_object('usuario_id', usuario_id, 'nombre', nombre, 'num', num, 'total', total) order by total desc, nombre)
        from (select v.usuario_id, pf.nombre, count(*) as num, sum(v.total) as total
                from public.ventas v join public.perfiles pf on pf.id = v.usuario_id
               where v.creada_en <@ v_rango and v.estado <> 'anulada'
               group by v.usuario_id, pf.nombre) s), '[]'::jsonb),
    'por_producto', coalesce((
      select jsonb_agg(jsonb_build_object('producto_id', producto_id, 'nombre', nombre, 'cantidad', cantidad, 'total', total) order by total desc, nombre)
        from (select vi.producto_id, pr.nombre, sum(vi.cantidad) as cantidad, sum(vi.subtotal) as total
                from public.venta_items vi
                join public.ventas v on v.id = vi.venta_id
                join public.productos pr on pr.id = vi.producto_id
               where v.creada_en <@ v_rango and v.estado <> 'anulada'
               group by vi.producto_id, pr.nombre) s), '[]'::jsonb),
    'rebajas', (
      select jsonb_build_object('unidades', coalesce(sum(vi.cantidad), 0),
                                'valor', coalesce(sum((vi.precio_lista - vi.precio_unitario) * vi.cantidad), 0))
        from public.venta_items vi join public.ventas v on v.id = vi.venta_id
       where v.creada_en <@ v_rango and v.estado <> 'anulada' and vi.precio_unitario < vi.precio_lista),
    'egresos', (
      select jsonb_build_object(
               'aprobados', jsonb_build_object('num', count(*) filter (where estado = 'aprobado'), 'valor', coalesce(sum(monto) filter (where estado = 'aprobado'), 0)),
               'pendientes', jsonb_build_object('num', count(*) filter (where estado = 'pendiente'), 'valor', coalesce(sum(monto) filter (where estado = 'pendiente'), 0)),
               'rechazados', jsonb_build_object('num', count(*) filter (where estado = 'rechazado'), 'valor', coalesce(sum(monto) filter (where estado = 'rechazado'), 0)))
        from public.movimientos where tipo = 'egreso' and creado_en <@ v_rango),
    'ingresos', (
      select jsonb_build_object('num', count(*), 'valor', coalesce(sum(monto), 0))
        from public.movimientos where tipo = 'ingreso' and estado = 'aprobado' and creado_en <@ v_rango));
end $$;
