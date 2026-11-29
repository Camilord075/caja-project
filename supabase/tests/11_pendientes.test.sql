begin;
create extension if not exists pgtap with schema extensions;
\ir _ayudas.psql

select plan(8);

-- Base limpia de pendientes para esta prueba (los datos existentes se resuelven dentro de la transacción)
update public.movimientos set estado = 'rechazado', revisado_por = registrado_por, revisado_en = now(), motivo_rechazo = 'Prueba' where estado = 'pendiente';
update public.ventas set estado = 'activa' where estado = 'anulacion_solicitada';

select pruebas.crear_usuario('caj_pen') as caj \gset
select pruebas.crear_usuario('adm_pen', 'admin') as adm \gset
select pruebas.turno_directo(:'caj', 0) as t \gset

-- Egreso pendiente (más antiguo), solicitud de anulación y otro egreso (más reciente)
insert into public.movimientos (turno_id, tipo, concepto, monto, metodo, estado, registrado_por, creado_en)
values (:'t', 'egreso', 'Hielo', 3000, 'efectivo', 'pendiente', :'caj', now() - interval '3 hours') returning id as m1 \gset
insert into public.ventas (clave_idempotencia, turno_id, usuario_id, total, estado, motivo_solicitud, solicitada_por, solicitada_en)
values (gen_random_uuid(), :'t', :'caj', 8000, 'anulacion_solicitada', 'Cliente desistió', :'caj', now() - interval '2 hours') returning id as v1 \gset
insert into public.movimientos (turno_id, tipo, concepto, monto, metodo, estado, registrado_por, creado_en)
values (:'t', 'egreso', 'Bolsas', 1500, 'transferencia', 'pendiente', :'caj', now() - interval '1 hour') returning id as m2 \gset

select pruebas.como(:'adm');
select is(public.contar_pendientes(), 3, 'cuenta egresos pendientes y anulaciones solicitadas (REP-01.2)');
select results_eq(
  $$ select tipo, monto, texto from public.bandeja_pendientes() $$,
  $$ values ('egreso'::text, 3000::bigint, 'Hielo'::text), ('anulacion'::text, 8000::bigint, 'Cliente desistió'::text), ('egreso'::text, 1500::bigint, 'Bolsas'::text) $$,
  'une los dos tipos del más antiguo al más reciente (REP-01.1)');
select is((select usuario_nombre from public.bandeja_pendientes() where id = :'v1'), 'Caj_pen', 'incluye quién lo pidió');
select is((select numero_venta is not null from public.bandeja_pendientes() where id = :'v1'), true, 'incluye el número de la venta');
select is((select turno_estado::text from public.bandeja_pendientes() where id = :'m1'), 'abierto', 'incluye el estado del turno');
select is((select metodo::text from public.bandeja_pendientes() where id = :'m2'), 'transferencia', 'incluye el método del egreso');
select pruebas.reiniciar_rol();

-- El contador cuadra con la lista tras resolver uno
select pruebas.como(:'adm');
select public.revisar_movimiento(:'m1', true);
select is(public.contar_pendientes(), (select count(*)::int from public.bandeja_pendientes()), 'el contador cuadra con la lista');
select pruebas.reiniciar_rol();

select pruebas.como(:'caj');
select throws_ok($$ select public.contar_pendientes() $$, 'P0001', 'SIN_PERMISO', 'un cajero no ve la bandeja');
select pruebas.reiniciar_rol();

select * from finish();
rollback;
