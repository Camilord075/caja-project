begin;
create extension if not exists pgtap with schema extensions;
\ir _ayudas.psql

select plan(31);

select pruebas.crear_usuario('caj_tur') as caj \gset
select pruebas.crear_usuario('caj_tur2') as otro \gset
select pruebas.crear_usuario('adm_tur', 'admin') as adm \gset
select pruebas.crear_producto('Tinto turno', 1500) as p \gset

-- ---------- turno_actual (TURNO-01.4) ----------
select pruebas.como(:'caj');
select is((public.turno_actual()).id, null, 'sin turno abierto → null');

-- ---------- abrir_turno (TURNO-01, TURNO-02) ----------
select throws_ok($$ select public.abrir_turno(-1) $$, 'P0001', 'MONTO_INVALIDO', 'base negativa rechazada');
select throws_ok($$ select public.abrir_turno(null) $$, 'P0001', 'MONTO_INVALIDO', 'base nula rechazada');
select is((public.abrir_turno(50000)).base, 50000::bigint, 'abre el turno con su base');
select is((public.turno_actual()).estado::text, 'abierto', 'turno_actual devuelve el turno abierto');
select throws_ok($$ select public.abrir_turno(0) $$, 'P0001', 'TURNO_YA_ABIERTO', 'no se abre un segundo turno');
select (public.turno_actual()).id as t \gset
select pruebas.reiniciar_rol();

select pruebas.como_anon();
select throws_ok($$ select public.abrir_turno(0) $$, '42501', null, 'anon no puede abrir turnos');
select pruebas.reiniciar_rol();

-- Datos del turno insertados directamente (las funciones de venta y movimientos llegan después)
insert into public.ventas (clave_idempotencia, turno_id, usuario_id, total) values (gen_random_uuid(), :'t', :'caj', 10000) returning id as v1 \gset
insert into public.pagos (venta_id, metodo, monto) values (:'v1', 'efectivo', 10000);
insert into public.ventas (clave_idempotencia, turno_id, usuario_id, total) values (gen_random_uuid(), :'t', :'caj', 8000) returning id as v2 \gset
insert into public.pagos (venta_id, metodo, subtipo, monto) values (:'v2', 'transferencia', 'nequi', 8000);
insert into public.ventas (clave_idempotencia, turno_id, usuario_id, total) values (gen_random_uuid(), :'t', :'caj', 15000) returning id as v3 \gset
insert into public.pagos (venta_id, metodo, monto) values (:'v3', 'efectivo', 5000), (:'v3', 'datafono', 10000);
insert into public.movimientos (turno_id, tipo, concepto, monto, metodo, estado, registrado_por)
values (:'t', 'egreso', 'Hielo', 3000, 'efectivo', 'pendiente', :'caj') returning id as m1 \gset

-- ---------- resumen_turno: vista limitada para el cajero con turno abierto (TURNO-03.1) ----------
select pruebas.como(:'caj');
select is(public.resumen_turno(:'t') ->> 'vista', 'limitada', 'el cajero con turno abierto recibe la vista limitada');
select is((public.resumen_turno(:'t') ->> 'total_general')::bigint, 33000::bigint, 'incluye el total general vendido');
select is((public.resumen_turno(:'t') ->> 'num_ventas')::int, 3, 'y el número de ventas');
select ok(not (public.resumen_turno(:'t') ? 'esperado') and not (public.resumen_turno(:'t') ? 'por_metodo'),
  'no expone el esperado ni los totales por método');
select pruebas.reiniciar_rol();

select pruebas.como(:'otro');
select throws_ok(format($$ select public.resumen_turno(%L) $$, :'t'), 'P0001', 'TURNO_NO_PERMITIDO', 'otro cajero no ve el resumen');
select pruebas.reiniciar_rol();

