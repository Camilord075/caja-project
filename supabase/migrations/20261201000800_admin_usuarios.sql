-- Funciones solo para service_role (design.md §5.13). Las llama la API después de verificar
-- que quien llama es superadmin activo; p_actor queda en la auditoría.
-- Los triggers de perfiles aplican ULTIMO_SUPERADMIN, TURNO_ABIERTO y USUARIO_INMUTABLE.

create function public.admin_actualizar_perfil(
  p_actor uuid,
  p_id uuid,
  p_nombre text default null,
  p_rol public.rol_usuario default null,
  p_activo boolean default null
) returns public.perfiles
language plpgsql security definer set search_path = '' as $$
declare
  v_perfil public.perfiles;
begin
  perform set_config('app.actor', coalesce(p_actor::text, ''), true);
  update public.perfiles
     set nombre = coalesce(nullif(btrim(p_nombre), ''), nombre),
         rol    = coalesce(p_rol, rol),
         activo = coalesce(p_activo, activo)
   where id = p_id
  returning * into v_perfil;
  if not found then
    raise exception 'NO_ENCONTRADO';
  end if;
  return v_perfil;
end $$;

create function public.admin_marcar_clave(
  p_actor uuid,
  p_id uuid,
  p_debe_cambiar boolean,
  p_accion text
) returns public.perfiles
language plpgsql security definer set search_path = '' as $$
declare
  v_perfil public.perfiles;
begin
  if p_accion not in ('clave_restablecida', 'clave_cambiada') or p_debe_cambiar is null then
    raise exception 'DATOS_INVALIDOS';
  end if;
  perform set_config('app.actor', coalesce(p_actor::text, ''), true);
  update public.perfiles set debe_cambiar_clave = p_debe_cambiar where id = p_id
  returning * into v_perfil;
  if not found then
    raise exception 'NO_ENCONTRADO';
  end if;
  perform interno.auditar(p_accion, 'perfil', p_id, '{}'::jsonb);
  return v_perfil;
end $$;

revoke execute on function public.admin_actualizar_perfil(uuid, uuid, text, public.rol_usuario, boolean) from public, anon, authenticated;
revoke execute on function public.admin_marcar_clave(uuid, uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.admin_actualizar_perfil(uuid, uuid, text, public.rol_usuario, boolean) to service_role;
grant execute on function public.admin_marcar_clave(uuid, uuid, boolean, text) to service_role;
