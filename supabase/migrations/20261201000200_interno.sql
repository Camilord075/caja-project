-- Esquema interno y funciones auxiliares (design.md §3).
-- PostgREST no expone este esquema; solo es_admin y perfil_activo son ejecutables por authenticated (las usan las políticas RLS).

create schema interno;
revoke all on schema interno from public;
grant usage on schema interno to authenticated, service_role;

-- ---------- Auxiliares de RLS ----------
create function interno.perfil_activo() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfiles where id = auth.uid() and activo)
$$;

create function interno.es_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.perfiles
     where id = auth.uid() and activo and rol in ('admin', 'superadmin')
  )
$$;

-- ---------- Validación del llamador (AUTH-02.4, AUTH-03.2) ----------
create function interno.usuario_operativo() returns public.perfiles
language plpgsql stable security definer set search_path = '' as $$
declare
  v_perfil public.perfiles;
begin
  if auth.uid() is null then
    raise exception 'NO_AUTENTICADO';
  end if;
  select * into v_perfil from public.perfiles where id = auth.uid();
  if not found then
    raise exception 'NO_AUTENTICADO';
  end if;
  if not v_perfil.activo then
    raise exception 'USUARIO_INACTIVO';
  end if;
  if v_perfil.debe_cambiar_clave then
    raise exception 'CLAVE_PENDIENTE';
  end if;
  return v_perfil;
end $$;

create function interno.exigir_admin(p_perfil public.perfiles) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_perfil.rol = 'cajero' then
    raise exception 'SIN_PERMISO';
  end if;
end $$;

-- ---------- Auditoría (AUD-01) ----------
-- Actor: el usuario del JWT o, si la llamada viene de la API con service_role, app.actor.
create function interno.auditar(p_accion text, p_entidad text, p_entidad_id uuid, p_detalle jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.auditoria (usuario_id, accion, entidad, entidad_id, detalle)
  values (coalesce(auth.uid(), nullif(current_setting('app.actor', true), '')::uuid),
          p_accion, p_entidad, p_entidad_id, coalesce(p_detalle, '{}'::jsonb));
end $$;

-- ---------- Cálculos del turno (TURNO-04, TURNO-05) ----------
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

create function interno.tiene_pendientes(p_turno_id uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.movimientos where turno_id = p_turno_id and estado = 'pendiente')
      or exists (select 1 from public.ventas where turno_id = p_turno_id and estado = 'anulacion_solicitada')
$$;

-- ---------- Fechas de negocio en Bogotá (REP-02.3) ----------
create function interno.rango_bogota(p_desde date, p_hasta date) returns tstzrange
language plpgsql stable set search_path = '' as $$
begin
  if p_desde is null or p_hasta is null or p_desde > p_hasta or p_hasta - p_desde >= 93 then
    raise exception 'RANGO_INVALIDO';
  end if;
  return tstzrange(p_desde::timestamp at time zone 'America/Bogota',
                   (p_hasta + 1)::timestamp at time zone 'America/Bogota', '[)');
end $$;

-- ---------- Permisos ----------
revoke execute on all functions in schema interno from public, anon, authenticated;
grant execute on function interno.perfil_activo() to authenticated;
grant execute on function interno.es_admin() to authenticated;
