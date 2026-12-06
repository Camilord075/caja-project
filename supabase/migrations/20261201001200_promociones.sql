-- Promociones por producto (PROMO-01..05, design.md §18). Pedido después del despliegue: las migraciones anteriores no se editan.

-- ---------- Modelo (§18.1, §18.3) ----------
create table public.promociones (
  producto_id     uuid primary key references public.productos(id),
  tipo            text not null check (tipo in ('lleva_paga', 'escala')),
  lleva           integer,
  paga            integer,
  escala          jsonb,
  activa          boolean not null default true,
  actualizada_en  timestamptz not null default now(),
  actualizada_por uuid references public.perfiles(id),
  constraint promociones_forma check (
    (tipo = 'lleva_paga' and lleva between 2 and 10 and paga between 1 and lleva - 1 and escala is null)
    or (tipo = 'escala' and lleva is null and paga is null
        and jsonb_typeof(escala) = 'array' and jsonb_array_length(escala) between 1 and 10))
);

-- ---------- RLS: todos leen (Venta la necesita), nadie escribe desde la API ----------
alter table public.promociones enable row level security;
revoke all on public.promociones from anon, authenticated;
grant select on public.promociones to authenticated;
create policy promociones_select on public.promociones for select to authenticated
  using ((select interno.perfil_activo()));

-- ---------- Cálculo (§18.2): misma lógica que shared/src/promociones.ts ----------
-- Paquetes de la promoción, de mayor a menor cantidad. Sin promoción o inactiva: [].
create function interno.paquetes_promocion(p_precio bigint, p_promo public.promociones) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('cantidad', x.cantidad, 'precio', x.precio) order by x.cantidad desc), '[]'::jsonb)
    from (
      select p_promo.lleva as cantidad, p_promo.paga::bigint * p_precio as precio
       where p_promo.activa and p_promo.tipo = 'lleva_paga'
      union all
      select (f ->> 'cantidad')::integer, (f ->> 'precio')::bigint
        from jsonb_array_elements(case when p_promo.activa and p_promo.tipo = 'escala' then p_promo.escala else '[]'::jsonb end) as f
    ) as x
   where x.cantidad > 1
$$;

-- Combinación más barata de paquetes y unidades sueltas. Con el mismo total gana el paquete más grande:
-- se recorren de mayor a menor cantidad y solo se reemplaza una elección por otra estrictamente menor.
create function interno.precio_con_promocion(p_precio bigint, p_promo public.promociones, p_cantidad integer) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  n integer := greatest(coalesce(p_cantidad, 0), 0);
  v_c integer[];
  v_p bigint[];
  v_mejor bigint[];
  v_elec integer[];
  v_veces integer[];
  v_cand bigint;
  v_armado jsonb := '[]'::jsonb;
  i integer;
  k integer;
begin
  if n = 0 then
    return jsonb_build_object('total', 0, 'armado', '[]'::jsonb, 'aplicada', false);
  end if;
  select array_agg((x ->> 'cantidad')::integer order by o), array_agg((x ->> 'precio')::bigint order by o)
    into v_c, v_p
    from jsonb_array_elements(interno.paquetes_promocion(p_precio, p_promo)) with ordinality as t(x, o);
  v_c := coalesce(v_c, '{}') || 1;
  v_p := coalesce(v_p, '{}') || p_precio;
  v_mejor := array_fill(null::bigint, array[n]);
  v_elec := array_fill(0, array[n]);
  for i in 1..n loop
    for k in 1..array_length(v_c, 1) loop
      if v_c[k] <= i then
        v_cand := (case when i = v_c[k] then 0 else v_mejor[i - v_c[k]] end) + v_p[k];
        if v_mejor[i] is null or v_cand < v_mejor[i] then
          v_mejor[i] := v_cand;
          v_elec[i] := k;
        end if;
      end if;
    end loop;
  end loop;
  v_veces := array_fill(0, array[array_length(v_c, 1)]);
  i := n;
  while i > 0 loop
    k := v_elec[i];
    v_veces[k] := v_veces[k] + 1;
    i := i - v_c[k];
  end loop;
  for k in 1..array_length(v_c, 1) loop
    if v_veces[k] > 0 then
      v_armado := v_armado || jsonb_build_object('cantidad', v_c[k], 'precio', v_p[k], 'veces', v_veces[k]);
    end if;
  end loop;
  return jsonb_build_object('total', v_mejor[n], 'armado', v_armado,
                            'aplicada', exists (select 1 from jsonb_array_elements(v_armado) a where (a ->> 'cantidad')::integer > 1));
