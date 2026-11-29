-- registrar_venta (design.md §5.3): venta, ítems y pagos en una sola transacción.
-- El total se calcula en el servidor con los precios vigentes; la clave hace la operación idempotente.

create function public.registrar_venta(p_clave uuid, p_items jsonb, p_pagos jsonb) returns jsonb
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
    select jsonb_agg(jsonb_build_object('producto_id', x.producto_id, 'cantidad', x.cantidad, 'precio', x.precio)) into v_items
      from jsonb_to_recordset(p_items) as x(producto_id uuid, cantidad integer, precio bigint);
  exception when others then
    raise exception 'ITEMS_INVALIDOS';
  end;
  if exists (select 1 from jsonb_to_recordset(v_items) as x(producto_id uuid, cantidad integer, precio bigint)
              where x.producto_id is null or x.cantidad is null or x.cantidad not between 1 and 999)
     or (select count(distinct x.producto_id) <> count(*) from jsonb_to_recordset(v_items) as x(producto_id uuid)) then
    raise exception 'ITEMS_INVALIDOS';
  end if;

  for v_item in select * from jsonb_to_recordset(v_items) as x(producto_id uuid, cantidad integer, precio bigint) loop
    select * into v_prod from public.productos where id = v_item.producto_id for share;
    if not found or not v_prod.activo then
      raise exception 'PRODUCTO_INACTIVO'
        using detail = jsonb_build_object('producto_id', v_item.producto_id, 'nombre', coalesce(v_prod.nombre, ''))::text;
    end if;
    if v_item.precio is distinct from v_prod.precio then
      v_cambios := v_cambios || jsonb_build_object('producto_id', v_prod.id, 'nombre', v_prod.nombre, 'precio_actual', v_prod.precio);
    end if;
    v_total := v_total + v_item.cantidad * v_prod.precio;
  end loop;
  if jsonb_array_length(v_cambios) > 0 then
    raise exception 'PRECIO_CAMBIO' using detail = jsonb_build_object('cambios', v_cambios)::text;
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

  insert into public.venta_items (venta_id, producto_id, nombre_producto, cantidad, precio_unitario, subtotal)
  select v_venta.id, p.id, p.nombre, x.cantidad, p.precio, x.cantidad * p.precio
    from jsonb_to_recordset(v_items) as x(producto_id uuid, cantidad integer)
    join public.productos p on p.id = x.producto_id;

  insert into public.pagos (venta_id, metodo, subtipo, monto, referencia)
  select v_venta.id, x.metodo, x.subtipo, x.monto, x.referencia
    from jsonb_to_recordset(v_pagos) as x(metodo public.metodo_pago, subtipo public.subtipo_transferencia, monto bigint, referencia text);

  return jsonb_build_object('venta_id', v_venta.id, 'numero', v_venta.numero, 'total', v_venta.total, 'repetida', false);
end $$;

revoke execute on function public.registrar_venta(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.registrar_venta(uuid, jsonb, jsonb) to authenticated;
