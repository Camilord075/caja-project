-- Permisos y políticas RLS (design.md §6, NFR-01).
-- Las escrituras de caja solo pasan por funciones security definer; el cliente solo lee (y el admin edita productos).

alter table public.perfiles    enable row level security;
alter table public.productos   enable row level security;
alter table public.turnos      enable row level security;
alter table public.ventas      enable row level security;
alter table public.venta_items enable row level security;
alter table public.pagos       enable row level security;
alter table public.movimientos enable row level security;
alter table public.auditoria   enable row level security;

-- Nada por defecto para anon ni authenticated
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon;

grant select on public.perfiles, public.turnos, public.ventas, public.venta_items,
                public.pagos, public.movimientos, public.auditoria to authenticated;
grant select, insert, update on public.productos to authenticated;

-- ---------- perfiles ----------
-- El dueño lee su perfil aunque esté inactivo (para mostrar el aviso de AUTH-03).
create policy perfiles_select on public.perfiles for select to authenticated
  using (id = (select auth.uid()) or (select interno.es_admin()));

-- ---------- productos ----------
create policy productos_select on public.productos for select to authenticated
  using ((select interno.perfil_activo()) and (activo or (select interno.es_admin())));
create policy productos_insert on public.productos for insert to authenticated
  with check ((select interno.es_admin()));
create policy productos_update on public.productos for update to authenticated
  using ((select interno.es_admin())) with check ((select interno.es_admin()));

-- ---------- turnos, ventas, movimientos ----------
create policy turnos_select on public.turnos for select to authenticated
  using ((select interno.perfil_activo())
         and (usuario_id = (select auth.uid()) or (select interno.es_admin())));

create policy ventas_select on public.ventas for select to authenticated
  using ((select interno.perfil_activo())
         and (usuario_id = (select auth.uid()) or (select interno.es_admin())));

create policy venta_items_select on public.venta_items for select to authenticated
  using (exists (select 1 from public.ventas v where v.id = venta_id));

create policy movimientos_select on public.movimientos for select to authenticated
  using ((select interno.perfil_activo())
         and (registrado_por = (select auth.uid()) or (select interno.es_admin())));

-- ---------- pagos y auditoría: solo admin ----------
-- El cajero no lee pagos: así no puede sumar el efectivo durante el turno (TURNO-03.1).
create policy pagos_select on public.pagos for select to authenticated
  using ((select interno.es_admin()));

create policy auditoria_select on public.auditoria for select to authenticated
  using ((select interno.es_admin()));
