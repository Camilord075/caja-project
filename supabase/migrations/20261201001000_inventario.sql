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
