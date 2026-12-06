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
