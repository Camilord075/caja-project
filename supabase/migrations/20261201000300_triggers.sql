-- Triggers (design.md §4): perfiles desde auth.users, guardas de perfiles, productos y auditoría.

-- ---------- auth.users → perfiles (USR-01.1, USR-01.5) ----------
-- El perfil nace en la misma transacción que el usuario de Auth. Los datos vienen de app_metadata,
-- que solo puede escribir la llave de servicio. Sin "usuario" en app_metadata la creación falla.
-- Es un trigger de restricción DIFERIDO: GoTrue inserta el usuario y escribe app_metadata en un
-- update posterior de la misma transacción, así que la fila se relee al confirmar (verificado en T1.08).
create function interno.crear_perfil_desde_auth() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_meta jsonb;
  v_usuario text;
begin
  if exists (select 1 from public.perfiles where id = new.id) then
    return new;
  end if;
  select coalesce(raw_app_meta_data, '{}'::jsonb) into v_meta from auth.users where id = new.id;
  if not found then
    return new; -- el usuario se borró dentro de la misma transacción
  end if;
  v_usuario := v_meta ->> 'usuario';
  if v_usuario is null then
    raise exception 'USUARIO_INVALIDO' using detail = 'Falta app_metadata.usuario';
  end if;
  perform set_config('app.actor', coalesce(v_meta ->> 'creado_por', ''), true);
  insert into public.perfiles (id, usuario, nombre, rol)
  values (new.id, v_usuario, coalesce(nullif(btrim(v_meta ->> 'nombre'), ''), v_usuario),
          coalesce(v_meta ->> 'rol', 'cajero')::public.rol_usuario);
  return new;
end $$;

create constraint trigger auth_usuario_crea_perfil
  after insert on auth.users
  deferrable initially deferred
  for each row execute function interno.crear_perfil_desde_auth();

-- ---------- Guardas de perfiles (USR-02.5, USR-02.7, USR-03) ----------
create function interno.perfiles_guardas() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.id <> old.id or new.usuario <> old.usuario then
    raise exception 'USUARIO_INMUTABLE';
  end if;

  if old.activo and not new.activo
     and exists (select 1 from public.turnos where usuario_id = old.id and estado = 'abierto') then
    raise exception 'TURNO_ABIERTO';
  end if;

  if old.rol = 'superadmin' and old.activo and (new.rol <> 'superadmin' or not new.activo) then
    -- Serializa los cambios de superadmins para que dos operaciones simultáneas no dejen cero.
    perform pg_advisory_xact_lock(hashtext('caja.superadmins'));
    if not exists (select 1 from public.perfiles
                    where rol = 'superadmin' and activo and id <> old.id) then
      raise exception 'ULTIMO_SUPERADMIN';
    end if;
  end if;
  return new;
end $$;

create trigger perfiles_guardas
  before update on public.perfiles
  for each row execute function interno.perfiles_guardas();

-- ---------- Auditoría de perfiles (AUD-01) ----------
create function interno.perfiles_auditoria() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_antes jsonb := '{}'::jsonb;
  v_despues jsonb := '{}'::jsonb;
  v_campo text;
begin
  if tg_op = 'INSERT' then
    perform interno.auditar('usuario_creado', 'perfil', new.id,
      jsonb_build_object('usuario', new.usuario, 'nombre', new.nombre, 'rol', new.rol));
    return new;
  end if;

  foreach v_campo in array array['nombre', 'rol', 'activo', 'debe_cambiar_clave'] loop
    if to_jsonb(old) -> v_campo is distinct from to_jsonb(new) -> v_campo then
      v_antes := v_antes || jsonb_build_object(v_campo, to_jsonb(old) -> v_campo);
      v_despues := v_despues || jsonb_build_object(v_campo, to_jsonb(new) -> v_campo);
    end if;
  end loop;

  if v_despues <> '{}'::jsonb then
    perform interno.auditar('usuario_actualizado', 'perfil', new.id,
      jsonb_build_object('antes', v_antes, 'despues', v_despues));
  end if;
  return new;
end $$;

create trigger perfiles_auditoria
  after insert or update on public.perfiles
  for each row execute function interno.perfiles_auditoria();

-- ---------- Productos (PROD-01.1, PROD-01.3, PROD-01.4) ----------
create function interno.productos_actualizado_en() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.actualizado_en := now();
  return new;
end $$;

create trigger productos_actualizado_en
  before update on public.productos
  for each row execute function interno.productos_actualizado_en();

create function interno.productos_auditoria() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_antes jsonb := '{}'::jsonb;
  v_despues jsonb := '{}'::jsonb;
  v_campo text;
begin
  if tg_op = 'INSERT' then
    perform interno.auditar('producto_creado', 'producto', new.id,
      jsonb_build_object('nombre', new.nombre, 'categoria', new.categoria, 'precio', new.precio,
                         'activo', new.activo, 'foto_path', new.foto_path));
    return new;
  end if;

  foreach v_campo in array array['nombre', 'categoria', 'precio', 'foto_path', 'activo'] loop
    if to_jsonb(old) -> v_campo is distinct from to_jsonb(new) -> v_campo then
      v_antes := v_antes || jsonb_build_object(v_campo, to_jsonb(old) -> v_campo);
      v_despues := v_despues || jsonb_build_object(v_campo, to_jsonb(new) -> v_campo);
    end if;
  end loop;

  if v_despues <> '{}'::jsonb then
    perform interno.auditar('producto_actualizado', 'producto', new.id,
      jsonb_build_object('antes', v_antes, 'despues', v_despues));
  end if;
  if old.precio is distinct from new.precio then
    perform interno.auditar('precio_cambiado', 'producto', new.id,
      jsonb_build_object('nombre', new.nombre, 'antes', old.precio, 'despues', new.precio));
  end if;
  return new;
end $$;

create trigger productos_auditoria
  after insert or update on public.productos
  for each row execute function interno.productos_auditoria();

-- ---------- Auditoría inmutable (AUD-02.1) ----------
create function interno.auditoria_inmutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'AUDITORIA_INMUTABLE';
end $$;

create trigger auditoria_inmutable
  before update or delete on public.auditoria
  for each row execute function interno.auditoria_inmutable();

create trigger auditoria_sin_truncate
  before truncate on public.auditoria
  for each statement execute function interno.auditoria_inmutable();

revoke execute on all functions in schema interno from public, anon, authenticated;
grant execute on function interno.perfil_activo() to authenticated;
grant execute on function interno.es_admin() to authenticated;
