-- Notificaciones a los admins (NOTIF-01..05, design.md §19).
-- Las crea el servidor con triggers, en la misma transacción que la solicitud (NOTIF-01.4).

-- ========== Tablas (§19.1) ==========
create table public.notificaciones (
  id              uuid primary key default gen_random_uuid(),
  destinatario_id uuid not null references public.perfiles(id),
  tipo            text not null check (tipo in ('egreso_pendiente', 'anulacion_solicitada')),
  movimiento_id   uuid references public.movimientos(id),
  venta_id        uuid references public.ventas(id),
  origen_id       uuid not null references public.perfiles(id),
  titulo          text not null,
  cuerpo          text not null,
  creada_en       timestamptz not null default now(),
  leida_en        timestamptz,
  resuelta_en     timestamptz,
  resultado       text check (resultado in ('aprobada', 'rechazada')),
  resuelta_por    uuid references public.perfiles(id),
  push_enviado_en timestamptz,
  constraint notificaciones_solicitud check (
    (tipo = 'egreso_pendiente' and movimiento_id is not null and venta_id is null)
    or (tipo = 'anulacion_solicitada' and venta_id is not null and movimiento_id is null)),
  constraint notificaciones_resuelta check ((resuelta_en is null) = (resultado is null))
);
create index notificaciones_bandeja_idx on public.notificaciones (destinatario_id, creada_en desc);
create index notificaciones_movimiento_idx on public.notificaciones (movimiento_id) where movimiento_id is not null;
create index notificaciones_venta_idx on public.notificaciones (venta_id) where venta_id is not null;
create index notificaciones_creada_idx on public.notificaciones (creada_en);

create table public.suscripciones_push (
  id         uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.perfiles(id),
  endpoint   text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh     text not null check (char_length(p256dh) between 80 and 100),
  auth       text not null check (char_length(auth) between 16 and 30),
  creada_en  timestamptz not null default now()
);
create index suscripciones_push_usuario_idx on public.suscripciones_push (usuario_id);

-- ========== Permisos (NOTIF-05.1..2) ==========
alter table public.notificaciones enable row level security;
alter table public.suscripciones_push enable row level security;

revoke all on public.notificaciones from anon, authenticated;
revoke all on public.suscripciones_push from anon, authenticated;
grant select on public.notificaciones to authenticated;
create policy notificaciones_propias on public.notificaciones for select to authenticated
  using (destinatario_id = auth.uid() and interno.es_admin());
-- suscripciones_push: sin políticas para authenticated. Solo la escriben las funciones de abajo
-- y solo la lee service_role, al enviar (§19.4, NFR-11.4).
revoke all on public.notificaciones, public.suscripciones_push from service_role;
grant select, update on public.notificaciones to service_role;
grant select, delete on public.suscripciones_push to service_role;

-- ========== Auxiliares ==========
-- $ 25.000: separador de miles con punto, sin depender de lc_numeric.
create function interno.formato_cop(p_monto bigint) returns text
language sql immutable set search_path = '' as $$
  select '$ ' || replace(to_char(p_monto, 'FM999,999,999,999,999,990'), ',', '.')
$$;

create function interno.recortar(p_texto text, p_max integer default 80) returns text
language sql immutable set search_path = '' as $$
  select case when char_length(p_texto) > p_max then left(p_texto, p_max - 1) || '…' else p_texto end
$$;

