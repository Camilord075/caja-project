-- Ajustes globales y cobro por encima del precio establecido (VENTA-09, design.md §20).
-- Aumento máximo del 100 %: precio_unitario ≤ precio_lista × 2, solo con ajustes.permitir_aumento.
-- La misma regla está en shared/src/rebajas.ts.

-- ---------- Regla ----------
create function interno.precio_maximo_aumento(p_precio bigint) returns bigint
language sql immutable set search_path = '' as $$
  select p_precio * 2
$$;

-- ---------- Ajustes: una sola fila, solo por RPC ----------
create table public.ajustes (
  id               boolean primary key default true check (id),
  permitir_aumento boolean not null default false,
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid references public.perfiles(id)
);
insert into public.ajustes default values;
alter table public.ajustes enable row level security;  -- sin políticas
revoke all on public.ajustes from anon, authenticated;

create function interno.exigir_superadmin(p_perfil public.perfiles) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_perfil.rol <> 'superadmin' then
    raise exception 'SIN_PERMISO';
  end if;
end $$;

-- VENTA-09.4: cualquier usuario operativo lo lee (la pantalla de venta lo necesita).
create function public.ajustes_vigentes() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform interno.usuario_operativo();
  return (select jsonb_build_object('permitir_aumento', permitir_aumento) from public.ajustes where id);
end $$;