end $$;

-- Copia legible de una promoción (auditoría y venta_items), o null.
create function interno.promocion_json(p_promo public.promociones) returns jsonb
language sql immutable set search_path = '' as $$
  select case when p_promo.producto_id is null then null
              else jsonb_build_object('tipo', p_promo.tipo, 'lleva', p_promo.lleva, 'paga', p_promo.paga,
                                      'escala', p_promo.escala, 'activa', p_promo.activa) end
$$;

-- PROMO-01.2: cada fila de la escala debe costar menos que sus unidades a precio establecido.
create function interno.validar_promocion(p_precio bigint, p_promo public.promociones) returns void
language plpgsql immutable set search_path = '' as $$
declare
  v_filas jsonb;
begin
  if p_promo.tipo <> 'escala' then
    return;
  end if;
  select jsonb_agg(jsonb_build_object('cantidad', (f ->> 'cantidad')::integer, 'precio', (f ->> 'precio')::bigint,
                                      'maximo', (f ->> 'cantidad')::bigint * p_precio - 1)
                   order by (f ->> 'cantidad')::integer)
    into v_filas
    from jsonb_array_elements(p_promo.escala) as f
   where not ((f ->> 'precio')::bigint > 0 and (f ->> 'precio')::bigint < (f ->> 'cantidad')::bigint * p_precio);
  if v_filas is not null then
    raise exception 'PROMOCION_INVALIDA' using detail = jsonb_build_object('filas', v_filas)::text;
  end if;
end $$;

-- ---------- Escritura: solo admin y superadmin (PROMO-02.2, PROMO-02.4, PROMO-02.6) ----------
create function public.guardar_promocion(p_producto_id uuid, p_tipo text, p_lleva integer, p_paga integer,
                                         p_escala jsonb, p_activa boolean) returns public.promociones
language plpgsql security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
  v_prod public.productos;
  v_ant public.promociones;
  v_nueva public.promociones;
  v_escala jsonb;
