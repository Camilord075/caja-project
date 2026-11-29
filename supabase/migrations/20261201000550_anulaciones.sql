-- Anulaciones (design.md §5.7..§5.9): solicitar, resolver y anular directo. Siempre la venta completa; nada se borra.

-- Bloquea turno y venta en ese orden (design.md §5) y devuelve el estado del turno (o NO_ENCONTRADO).
create function interno.bloquear_venta(p_venta_id uuid) returns public.estado_turno
language plpgsql security definer set search_path = '' as $$
declare
  v_turno_id uuid;
  v_estado public.estado_turno;
begin
  select turno_id into v_turno_id from public.ventas where id = p_venta_id;
  if not found then
    raise exception 'NO_ENCONTRADO';
  end if;
  select estado into v_estado from public.turnos where id = v_turno_id for update;
  perform 1 from public.ventas where id = p_venta_id for update;
  return v_estado;
end $$;

create function interno.motivo_valido(p_motivo text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := btrim(coalesce(p_motivo, ''));
begin
  if char_length(v) not between 3 and 200 then
    raise exception 'MOTIVO_REQUERIDO';
  end if;
  return v;
end $$;

-- ---------- solicitar_anulacion (ANUL-01, ANUL-02.1, ANUL-02.2, ANUL-03.1) ----------
create function public.solicitar_anulacion(p_venta_id uuid, p_motivo text) returns public.ventas
language plpgsql security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
  v_venta public.ventas;
  v_estado_turno public.estado_turno;
  v_motivo text;
begin
  v_yo := interno.usuario_operativo();
  v_estado_turno := interno.bloquear_venta(p_venta_id);
  select * into v_venta from public.ventas where id = p_venta_id;
  if v_yo.rol = 'cajero' and v_venta.usuario_id <> v_yo.id then
    raise exception 'SIN_PERMISO';
  end if;
  if v_estado_turno = 'cerrado' then
    raise exception 'TURNO_CERRADO';
  end if;
  if v_venta.estado <> 'activa' then
    raise exception 'ESTADO_INVALIDO';
  end if;
  v_motivo := interno.motivo_valido(p_motivo);

  update public.ventas
     set estado = 'anulacion_solicitada', motivo_solicitud = v_motivo, solicitada_por = v_yo.id, solicitada_en = now(),
         motivo_rechazo = null, rechazada_por = null, rechazada_en = null
   where id = p_venta_id
  returning * into v_venta;
  perform interno.auditar('anulacion_solicitada', 'venta', v_venta.id,
    jsonb_build_object('numero', v_venta.numero, 'total', v_venta.total, 'motivo', v_motivo));
  return v_venta;
end $$;

-- ---------- resolver_anulacion (ANUL-02.3, ANUL-02.4, TURNO-05.3) ----------
create function public.resolver_anulacion(p_venta_id uuid, p_aprobar boolean, p_motivo_rechazo text default null) returns public.ventas
language plpgsql security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
  v_venta public.ventas;
  v_estado_turno public.estado_turno;
  v_motivo text;
begin
  v_yo := interno.usuario_operativo();
  perform interno.exigir_admin(v_yo);
  if p_aprobar is null then
    raise exception 'DATOS_INVALIDOS';
  end if;
  v_estado_turno := interno.bloquear_venta(p_venta_id);
  select * into v_venta from public.ventas where id = p_venta_id;
  if v_venta.estado <> 'anulacion_solicitada' then
    raise exception 'YA_REVISADO';
  end if;

  if p_aprobar then
    update public.ventas set estado = 'anulada', anulada_por = v_yo.id, anulada_en = now()
     where id = p_venta_id returning * into v_venta;
    perform interno.auditar('anulacion_aprobada', 'venta', v_venta.id,
      jsonb_build_object('numero', v_venta.numero, 'total', v_venta.total, 'motivo', v_venta.motivo_solicitud));
  else
    v_motivo := interno.motivo_valido(p_motivo_rechazo);
    update public.ventas set estado = 'activa', motivo_rechazo = v_motivo, rechazada_por = v_yo.id, rechazada_en = now()
     where id = p_venta_id returning * into v_venta;
    perform interno.auditar('anulacion_rechazada', 'venta', v_venta.id,
      jsonb_build_object('numero', v_venta.numero, 'total', v_venta.total, 'motivo', v_motivo));
  end if;

  perform interno.recalcular_turno(v_venta.turno_id);
  return v_venta;
end $$;

-- ---------- anular_venta: anulación directa del admin (ANUL-02.3, ANUL-03) ----------
create function public.anular_venta(p_venta_id uuid, p_motivo text) returns public.ventas
language plpgsql security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
  v_venta public.ventas;
  v_estado_turno public.estado_turno;
  v_motivo text;
begin
  v_yo := interno.usuario_operativo();
  perform interno.exigir_admin(v_yo);
  v_estado_turno := interno.bloquear_venta(p_venta_id);
  select * into v_venta from public.ventas where id = p_venta_id;
  if v_estado_turno = 'cerrado' then
    raise exception 'TURNO_CERRADO';
  end if;
  if v_venta.estado <> 'activa' then
    raise exception 'ESTADO_INVALIDO';
  end if;
  v_motivo := interno.motivo_valido(p_motivo);

  update public.ventas set estado = 'anulada', motivo_anulacion = v_motivo, anulada_por = v_yo.id, anulada_en = now()
   where id = p_venta_id returning * into v_venta;
  perform interno.auditar('venta_anulada', 'venta', v_venta.id,
    jsonb_build_object('numero', v_venta.numero, 'total', v_venta.total, 'motivo', v_motivo));
  perform interno.recalcular_turno(v_venta.turno_id);
  return v_venta;
end $$;

revoke execute on function interno.bloquear_venta(uuid) from public, anon, authenticated;
revoke execute on function interno.motivo_valido(text) from public, anon, authenticated;
revoke execute on function public.solicitar_anulacion(uuid, text) from public, anon;
revoke execute on function public.resolver_anulacion(uuid, boolean, text) from public, anon;
revoke execute on function public.anular_venta(uuid, text) from public, anon;
grant execute on function public.solicitar_anulacion(uuid, text) to authenticated;
grant execute on function public.resolver_anulacion(uuid, boolean, text) to authenticated;
grant execute on function public.anular_venta(uuid, text) to authenticated;
