begin;
create extension if not exists pgtap with schema extensions;
\ir _ayudas.psql

select plan(29);

select pruebas.crear_usuario('caj_mov') as caj \gset
select pruebas.crear_usuario('caj_mov2') as otro \gset
select pruebas.crear_usuario('adm_mov', 'admin') as adm \gset
select pruebas.crear_producto('Producto mov', 10000) as p \gset

-- ---------- Sin turno ----------
select pruebas.como(:'caj');
select throws_ok($$ select public.registrar_movimiento('egreso', 'Hielo', 3000, 'efectivo') $$, 'P0001', 'SIN_TURNO',
  'sin turno propio abierto no se registran movimientos (MOV-04.4)');
select public.abrir_turno(50000);
select (public.turno_actual()).id as t \gset

-- ---------- Egreso del cajero → pendiente (MOV-02.1) ----------
select public.registrar_movimiento('egreso', '  Compra de hielo  ', 3000, 'efectivo') as m1 \gset
select results_eq(format($$ select estado::text, concepto, revisado_por from public.movimientos where id = (%L::public.movimientos).id $$, :'m1'),
  $$ values ('pendiente'::text, 'Compra de hielo'::text, null::uuid) $$, 'egreso del cajero queda pendiente y con concepto recortado');
select (:'m1'::public.movimientos).id as m1 \gset

-- Validaciones (MOV-01)
select throws_ok($$ select public.registrar_movimiento('egreso', 'ab', 3000, 'efectivo') $$, 'P0001', 'CONCEPTO_INVALIDO', 'concepto muy corto');
select throws_ok($$ select public.registrar_movimiento('egreso', 'Hielo', 0, 'efectivo') $$, 'P0001', 'MONTO_INVALIDO', 'monto 0');
select throws_ok($$ select public.registrar_movimiento('ingreso', 'Sencillo', 1000, 'efectivo') $$, 'P0001', 'SIN_PERMISO',
  'un cajero no registra ingresos (MOV-04.2)');

-- Soporte (MOV-01.3): solo un recibo propio y existente
select throws_ok(format($$ select public.registrar_movimiento('egreso', 'Con recibo', 1000, 'efectivo', '%s/b0000000-0000-4000-8000-000000000009.webp') $$, :'caj'),
  'P0001', 'SOPORTE_INVALIDO', 'un recibo que no existe en Storage se rechaza');
insert into storage.objects (bucket_id, name) values ('recibos', :'caj' || '/b0000000-0000-4000-8000-000000000001.webp');
select lives_ok(format($$ select public.registrar_movimiento('egreso', 'Con recibo', 1000, 'efectivo', '%s/b0000000-0000-4000-8000-000000000001.webp') $$, :'caj'),
  'acepta el recibo propio subido');
select pruebas.reiniciar_rol();
insert into storage.objects (bucket_id, name) values ('recibos', :'otro' || '/b0000000-0000-4000-8000-000000000002.webp');
select pruebas.como(:'caj');
select throws_ok(format($$ select public.registrar_movimiento('egreso', 'Recibo ajeno', 1000, 'efectivo', '%s/b0000000-0000-4000-8000-000000000002.webp') $$, :'otro'),
  'P0001', 'SOPORTE_INVALIDO', 'no acepta el recibo de otro usuario');

-- ---------- Revisión: el cajero no aprueba (NFR-01.2) ----------
select throws_ok(format($$ select public.revisar_movimiento(%L, true) $$, :'m1'), 'P0001', 'SIN_PERMISO', 'un cajero no puede aprobar egresos');
select pruebas.reiniciar_rol();

-- ---------- Revisión por el admin (MOV-03) ----------
select pruebas.como(:'adm');
select throws_ok(format($$ select public.revisar_movimiento(%L, false) $$, :'m1'), 'P0001', 'MOTIVO_REQUERIDO', 'rechazar exige motivo');
select throws_ok(format($$ select public.revisar_movimiento(%L, false, 'no') $$, :'m1'), 'P0001', 'MOTIVO_REQUERIDO', 'el motivo debe tener 3 caracteres o más');
select throws_ok($$ select public.revisar_movimiento(gen_random_uuid(), true) $$, 'P0001', 'NO_ENCONTRADO', 'movimiento inexistente');
select is((public.revisar_movimiento(:'m1', false, 'Sin soporte')).estado::text, 'rechazado', 'el admin rechaza con motivo');
select throws_ok(format($$ select public.revisar_movimiento(%L, true) $$, :'m1'), 'P0001', 'YA_REVISADO', 'no se revisa dos veces (MOV-03.3)');
select ok(exists(select 1 from public.auditoria where accion = 'egreso_rechazado' and entidad_id = :'m1'::uuid and usuario_id = :'adm'::uuid
                   and detalle ->> 'motivo' = 'Sin soporte'), 'el rechazo queda auditado');

