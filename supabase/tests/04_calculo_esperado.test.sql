begin;
create extension if not exists pgtap with schema extensions;
\ir _ayudas.psql

-- TURNO-04: esperado = base + ventas_efectivo_no_anuladas + ingresos_efectivo_aprobados
--                     − egresos_efectivo_(pendientes + aprobados)
--           diferencia = contado − esperado

select plan(14);

-- Turno nuevo de un usuario nuevo, con base.
create function pruebas.turno_escenario(p_nombre text, p_base bigint) returns uuid language sql as $$
  select pruebas.turno_directo(pruebas.crear_usuario(p_nombre), p_base)
$$;

-- Venta insertada directamente con sus pagos: [["efectivo",5000],["datafono",10000],["transferencia",8000,"nequi"]]
create function pruebas.venta(p_turno uuid, p_pagos jsonb, p_estado text default 'activa') returns uuid language plpgsql as $$
declare
  v_id uuid;
  v_usuario uuid := (select usuario_id from public.turnos where id = p_turno);
begin
  insert into public.ventas (clave_idempotencia, turno_id, usuario_id, total, estado, motivo_solicitud, solicitada_por, solicitada_en, anulada_por, anulada_en)
  values (gen_random_uuid(), p_turno, v_usuario, (select sum((e ->> 1)::bigint) from jsonb_array_elements(p_pagos) e),
          p_estado::public.estado_venta,
          case when p_estado <> 'activa' then 'Prueba' end, case when p_estado <> 'activa' then v_usuario end,
          case when p_estado <> 'activa' then now() end,
          case when p_estado = 'anulada' then v_usuario end, case when p_estado = 'anulada' then now() end)
  returning id into v_id;
  insert into public.pagos (venta_id, metodo, monto, subtipo)
  select v_id, (e ->> 0)::public.metodo_pago, (e ->> 1)::bigint, (e ->> 2)::public.subtipo_transferencia from jsonb_array_elements(p_pagos) e;
  return v_id;
end $$;

create function pruebas.movimiento(p_turno uuid, p_tipo text, p_monto bigint, p_estado text, p_metodo text default 'efectivo') returns void language sql as $$
  insert into public.movimientos (turno_id, tipo, concepto, monto, metodo, estado, registrado_por, revisado_por, revisado_en, motivo_rechazo)
  select p_turno, p_tipo::public.tipo_movimiento, 'Prueba ' || p_tipo, p_monto, p_metodo::public.metodo_pago, p_estado::public.estado_movimiento,
         t.usuario_id,
         case when p_estado <> 'pendiente' then t.usuario_id end,
         case when p_estado <> 'pendiente' then now() end,
         case when p_estado = 'rechazado' then 'No aplica' end
    from public.turnos t where t.id = p_turno
$$;

-- 1. Solo base y ventas en efectivo
select pruebas.turno_escenario('esp_1', 50000) as t1 \gset
select pruebas.venta(:'t1', '[["efectivo", 10000]]');
select pruebas.venta(:'t1', '[["efectivo", 2500]]');
select is(interno.calcular_esperado(:'t1'), 62500::bigint, '1. base + ventas en efectivo');

-- 2. El egreso pendiente resta (TURNO-04: pendientes + aprobados)
select pruebas.turno_escenario('esp_2', 50000) as t2 \gset
select pruebas.venta(:'t2', '[["efectivo", 10000]]');
select pruebas.movimiento(:'t2', 'egreso', 3000, 'pendiente');
select is(interno.calcular_esperado(:'t2'), 57000::bigint, '2. el egreso pendiente resta');

-- 2b. El egreso aprobado también resta
select pruebas.movimiento(:'t2', 'egreso', 2000, 'aprobado');
select is(interno.calcular_esperado(:'t2'), 55000::bigint, '2b. el egreso aprobado resta');

-- 3. El egreso rechazado no resta (MOV-03.2)
select pruebas.turno_escenario('esp_3', 50000) as t3 \gset
select pruebas.venta(:'t3', '[["efectivo", 10000]]');
select pruebas.movimiento(:'t3', 'egreso', 3000, 'rechazado');
select is(interno.calcular_esperado(:'t3'), 60000::bigint, '3. el egreso rechazado no resta');

