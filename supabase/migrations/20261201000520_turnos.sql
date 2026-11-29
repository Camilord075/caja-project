-- Turnos (design.md §5.1, §5.4, §5.10, §5.11): abrir, cerrar a ciegas, resumen y recálculo.

-- ---------- abrir_turno (TURNO-01, TURNO-02) ----------
create function public.abrir_turno(p_base bigint) returns public.turnos
language plpgsql security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
  v_turno public.turnos;
begin
  -- Bloquea el perfil para que una desactivación simultánea vea este turno (USR-02.7).
  perform 1 from public.perfiles where id = auth.uid() for share;
  v_yo := interno.usuario_operativo();
  if p_base is null or p_base < 0 then
    raise exception 'MONTO_INVALIDO';
  end if;
  begin
    insert into public.turnos (usuario_id, base) values (v_yo.id, p_base) returning * into v_turno;
  exception when unique_violation then
    raise exception 'TURNO_YA_ABIERTO';
  end;
  return v_turno;
end $$;

-- ---------- resumen_turno (TURNO-03.1, TURNO-03.3, TURNO-06) ----------
create function public.resumen_turno(p_turno_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
  v_t public.turnos;
  v_nombre text;
  v_ventas jsonb;
  v_metodos jsonb;
  v_mov jsonb;
begin
  v_yo := interno.usuario_operativo();
  select * into v_t from public.turnos where id = p_turno_id;
  if not found then
    raise exception 'NO_ENCONTRADO';
  end if;
  select nombre into v_nombre from public.perfiles where id = v_t.usuario_id;
  if v_t.usuario_id <> v_yo.id and v_yo.rol = 'cajero' then
    raise exception 'TURNO_NO_PERMITIDO';
  end if;

  select jsonb_build_object(
           'num', count(*) filter (where estado <> 'anulada'),
           'total', coalesce(sum(total) filter (where estado <> 'anulada'), 0),
           'anuladas_num', count(*) filter (where estado = 'anulada'),
           'anuladas_valor', coalesce(sum(total) filter (where estado = 'anulada'), 0))
    into v_ventas
    from public.ventas where turno_id = p_turno_id;

  -- Vista limitada: el dueño (no admin) con el turno abierto no ve esperado ni totales por método.
  if v_yo.rol = 'cajero' and v_t.estado = 'abierto' then
    return jsonb_build_object(
      'vista', 'limitada', 'id', v_t.id, 'estado', v_t.estado, 'abierto_en', v_t.abierto_en,
      'base', v_t.base, 'num_ventas', v_ventas -> 'num', 'total_general', v_ventas -> 'total');
  end if;

  select jsonb_build_object(
           'efectivo', coalesce(sum(p.monto) filter (where p.metodo = 'efectivo'), 0),
           'datafono', coalesce(sum(p.monto) filter (where p.metodo = 'datafono'), 0),
           'transferencia', jsonb_build_object(
             'total', coalesce(sum(p.monto) filter (where p.metodo = 'transferencia'), 0),
             'nequi', coalesce(sum(p.monto) filter (where p.subtipo = 'nequi'), 0),
             'daviplata', coalesce(sum(p.monto) filter (where p.subtipo = 'daviplata'), 0),
             'bancolombia', coalesce(sum(p.monto) filter (where p.subtipo = 'bancolombia'), 0),
             'otro', coalesce(sum(p.monto) filter (where p.subtipo = 'otro'), 0)))
    into v_metodos
    from public.pagos p join public.ventas v on v.id = p.venta_id
   where v.turno_id = p_turno_id and v.estado <> 'anulada';

  select jsonb_build_object(
           'ingresos_efectivo', coalesce(sum(monto) filter (where tipo = 'ingreso' and metodo = 'efectivo'), 0),
           'ingresos_otros', coalesce(sum(monto) filter (where tipo = 'ingreso' and metodo <> 'efectivo'), 0),
           'egresos_efectivo', jsonb_build_object(
             'aprobados', coalesce(sum(monto) filter (where tipo = 'egreso' and metodo = 'efectivo' and estado = 'aprobado'), 0),
             'pendientes', coalesce(sum(monto) filter (where tipo = 'egreso' and metodo = 'efectivo' and estado = 'pendiente'), 0),
             'rechazados', coalesce(sum(monto) filter (where tipo = 'egreso' and metodo = 'efectivo' and estado = 'rechazado'), 0)),
           'egresos_otros', coalesce(sum(monto) filter (where tipo = 'egreso' and metodo <> 'efectivo' and estado <> 'rechazado'), 0),
           'egresos_pendientes', count(*) filter (where estado = 'pendiente'))
    into v_mov
    from public.movimientos where turno_id = p_turno_id;

  return jsonb_build_object(
    'vista', 'completa',
    'id', v_t.id,
    'estado', v_t.estado,
    'usuario', jsonb_build_object('id', v_t.usuario_id, 'nombre', v_nombre),
    'abierto_en', v_t.abierto_en,
    'cerrado_en', v_t.cerrado_en,
    'base', v_t.base,
    'ventas', v_ventas,
    'por_metodo', v_metodos,
    'ingresos_efectivo', v_mov -> 'ingresos_efectivo',
    'ingresos_otros', v_mov -> 'ingresos_otros',
    'egresos_efectivo', v_mov -> 'egresos_efectivo',
    'egresos_otros', v_mov -> 'egresos_otros',
    'esperado', case when v_t.estado = 'abierto' then interno.calcular_esperado(v_t.id) else v_t.efectivo_esperado end,
    'contado', v_t.efectivo_contado,
    'diferencia', v_t.diferencia,
    'pendientes', jsonb_build_object(
      'egresos', v_mov -> 'egresos_pendientes',
      'anulaciones', (select count(*) from public.ventas where turno_id = p_turno_id and estado = 'anulacion_solicitada')));
end $$;

-- ---------- cerrar_turno: cierre ciego (TURNO-03, TURNO-04, TURNO-05, TURNO-08) ----------
create function public.cerrar_turno(p_turno_id uuid, p_contado bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
  v_t public.turnos;
  v_esperado bigint;
begin
  v_yo := interno.usuario_operativo();
  select * into v_t from public.turnos where id = p_turno_id for update;
  -- Solo el dueño, sin importar el rol, y solo si está abierto.
  if not found or v_t.usuario_id <> v_yo.id or v_t.estado <> 'abierto' then
    raise exception 'TURNO_NO_PERMITIDO';
  end if;
  if p_contado is null or p_contado < 0 then
    raise exception 'MONTO_INVALIDO';
  end if;

  v_esperado := interno.calcular_esperado(p_turno_id);
  update public.turnos
     set estado = case when interno.tiene_pendientes(p_turno_id) then 'cerrado_pendiente' else 'cerrado' end::public.estado_turno,
         cerrado_en = now(),
         efectivo_contado = p_contado,
         efectivo_esperado = v_esperado,
         diferencia = p_contado - v_esperado
   where id = p_turno_id;

  return public.resumen_turno(p_turno_id);
end $$;

-- ---------- recalcular_turno (TURNO-05.3, TURNO-05.4, TURNO-05.6) ----------
-- Solo la llaman otras funciones (nunca un cliente). Supone que el turno ya está bloqueado.
create function interno.recalcular_turno(p_turno_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_t public.turnos;
  v_esperado bigint;
  v_estado public.estado_turno;
begin
  select * into v_t from public.turnos where id = p_turno_id;
  if not found or v_t.estado <> 'cerrado_pendiente' then
    return;
  end if;
  v_esperado := interno.calcular_esperado(p_turno_id);
  v_estado := case when interno.tiene_pendientes(p_turno_id) then 'cerrado_pendiente' else 'cerrado' end;
  update public.turnos
     set efectivo_esperado = v_esperado,
         diferencia = efectivo_contado - v_esperado,
         estado = v_estado
   where id = p_turno_id;
  perform interno.auditar('turno_recalculado', 'turno', p_turno_id, jsonb_build_object(
    'esperado_antes', v_t.efectivo_esperado, 'esperado_despues', v_esperado,
    'diferencia_antes', v_t.diferencia, 'diferencia_despues', v_t.efectivo_contado - v_esperado,
    'estado', v_estado));
end $$;

revoke execute on function interno.recalcular_turno(uuid) from public, anon, authenticated;
revoke execute on function public.abrir_turno(bigint) from public, anon;
revoke execute on function public.resumen_turno(uuid) from public, anon;
revoke execute on function public.cerrar_turno(uuid, bigint) from public, anon;
grant execute on function public.abrir_turno(bigint) to authenticated;
grant execute on function public.resumen_turno(uuid) to authenticated;
grant execute on function public.cerrar_turno(uuid, bigint) to authenticated;