begin
  v_yo := interno.usuario_operativo();
  perform interno.exigir_admin(v_yo);

  if p_tipo = 'lleva_paga' then
    if p_lleva is null or p_lleva not between 2 and 10 or p_paga is null or p_paga not between 1 and p_lleva - 1 then
      raise exception 'PROMOCION_INVALIDA';
    end if;
  elsif p_tipo = 'escala' then
    -- Filas enteras {cantidad 2..99, precio > 0}, cantidades sin repetir, 1 a 10 filas; se guardan ordenadas.
    begin
      if jsonb_typeof(p_escala) <> 'array' or jsonb_array_length(p_escala) not between 1 and 10 then
        raise exception 'PROMOCION_INVALIDA';
      end if;
      select jsonb_agg(jsonb_build_object('cantidad', x.cantidad, 'precio', x.precio) order by x.cantidad)
        into v_escala
        from jsonb_to_recordset(p_escala) as x(cantidad integer, precio bigint);
      if exists (select 1 from jsonb_to_recordset(v_escala) as x(cantidad integer, precio bigint)
                  where x.cantidad is null or x.cantidad not between 2 and 99 or x.precio is null)
         or (select count(distinct x.cantidad) <> count(*) from jsonb_to_recordset(v_escala) as x(cantidad integer)) then
        raise exception 'PROMOCION_INVALIDA';
      end if;
    exception when others then
      raise exception 'PROMOCION_INVALIDA';
    end;
  else
    raise exception 'PROMOCION_INVALIDA';
  end if;

  select * into v_prod from public.productos where id = p_producto_id for update;
  if not found then
    raise exception 'NO_ENCONTRADO';
  end if;

  v_nueva := row(v_prod.id, p_tipo,
                 case when p_tipo = 'lleva_paga' then p_lleva end,
                 case when p_tipo = 'lleva_paga' then p_paga end,
                 v_escala, coalesce(p_activa, true), now(), v_yo.id)::public.promociones;
  perform interno.validar_promocion(v_prod.precio, v_nueva);

  select * into v_ant from public.promociones where producto_id = v_prod.id;
  if found and interno.promocion_json(v_ant) = interno.promocion_json(v_nueva) then
    return v_ant;  -- nada cambió: no se audita
  end if;

  insert into public.promociones (producto_id, tipo, lleva, paga, escala, activa, actualizada_en, actualizada_por)
  values (v_nueva.producto_id, v_nueva.tipo, v_nueva.lleva, v_nueva.paga, v_nueva.escala, v_nueva.activa, now(), v_yo.id)
  on conflict (producto_id) do update
     set tipo = excluded.tipo, lleva = excluded.lleva, paga = excluded.paga, escala = excluded.escala,
         activa = excluded.activa, actualizada_en = excluded.actualizada_en, actualizada_por = excluded.actualizada_por
  returning * into v_nueva;

  perform interno.auditar('promocion_cambiada', 'producto', v_prod.id,
    jsonb_build_object('nombre', v_prod.nombre, 'precio', v_prod.precio,
                       'anterior', interno.promocion_json(v_ant), 'nueva', interno.promocion_json(v_nueva)));
  return v_nueva;
end $$;