-- Egreso e ingreso del admin → aprobados al instante (MOV-02.2, MOV-04.1)
select throws_ok($$ select public.registrar_movimiento('egreso', 'Sin turno admin', 1000, 'efectivo') $$, 'P0001', 'SIN_TURNO',
  'el admin también necesita su propio turno abierto');
select public.abrir_turno(0);
select (public.registrar_movimiento('egreso', 'Domicilio', 2000, 'efectivo')) as ma \gset
select is((:'ma'::public.movimientos).estado::text, 'aprobado', 'el egreso del admin queda aprobado');
select is((:'ma'::public.movimientos).revisado_por, :'adm'::uuid, 'revisado por él mismo');
select is((public.registrar_movimiento('ingreso', 'Sencillo extra', 20000, 'efectivo')).estado::text, 'aprobado', 'el ingreso del admin queda aprobado');
select ok(exists(select 1 from public.auditoria where accion = 'egreso_autoaprobado' and usuario_id = :'adm'::uuid), 'egreso autoaprobado auditado');
select ok(exists(select 1 from public.auditoria where accion = 'ingreso_registrado' and usuario_id = :'adm'::uuid), 'ingreso auditado');
select pruebas.reiniciar_rol();

-- ---------- Recálculo al revisar el último pendiente de un turno cerrado (TURNO-05.3) ----------
select pruebas.como(:'caj');
select (public.registrar_movimiento('egreso', 'Bolsas', 4000, 'efectivo')).id as m2 \gset
select public.cerrar_turno(:'t', 46000) ->> 'estado' as estado_cierre \gset
select is(:'estado_cierre'::text, 'cerrado_pendiente', 'cierra con el egreso de bolsas pendiente');
select pruebas.reiniciar_rol();
select pruebas.como(:'adm');
select public.revisar_movimiento(id, true) from public.movimientos where turno_id = :'t' and estado = 'pendiente' and id <> :'m2';
select is((select estado::text from public.turnos where id = :'t'), 'cerrado_pendiente', 'con un pendiente todavía sin resolver sigue cerrado_pendiente');
select public.revisar_movimiento(:'m2', true);
select pruebas.reiniciar_rol();
select results_eq(format($$ select estado::text, efectivo_esperado, diferencia from public.turnos where id = %L $$, :'t'),
  $$ values ('cerrado'::text, 45000::bigint, 1000::bigint) $$,
  'al aprobar el último pendiente: esperado 50.000 − 1.000 − 4.000, diferencia recalculada y turno cerrado');

-- ---------- Devoluciones (ANUL-03.2) ----------
-- Venta del turno ya cerrado
insert into public.ventas (clave_idempotencia, turno_id, usuario_id, total) values (gen_random_uuid(), :'t', :'caj', 10000) returning id as vc \gset
select pruebas.como(:'caj');
select public.abrir_turno(0);
select throws_ok(format($$ select public.registrar_movimiento('ingreso', 'Devolución', 1000, 'efectivo', null, %L) $$, :'vc'),
  'P0001', 'SIN_PERMISO', 'una devolución no puede ser ingreso (y el cajero no registra ingresos)');
select lives_ok(format($$ select public.registrar_movimiento('egreso', 'Devolución venta', 6000, 'efectivo', null, %L) $$, :'vc'),
  'devolución parcial de una venta de turno cerrado');
select throws_ok(format($$ select public.registrar_movimiento('egreso', 'Devolución venta', 5000, 'efectivo', null, %L) $$, :'vc'),
  'P0001', 'DEVOLUCION_EXCEDE', 'las devoluciones no pueden superar el total de la venta');
select pruebas.reiniciar_rol();

-- Venta de un turno abierto: se anula, no se devuelve
select pruebas.como(:'otro');
select public.abrir_turno(0);
select pruebas.reiniciar_rol();
insert into public.ventas (clave_idempotencia, turno_id, usuario_id, total)
select gen_random_uuid(), id, :'otro', 5000 from public.turnos where usuario_id = :'otro' and estado = 'abierto' returning id as vo \gset
select pruebas.como(:'otro');
select throws_ok(format($$ select public.registrar_movimiento('egreso', 'Devolución', 1000, 'efectivo', null, %L) $$, :'vo'),
  'P0001', 'DEVOLUCION_NO_APLICA', 'una venta de turno abierto se anula, no se devuelve');
select throws_ok(format($$ select public.registrar_movimiento('egreso', 'Devolución', 1000, 'efectivo', null, %L) $$, :'vc'),
  'P0001', 'SIN_PERMISO', 'un cajero no devuelve ventas de otro cajero');
select pruebas.reiniciar_rol();

select * from finish();
rollback;