-- VENTA-09.2, VENTA-09.3: solo el superadmin lo cambia; cada cambio queda en auditoría.
create function public.cambiar_ajustes(p_permitir_aumento boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
  v_antes public.ajustes;
begin
  v_yo := interno.usuario_operativo();
  perform interno.exigir_superadmin(v_yo);
  if p_permitir_aumento is null then
    raise exception 'DATOS_INVALIDOS';
  end if;
  select * into v_antes from public.ajustes where id for update;
  if v_antes.permitir_aumento is distinct from p_permitir_aumento then
    update public.ajustes set permitir_aumento = p_permitir_aumento, actualizado_en = now(), actualizado_por = v_yo.id where id;
    perform interno.auditar('ajuste_cambiado', 'ajustes', null,
      jsonb_build_object('antes', jsonb_build_object('permitir_aumento', v_antes.permitir_aumento),
                         'despues', jsonb_build_object('permitir_aumento', p_permitir_aumento)));
  end if;
  return jsonb_build_object('permitir_aumento', p_permitir_aumento);
end $$;

revoke execute on function public.ajustes_vigentes() from public, anon;
revoke execute on function public.cambiar_ajustes(boolean) from public, anon;
grant execute on function public.ajustes_vigentes() to authenticated;
grant execute on function public.cambiar_ajustes(boolean) to authenticated;
revoke execute on function interno.exigir_superadmin(public.perfiles) from public, anon, authenticated;
revoke execute on function interno.precio_maximo_aumento(bigint) from public, anon, authenticated;

-- ---------- venta_items: el check admite aumentos hasta el doble ----------
alter table public.venta_items drop constraint venta_items_rebaja_valida,
  add constraint venta_items_precio_valido
    check (precio_unitario * 10 >= precio_lista * 6 and precio_unitario <= precio_lista * 2);

-- ---------- registrar_venta con aumentos (design.md §20.2) ----------
-- Mismo cuerpo que 20261201001200_promociones.sql, más el ajuste en la validación de precios y la auditoría venta_con_aumento.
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
  v_cambios_promo jsonb := '[]'::jsonb;
  v_lineas jsonb := '[]'::jsonb;
  v_promo public.promociones;
  v_calc jsonb;
  v_subtotal bigint;
  v_permitir_aumento boolean;
  v_lineas_aumento jsonb;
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
    select jsonb_agg(jsonb_build_object('producto_id', x.producto_id, 'cantidad', x.cantidad, 'precio', x.precio, 'rebaja', x.rebaja,
                                        'subtotal', x.subtotal)) into v_items
      from jsonb_to_recordset(p_items) as x(producto_id uuid, cantidad integer, precio bigint, rebaja bigint, subtotal bigint);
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

  -- …después el rango de cada precio especial: rebaja (VENTA-08.5) o aumento, solo con el ajuste prendido (VENTA-09.5).
  -- FOR SHARE: si el superadmin cambia el ajuste en este instante, la venta espera y ve el valor nuevo.
  select permitir_aumento into v_permitir_aumento from public.ajustes where id for share;
  for v_item in select x.*, p.nombre, p.precio as precio_actual
                  from jsonb_to_recordset(v_items) as x(producto_id uuid, cantidad integer, precio bigint, rebaja bigint)
                  join public.productos p on p.id = x.producto_id loop
    if v_item.rebaja is not null
       and (v_item.rebaja = v_item.precio_actual
            or v_item.rebaja < interno.precio_minimo_rebaja(v_item.precio_actual)
            or v_item.rebaja > interno.precio_maximo_aumento(v_item.precio_actual)
            or (v_item.rebaja > v_item.precio_actual and not coalesce(v_permitir_aumento, false))) then
      raise exception 'REBAJA_INVALIDA'
        using detail = jsonb_build_object('producto_id', v_item.producto_id, 'nombre', v_item.nombre, 'precio', v_item.precio_actual,
                                          'minimo', interno.precio_minimo_rebaja(v_item.precio_actual),
                                          'maximo', case when coalesce(v_permitir_aumento, false)
                                                         then interno.precio_maximo_aumento(v_item.precio_actual)
                                                         else v_item.precio_actual - 1 end)::text;
    end if;
  end loop;

  -- …luego el subtotal de cada línea (PROMO-03): las rebajadas a su precio; las de precio establecido con la
  -- combinación más barata de la promoción leída de la base. Un subtotal distinto del esperado → PROMOCION_CAMBIO.
  for v_item in select x.*, p.nombre, p.precio as precio_actual
                  from jsonb_to_recordset(v_items) as x(producto_id uuid, cantidad integer, precio bigint, rebaja bigint, subtotal bigint)
                  join public.productos p on p.id = x.producto_id
                 order by p.nombre, x.rebaja nulls first loop
    v_promo := null;
    v_calc := null;
    if v_item.rebaja is null then
      select * into v_promo from public.promociones where producto_id = v_item.producto_id;
      v_calc := interno.precio_con_promocion(v_item.precio_actual, v_promo, v_item.cantidad);
      v_subtotal := (v_calc ->> 'total')::bigint;
    else
      v_subtotal := v_item.cantidad * v_item.rebaja;
    end if;
    if (v_item.subtotal is not null and v_item.subtotal <> v_subtotal)
       or (v_item.subtotal is null and coalesce((v_calc ->> 'aplicada')::boolean, false)) then
      v_cambios_promo := v_cambios_promo || jsonb_build_object('producto_id', v_item.producto_id, 'nombre', v_item.nombre,
                                                               'subtotal', v_subtotal, 'promocion', interno.promocion_json(v_promo));
    end if;
    v_lineas := v_lineas || jsonb_build_object(
      'producto_id', v_item.producto_id, 'cantidad', v_item.cantidad, 'rebaja', v_item.rebaja, 'subtotal', v_subtotal,
      'promocion', case when (v_calc ->> 'aplicada')::boolean
                        then interno.promocion_json(v_promo) || jsonb_build_object('armado', v_calc -> 'armado') end);
    v_total := v_total + v_subtotal;
  end loop;
  if jsonb_array_length(v_cambios_promo) > 0 then
    raise exception 'PROMOCION_CAMBIO' using detail = jsonb_build_object('cambios', v_cambios_promo)::text;
  end if;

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

  insert into public.venta_items (venta_id, producto_id, nombre_producto, cantidad, precio_lista, precio_unitario, subtotal, promocion)
  select v_venta.id, p.id, p.nombre, x.cantidad, p.precio, coalesce(x.rebaja, p.precio), x.subtotal, x.promocion
    from jsonb_to_recordset(v_lineas) as x(producto_id uuid, cantidad integer, rebaja bigint, subtotal bigint, promocion jsonb)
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

  -- VENTA-09.9: y otra por venta con aumentos.
  select jsonb_agg(jsonb_build_object(
           'producto_id', vi.producto_id, 'nombre', vi.nombre_producto, 'cantidad', vi.cantidad,
           'precio_lista', vi.precio_lista, 'precio_unitario', vi.precio_unitario,
           'porcentaje', round((vi.precio_unitario - vi.precio_lista) * 100.0 / vi.precio_lista, 1))
           order by vi.nombre_producto, vi.precio_unitario desc)
    into v_lineas_aumento
    from public.venta_items vi
   where vi.venta_id = v_venta.id and vi.precio_unitario > vi.precio_lista;
  if v_lineas_aumento is not null then
    perform interno.auditar('venta_con_aumento', 'venta', v_venta.id,
      jsonb_build_object('numero', v_venta.numero, 'turno_id', v_turno.id, 'lineas', v_lineas_aumento));
  end if;

  return jsonb_build_object('venta_id', v_venta.id, 'numero', v_venta.numero, 'total', v_venta.total, 'repetida', false);
end $$;

-- ---------- Tablero: aumentos aparte de las rebajas (REP-02.7) ----------
-- Mismo cuerpo que 20261201001200_promociones.sql, más `aumentos`.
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
    'aumentos', (
      select jsonb_build_object('unidades', coalesce(sum(vi.cantidad), 0),
                                'valor', coalesce(sum((vi.precio_unitario - vi.precio_lista) * vi.cantidad), 0))
        from public.venta_items vi join public.ventas v on v.id = vi.venta_id
       where v.creada_en <@ v_rango and v.estado <> 'anulada' and vi.precio_unitario > vi.precio_lista),
    'promociones', (
      select jsonb_build_object('unidades', coalesce(sum(vi.cantidad), 0),
                                'valor', coalesce(sum(vi.cantidad * vi.precio_lista - vi.subtotal), 0))
        from public.venta_items vi join public.ventas v on v.id = vi.venta_id
       where v.creada_en <@ v_rango and v.estado <> 'anulada' and vi.promocion is not null),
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