-- Una fila por admin y superadmin activo, excepto quien originó la solicitud (NOTIF-01.1..2).
create function interno.notificar_admins(p_tipo text, p_movimiento_id uuid, p_venta_id uuid, p_origen_id uuid,
                                         p_titulo text, p_cuerpo text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- NOTIF-05.5: limpieza de las de más de 30 días, aprovechando el índice por fecha.
  delete from public.notificaciones where creada_en < now() - interval '30 days';
  insert into public.notificaciones (destinatario_id, tipo, movimiento_id, venta_id, origen_id, titulo, cuerpo)
  select p.id, p_tipo, p_movimiento_id, p_venta_id, p_origen_id, p_titulo, p_cuerpo
    from public.perfiles p
   where p.activo and p.rol in ('admin', 'superadmin') and p.id <> p_origen_id;
end $$;

-- Copia el resultado en las notificaciones sin resolver de una solicitud y las marca leídas para todos (NOTIF-02.6).
create function interno.resolver_notificaciones(p_movimiento_id uuid, p_venta_id uuid, p_resultado text, p_por uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.notificaciones
     set resuelta_en = now(), resultado = p_resultado, resuelta_por = p_por, leida_en = coalesce(leida_en, now())
   where resuelta_en is null
     and ((p_movimiento_id is not null and movimiento_id = p_movimiento_id)
       or (p_venta_id is not null and venta_id = p_venta_id));
end $$;

-- ========== Triggers (§19.2) ==========
create function interno.notificar_movimiento() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_nombre text;
begin
  if tg_op = 'INSERT' then
    -- NOTIF-01.1, NOTIF-01.3: solo el egreso que nace pendiente (el de un admin nace aprobado).
    if new.tipo = 'egreso' and new.estado = 'pendiente' then
      select nombre into v_nombre from public.perfiles where id = new.registrado_por;
      perform interno.notificar_admins('egreso_pendiente', new.id, null, new.registrado_por, 'Egreso pendiente',
        interno.formato_cop(new.monto) || ' · ' || interno.recortar(new.concepto) || ' · ' || v_nombre);
    end if;
  elsif old.estado = 'pendiente' and new.estado <> 'pendiente' then
    perform interno.resolver_notificaciones(new.id, null,
      case when new.estado = 'aprobado' then 'aprobada' else 'rechazada' end, new.revisado_por);
  end if;
  return null;
end $$;

create trigger movimientos_notificar after insert or update of estado on public.movimientos
  for each row execute function interno.notificar_movimiento();

create function interno.notificar_venta() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_nombre text;
begin
  -- NOTIF-01.2, NOTIF-01.6: cada solicitud (también la repetida tras un rechazo) notifica.
  if new.estado = 'anulacion_solicitada' and old.estado is distinct from 'anulacion_solicitada' then
    select nombre into v_nombre from public.perfiles where id = new.solicitada_por;
    perform interno.notificar_admins('anulacion_solicitada', null, new.id, new.solicitada_por, 'Solicitud de anulación',
      'Venta #' || new.numero || ' · ' || interno.formato_cop(new.total) || ' · '
        || interno.recortar(new.motivo_solicitud) || ' · ' || v_nombre);
  elsif old.estado = 'anulacion_solicitada' and new.estado <> 'anulacion_solicitada' then
    if new.estado = 'anulada' then
      perform interno.resolver_notificaciones(null, new.id, 'aprobada', new.anulada_por);
    else
      perform interno.resolver_notificaciones(null, new.id, 'rechazada', new.rechazada_por);
    end if;
  end if;
  return null;
end $$;

create trigger ventas_notificar after update of estado on public.ventas
  for each row execute function interno.notificar_venta();

-- NOTIF-03.8: quien deja de ser admin activo no sigue recibiendo push en ningún dispositivo.
create function interno.borrar_suscripciones_sin_rol() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.rol = 'cajero' or not new.activo then
    delete from public.suscripciones_push where usuario_id = new.id;
  end if;
  return null;
end $$;

create trigger perfiles_suscripciones after update of rol, activo on public.perfiles
  for each row execute function interno.borrar_suscripciones_sin_rol();

-- ========== RPC (§19.2) ==========
create function interno.notificacion_json(p_n public.notificaciones) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p_n.id, 'tipo', p_n.tipo, 'movimiento_id', p_n.movimiento_id, 'venta_id', p_n.venta_id,
    'numero', (select numero from public.ventas where id = p_n.venta_id),
    'titulo', p_n.titulo, 'cuerpo', p_n.cuerpo,
    'origen_nombre', (select nombre from public.perfiles where id = p_n.origen_id),
    'creada_en', p_n.creada_en, 'leida_en', p_n.leida_en, 'resuelta_en', p_n.resuelta_en, 'resultado', p_n.resultado,
    'resuelta_por_nombre', (select nombre from public.perfiles where id = p_n.resuelta_por))
$$;

create function public.mis_notificaciones(p_limite integer default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
begin
  v_yo := interno.usuario_operativo();
  perform interno.exigir_admin(v_yo);
  if p_limite is null or p_limite not between 1 and 50 then
    raise exception 'DATOS_INVALIDOS';
  end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(interno.notificacion_json(n) order by n.creada_en desc, n.id)
                         from (select * from public.notificaciones
                                where destinatario_id = v_yo.id
                                order by creada_en desc, id limit p_limite) n), '[]'::jsonb),
    'sin_leer', (select count(*) from public.notificaciones where destinatario_id = v_yo.id and leida_en is null));