select pruebas.como(:'adm');
select is(public.resumen_turno(:'t') ->> 'vista', 'completa', 'el admin ve la vista completa aunque el turno esté abierto');
select is((public.resumen_turno(:'t') ->> 'esperado')::bigint, 62000::bigint, 'esperado en vivo = 50.000 + 15.000 efectivo − 3.000 egreso pendiente');
-- TURNO-08: ni el admin cierra un turno ajeno
select throws_ok(format($$ select public.cerrar_turno(%L, 62000) $$, :'t'), 'P0001', 'TURNO_NO_PERMITIDO', 'el admin no cierra el turno de otro');
select pruebas.reiniciar_rol();

-- ---------- cerrar_turno (TURNO-03..05) ----------
select pruebas.como(:'caj');
select throws_ok(format($$ select public.cerrar_turno(%L, -5) $$, :'t'), 'P0001', 'MONTO_INVALIDO', 'contado negativo rechazado');
select public.cerrar_turno(:'t', 61000) as r \gset
select is((:'r'::jsonb) ->> 'vista', 'completa', 'al cerrar recibe el resumen completo');
select is((:'r'::jsonb) ->> 'estado', 'cerrado_pendiente', 'con un egreso pendiente queda cerrado_pendiente');
select is((:'r'::jsonb) ->> 'esperado', '62000', 'esperado calculado en el servidor');
select is((:'r'::jsonb) ->> 'diferencia', '-1000', 'diferencia = contado − esperado (faltante)');
select is(((:'r'::jsonb) -> 'por_metodo' ->> 'efectivo')::bigint, 15000::bigint, 'total en efectivo');
select is(((:'r'::jsonb) -> 'por_metodo' -> 'transferencia' ->> 'nequi')::bigint, 8000::bigint, 'desglose de transferencias por subtipo (TURNO-06)');
select is(((:'r'::jsonb) -> 'por_metodo' ->> 'datafono')::bigint, 10000::bigint, 'total en datáfono');
select is(((:'r'::jsonb) -> 'pendientes' ->> 'egresos')::int, 1, 'cuenta los egresos pendientes');
select throws_ok(format($$ select public.cerrar_turno(%L, 1) $$, :'t'), 'P0001', 'TURNO_NO_PERMITIDO', 'no se cierra dos veces');
select is((public.turno_actual()).id, null, 'tras cerrar ya no hay turno abierto');
select is(public.resumen_turno(:'t') ->> 'vista', 'completa', 'el cajero ve el resumen completo de su turno cerrado');
select pruebas.reiniciar_rol();

-- ---------- recalcular_turno (TURNO-05.3, TURNO-05.4) ----------
update public.movimientos set estado = 'rechazado', revisado_por = :'adm', revisado_en = now(), motivo_rechazo = 'Sin soporte' where id = :'m1';
select pruebas.solo_claims(:'adm');
select interno.recalcular_turno(:'t');
select results_eq(
  format($$ select estado::text, efectivo_esperado, diferencia from public.turnos where id = %L $$, :'t'),
  $$ values ('cerrado'::text, 65000::bigint, -4000::bigint) $$,
  'al resolverse el último pendiente: esperado y diferencia recalculados y turno cerrado');
select ok(exists(select 1 from public.auditoria where accion = 'turno_recalculado' and entidad_id = :'t'::uuid
                   and detalle @> '{"esperado_antes":62000,"esperado_despues":65000}'::jsonb),
  'el recálculo queda auditado');

-- Sin pendientes al cerrar → cerrado directo
select pruebas.como(:'otro');
select public.abrir_turno(1000) as t2 \gset
select (public.turno_actual()).id as t2 \gset
select is(public.cerrar_turno(:'t2', 1000) ->> 'estado', 'cerrado', 'sin pendientes queda cerrado');
select is((select diferencia from public.turnos where id = :'t2'), 0::bigint, 'cuadrado: diferencia 0');
select pruebas.reiniciar_rol();

select * from finish();
rollback;