create function public.quitar_promocion(p_producto_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
  v_prod public.productos;
  v_ant public.promociones;
begin
  v_yo := interno.usuario_operativo();
  perform interno.exigir_admin(v_yo);
  select * into v_prod from public.productos where id = p_producto_id for update;
  if not found then
    raise exception 'NO_ENCONTRADO';
  end if;
  delete from public.promociones where producto_id = v_prod.id returning * into v_ant;
  if found then
    perform interno.auditar('promocion_cambiada', 'producto', v_prod.id,
      jsonb_build_object('nombre', v_prod.nombre, 'precio', v_prod.precio,
                         'anterior', interno.promocion_json(v_ant), 'nueva', null));
  end if;
end $$;

revoke execute on function public.guardar_promocion(uuid, text, integer, integer, jsonb, boolean) from public, anon;
revoke execute on function public.quitar_promocion(uuid) from public, anon;
grant execute on function public.guardar_promocion(uuid, text, integer, integer, jsonb, boolean) to authenticated;
grant execute on function public.quitar_promocion(uuid) to authenticated;
revoke execute on function interno.precio_con_promocion(bigint, public.promociones, integer) from public, anon, authenticated;
revoke execute on function interno.paquetes_promocion(bigint, public.promociones) from public, anon, authenticated;
revoke execute on function interno.validar_promocion(bigint, public.promociones) from public, anon, authenticated;
revoke execute on function interno.promocion_json(public.promociones) from public, anon, authenticated;

-- ---------- PROMO-01.3: un precio nuevo no puede dejar la escala más cara que las unidades sueltas ----------
-- Revisa también promociones inactivas: deben seguir siendo válidas para poder prenderlas.
create function interno.productos_precio_vs_promocion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_promo public.promociones;
begin
  select * into v_promo from public.promociones where producto_id = new.id;
  if found then
    perform interno.validar_promocion(new.precio, v_promo);
  end if;
  return new;
end $$;

create trigger productos_precio_vs_promocion
  before update of precio on public.productos
  for each row
  when (old.precio is distinct from new.precio)
  execute function interno.productos_precio_vs_promocion();

-- ---------- Reinicio (NFR-13, §18.3): también vacía las promociones ----------
create or replace function interno.reiniciar_datos(p_ejecutado_por text, p_corrida text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_borrados jsonb;
begin
  if nullif(btrim(p_ejecutado_por), '') is null or nullif(btrim(p_corrida), '') is null then
    raise exception 'DATOS_INVALIDOS';
  end if;

  v_borrados := jsonb_build_object(
    'ventas',                 (select count(*) from public.ventas),
    'venta_items',            (select count(*) from public.venta_items),
    'pagos',                  (select count(*) from public.pagos),
    'turnos',                 (select count(*) from public.turnos),
    'movimientos',            (select count(*) from public.movimientos),
    'productos',              (select count(*) from public.productos),
    'inventario_movimientos', (select count(*) from public.inventario_movimientos),
    'promociones',            (select count(*) from public.promociones));

  -- INV-03.3: la protección contra vaciar se levanta solo dentro de esta transacción.
  alter table public.inventario_movimientos disable trigger inventario_mov_sin_truncate;
  -- Sin cascade: si otra tabla llegara a referenciar estas, falla en vez de borrarla en silencio.
  truncate public.pagos, public.venta_items, public.inventario_movimientos, public.movimientos,
           public.ventas, public.turnos, public.promociones, public.productos restart identity;
  alter table public.inventario_movimientos enable trigger inventario_mov_sin_truncate;

  insert into public.auditoria (usuario_id, accion, entidad, entidad_id, detalle)
  values (null, 'datos_reiniciados', 'sistema', null,
          jsonb_build_object('ejecutado_por', btrim(p_ejecutado_por), 'corrida', btrim(p_corrida), 'borrados', v_borrados));

  return jsonb_build_object('borrados', v_borrados);
end $$;

revoke execute on function interno.reiniciar_datos(text, text) from public, anon, authenticated, service_role;


-- ========== Venta con promoción (§18.3, PROMO-03.2..6, PROMO-05.1) ==========
-- En una línea con promoción, precio_unitario = precio_lista y el valor real está en subtotal.
alter table public.venta_items add column promocion jsonb;  -- copia: {tipo, lleva, paga, escala, activa, armado}
alter table public.venta_items drop constraint venta_items_subtotal,
  add constraint venta_items_subtotal check (
    (promocion is null and subtotal = cantidad * precio_unitario)
    or (promocion is not null and precio_unitario = precio_lista and subtotal > 0 and subtotal < cantidad * precio_lista));

-- Mismo cuerpo que 20261201001000_inventario.sql, más `subtotal` por ítem, PROMOCION_CAMBIO y la copia de la promoción.
-- Orden: PRODUCTO_INACTIVO → PRECIO_CAMBIO → REBAJA_INVALIDA → PROMOCION_CAMBIO → STOCK_INSUFICIENTE → pagos.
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

  -- …después el rango de cada rebaja (VENTA-08.5).
  for v_item in select x.*, p.nombre, p.precio as precio_actual
                  from jsonb_to_recordset(v_items) as x(producto_id uuid, cantidad integer, precio bigint, rebaja bigint)
                  join public.productos p on p.id = x.producto_id loop
    if v_item.rebaja is not null
       and not (v_item.rebaja < v_item.precio_actual and v_item.rebaja >= interno.precio_minimo_rebaja(v_item.precio_actual)) then
      raise exception 'REBAJA_INVALIDA'
        using detail = jsonb_build_object('producto_id', v_item.producto_id, 'nombre', v_item.nombre, 'precio', v_item.precio_actual,
                                          'minimo', interno.precio_minimo_rebaja(v_item.precio_actual))::text;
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

  return jsonb_build_object('venta_id', v_venta.id, 'numero', v_venta.numero, 'total', v_venta.total, 'repetida', false);
end $$;

-- ========== Tablero (PROMO-05.3): descuento por promociones, aparte de las rebajas ==========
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