-- 4. La venta anulada no suma; la que solo tiene anulación solicitada sí
select pruebas.turno_escenario('esp_4', 50000) as t4 \gset
select pruebas.venta(:'t4', '[["efectivo", 10000]]', 'anulada');
select pruebas.venta(:'t4', '[["efectivo", 5000]]');
select is(interno.calcular_esperado(:'t4'), 55000::bigint, '4. la venta anulada no suma');
select pruebas.venta(:'t4', '[["efectivo", 4000]]', 'anulacion_solicitada');
select is(interno.calcular_esperado(:'t4'), 59000::bigint, '4b. la venta con anulación solicitada todavía suma');

-- 5. Pago mixto: solo la porción en efectivo
select pruebas.turno_escenario('esp_5', 50000) as t5 \gset
select pruebas.venta(:'t5', '[["efectivo", 5000], ["datafono", 10000]]');
select pruebas.venta(:'t5', '[["efectivo", 1000], ["transferencia", 2000, "daviplata"]]');
select is(interno.calcular_esperado(:'t5'), 56000::bigint, '5. pago mixto: solo suma la parte en efectivo');

-- 6. Ingreso extra aprobado en efectivo suma
select pruebas.turno_escenario('esp_6', 50000) as t6 \gset
select pruebas.movimiento(:'t6', 'ingreso', 20000, 'aprobado');
select pruebas.movimiento(:'t6', 'ingreso', 7000, 'aprobado', 'transferencia');
select is(interno.calcular_esperado(:'t6'), 70000::bigint, '6. el ingreso en efectivo suma; el ingreso por transferencia no');

-- 7. Transferencia y datáfono no afectan el efectivo, tampoco sus egresos
select pruebas.turno_escenario('esp_7', 50000) as t7 \gset
select pruebas.venta(:'t7', '[["transferencia", 8000, "nequi"]]');
select pruebas.venta(:'t7', '[["datafono", 4000]]');
select pruebas.movimiento(:'t7', 'egreso', 2000, 'aprobado', 'transferencia');
select is(interno.calcular_esperado(:'t7'), 50000::bigint, '7. transferencias y datáfono no cambian el efectivo esperado');

-- 8. Todo junto
select pruebas.turno_escenario('esp_8', 100000) as t8 \gset
select pruebas.venta(:'t8', '[["efectivo", 30000]]');
select pruebas.venta(:'t8', '[["efectivo", 12000]]', 'anulada');
select pruebas.venta(:'t8', '[["efectivo", 6000], ["transferencia", 4000, "bancolombia"]]');
select pruebas.movimiento(:'t8', 'egreso', 5000, 'aprobado');
select pruebas.movimiento(:'t8', 'egreso', 1000, 'pendiente');
select pruebas.movimiento(:'t8', 'egreso', 9000, 'rechazado');
select pruebas.movimiento(:'t8', 'ingreso', 10000, 'aprobado');
select is(interno.calcular_esperado(:'t8'), 140000::bigint, '8. 100.000 + 36.000 + 10.000 − 6.000 = 140.000');

-- 9. Diferencia: sobrante, faltante y cuadrado, cerrando con cerrar_turno (TURNO-03.2)
select (select usuario_id from public.turnos where id = :'t1') as u1 \gset
select pruebas.como(:'u1');
select is((public.cerrar_turno(:'t1', 63000) ->> 'diferencia')::bigint, 500::bigint, '9a. contado mayor → sobrante positivo');
select pruebas.reiniciar_rol();

select (select usuario_id from public.turnos where id = :'t3') as u3 \gset
select pruebas.como(:'u3');
select is((public.cerrar_turno(:'t3', 59000) ->> 'diferencia')::bigint, -1000::bigint, '9b. contado menor → faltante negativo');
select pruebas.reiniciar_rol();

select (select usuario_id from public.turnos where id = :'t7') as u7 \gset
select pruebas.como(:'u7');
select is((public.cerrar_turno(:'t7', 50000) ->> 'diferencia')::bigint, 0::bigint, '9c. contado igual → cuadrado');
select pruebas.reiniciar_rol();

-- 10. El turno cerrado guarda el esperado del momento del cierre
select is((select efectivo_esperado from public.turnos where id = :'t1'), 62500::bigint, '10. el esperado queda guardado en el turno');

select * from finish();
rollback;