end $$;

create function public.notificacion(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
  v_n public.notificaciones;
begin
  v_yo := interno.usuario_operativo();
  perform interno.exigir_admin(v_yo);
  select * into v_n from public.notificaciones where id = p_id and destinatario_id = v_yo.id;
  if not found then
    raise exception 'NO_ENCONTRADO';
  end if;
  return interno.notificacion_json(v_n);
end $$;

create function public.marcar_notificaciones_leidas(p_ids uuid[] default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
  v_n integer;
begin
  v_yo := interno.usuario_operativo();
  perform interno.exigir_admin(v_yo);
  update public.notificaciones set leida_en = now()
   where destinatario_id = v_yo.id and leida_en is null and (p_ids is null or id = any (p_ids));
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create function public.contar_notificaciones() returns integer
language plpgsql stable security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
begin
  v_yo := interno.usuario_operativo();
  perform interno.exigir_admin(v_yo);
  return (select count(*) from public.notificaciones where destinatario_id = v_yo.id and leida_en is null);
end $$;

create function public.guardar_suscripcion_push(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
begin
  v_yo := interno.usuario_operativo();
  perform interno.exigir_admin(v_yo);
  -- Un celular compartido: el endpoint pasa a ser de quien lo registra ahora.
  insert into public.suscripciones_push (usuario_id, endpoint, p256dh, auth)
  values (v_yo.id, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set usuario_id = excluded.usuario_id, p256dh = excluded.p256dh, auth = excluded.auth, creada_en = now();
end $$;

-- Cualquier usuario autenticado: el cerrar sesión de un cajero no debe fallar. Solo borra la suya.
create function public.borrar_suscripcion_push(p_endpoint text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'NO_AUTENTICADO';
  end if;
  delete from public.suscripciones_push where endpoint = p_endpoint and usuario_id = auth.uid();
end $$;

revoke execute on function interno.formato_cop(bigint), interno.recortar(text, integer),
  interno.notificar_admins(text, uuid, uuid, uuid, text, text), interno.resolver_notificaciones(uuid, uuid, text, uuid),
  interno.notificar_movimiento(), interno.notificar_venta(), interno.borrar_suscripciones_sin_rol(),
  interno.notificacion_json(public.notificaciones)
  from public, anon, authenticated, service_role;
revoke execute on function public.mis_notificaciones(integer), public.notificacion(uuid),
  public.marcar_notificaciones_leidas(uuid[]), public.contar_notificaciones(),
  public.guardar_suscripcion_push(text, text, text), public.borrar_suscripcion_push(text)
  from public, anon;
grant execute on function public.mis_notificaciones(integer), public.notificacion(uuid),
  public.marcar_notificaciones_leidas(uuid[]), public.contar_notificaciones(),
  public.guardar_suscripcion_push(text, text, text), public.borrar_suscripcion_push(text)
  to authenticated;

-- ========== Reinicio (§16, NFR-13.6) ==========
-- Igual que en 20261201001200_promociones.sql, más las notificaciones. Las suscripciones push se conservan.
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
    'promociones',            (select count(*) from public.promociones),
    'notificaciones',         (select count(*) from public.notificaciones));

  -- INV-03.3: la protección contra vaciar se levanta solo dentro de esta transacción.
  alter table public.inventario_movimientos disable trigger inventario_mov_sin_truncate;
  -- Sin cascade: si otra tabla llegara a referenciar estas, falla en vez de borrarla en silencio.
  truncate public.notificaciones, public.pagos, public.venta_items, public.inventario_movimientos, public.movimientos,
           public.ventas, public.turnos, public.promociones, public.productos restart identity;
  alter table public.inventario_movimientos enable trigger inventario_mov_sin_truncate;

  insert into public.auditoria (usuario_id, accion, entidad, entidad_id, detalle)
  values (null, 'datos_reiniciados', 'sistema', null,
          jsonb_build_object('ejecutado_por', btrim(p_ejecutado_por), 'corrida', btrim(p_corrida), 'borrados', v_borrados));

  return jsonb_build_object('borrados', v_borrados);
end $$;

revoke execute on function interno.reiniciar_datos(text, text) from public, anon, authenticated, service_role;
