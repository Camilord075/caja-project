-- Movimientos (design.md §5.5, §5.6): egresos, ingresos extra, devoluciones y revisión del admin.

create function public.registrar_movimiento(
  p_tipo public.tipo_movimiento,
  p_concepto text,
  p_monto bigint,
  p_metodo public.metodo_pago,
  p_soporte_path text default null,
  p_venta_devuelta_id uuid default null
) returns public.movimientos
language plpgsql security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
  v_turno public.turnos;
  v_venta public.ventas;
  v_estado_turno_venta public.estado_turno;
  v_concepto text := btrim(coalesce(p_concepto, ''));
  v_mov public.movimientos;
  v_es_admin boolean;
begin
  v_yo := interno.usuario_operativo();
  v_es_admin := v_yo.rol <> 'cajero';

  -- MOV-04.3: siempre en el turno abierto de quien registra.
  select * into v_turno from public.turnos where usuario_id = v_yo.id and estado = 'abierto' for share;
  if not found then
    raise exception 'SIN_TURNO';
  end if;
  if p_tipo is null or p_metodo is null then
    raise exception 'DATOS_INVALIDOS';
  end if;
  if p_tipo = 'ingreso' and not v_es_admin then
    raise exception 'SIN_PERMISO';
  end if;
  if char_length(v_concepto) not between 3 and 120 then
    raise exception 'CONCEPTO_INVALIDO';
  end if;
  if p_monto is null or p_monto <= 0 then
    raise exception 'MONTO_INVALIDO';
  end if;

  -- MOV-01.3: recibo propio, ya subido al bucket privado.
  if p_soporte_path is not null then
    if p_soporte_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$'
       or split_part(p_soporte_path, '/', 1) <> v_yo.id::text
       or not exists (select 1 from storage.objects where bucket_id = 'recibos' and name = p_soporte_path) then
      raise exception 'SOPORTE_INVALIDO';
    end if;
  end if;

  -- ANUL-03.2: devolución de una venta de un turno ya cerrado.
  if p_venta_devuelta_id is not null then
    if p_tipo <> 'egreso' then
      raise exception 'SIN_PERMISO';
    end if;
    select * into v_venta from public.ventas where id = p_venta_devuelta_id;
    if not found then
      raise exception 'NO_ENCONTRADO';
    end if;
    if not v_es_admin and v_venta.usuario_id <> v_yo.id then
      raise exception 'SIN_PERMISO';
    end if;
    select estado into v_estado_turno_venta from public.turnos where id = v_venta.turno_id;
    if v_estado_turno_venta <> 'cerrado' then
      raise exception 'DEVOLUCION_NO_APLICA';
    end if;
    if v_venta.estado = 'anulada' then
      raise exception 'ESTADO_INVALIDO';
    end if;
    if p_monto + coalesce((select sum(monto) from public.movimientos
                            where venta_devuelta_id = v_venta.id and estado <> 'rechazado'), 0) > v_venta.total then
      raise exception 'DEVOLUCION_EXCEDE' using detail = jsonb_build_object('total', v_venta.total)::text;
    end if;
  end if;

  -- MOV-02: el egreso del cajero queda pendiente; lo del admin, aprobado.
  insert into public.movimientos (turno_id, tipo, concepto, monto, metodo, soporte_path, estado,
                                  registrado_por, revisado_por, revisado_en, venta_devuelta_id)
  values (v_turno.id, p_tipo, v_concepto, p_monto, p_metodo, p_soporte_path,
          case when v_es_admin then 'aprobado' else 'pendiente' end::public.estado_movimiento,
          v_yo.id,
          case when v_es_admin then v_yo.id end,
          case when v_es_admin then now() end,
          p_venta_devuelta_id)
  returning * into v_mov;

  if v_es_admin then
    perform interno.auditar(case when p_tipo = 'ingreso' then 'ingreso_registrado' else 'egreso_autoaprobado' end,
      'movimiento', v_mov.id,
      jsonb_build_object('monto', p_monto, 'concepto', v_concepto, 'metodo', p_metodo, 'venta_devuelta_id', p_venta_devuelta_id));
  end if;
  return v_mov;
end $$;

create function public.revisar_movimiento(p_movimiento_id uuid, p_aprobar boolean, p_motivo text default null)
returns public.movimientos
language plpgsql security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
  v_turno_id uuid;
  v_mov public.movimientos;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  v_yo := interno.usuario_operativo();
  perform interno.exigir_admin(v_yo);
  if p_aprobar is null then
    raise exception 'DATOS_INVALIDOS';
  end if;

  select turno_id into v_turno_id from public.movimientos where id = p_movimiento_id;
  if not found then
    raise exception 'NO_ENCONTRADO';
  end if;
  -- Orden de bloqueo: turno y luego movimiento (design.md §5).
  perform 1 from public.turnos where id = v_turno_id for update;
  select * into v_mov from public.movimientos where id = p_movimiento_id for update;
  if v_mov.estado <> 'pendiente' then
    raise exception 'YA_REVISADO';
  end if;
  if not p_aprobar and (v_motivo is null or char_length(v_motivo) not between 3 and 200) then
    raise exception 'MOTIVO_REQUERIDO';
  end if;

  update public.movimientos
     set estado = case when p_aprobar then 'aprobado' else 'rechazado' end::public.estado_movimiento,
         revisado_por = v_yo.id,
         revisado_en = now(),
         motivo_rechazo = case when p_aprobar then null else v_motivo end
   where id = p_movimiento_id
  returning * into v_mov;

  perform interno.auditar(case when p_aprobar then 'egreso_aprobado' else 'egreso_rechazado' end, 'movimiento', v_mov.id,
    jsonb_build_object('monto', v_mov.monto, 'concepto', v_mov.concepto, 'motivo', v_mov.motivo_rechazo));
  perform interno.recalcular_turno(v_turno_id);
  return v_mov;
end $$;

revoke execute on function public.registrar_movimiento(public.tipo_movimiento, text, bigint, public.metodo_pago, text, uuid) from public, anon;
revoke execute on function public.revisar_movimiento(uuid, boolean, text) from public, anon;
grant execute on function public.registrar_movimiento(public.tipo_movimiento, text, bigint, public.metodo_pago, text, uuid) to authenticated;
grant execute on function public.revisar_movimiento(uuid, boolean, text) to authenticated;
