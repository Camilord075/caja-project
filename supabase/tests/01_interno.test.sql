begin;
create extension if not exists pgtap with schema extensions;
\ir _ayudas.psql

select plan(17);

select pruebas.crear_usuario('caj_int') as caj \gset
select pruebas.crear_usuario('adm_int', 'admin') as adm \gset
select pruebas.crear_usuario('ina_int', 'cajero', false) as ina \gset
select pruebas.crear_usuario('pen_int', 'cajero', true, true) as pen \gset

-- usuario_operativo (AUTH-02.4, AUTH-03.2)
select throws_ok($$ select interno.usuario_operativo() $$, 'P0001', 'NO_AUTENTICADO', 'sin sesión → NO_AUTENTICADO');
select pruebas.solo_claims(:'ina');
select throws_ok($$ select interno.usuario_operativo() $$, 'P0001', 'USUARIO_INACTIVO', 'inactivo → USUARIO_INACTIVO');
select pruebas.solo_claims(:'pen');
select throws_ok($$ select interno.usuario_operativo() $$, 'P0001', 'CLAVE_PENDIENTE', 'clave pendiente → CLAVE_PENDIENTE');
select pruebas.solo_claims(:'caj');
select is((interno.usuario_operativo()).usuario, 'caj_int', 'usuario activo → su perfil');
select throws_ok(format($$ select interno.exigir_admin(p) from public.perfiles p where id = %L $$, :'caj'),
  'P0001', 'SIN_PERMISO', 'exigir_admin rechaza al cajero');
select lives_ok(format($$ select interno.exigir_admin(p) from public.perfiles p where id = %L $$, :'adm'),
  'exigir_admin acepta al admin');

-- es_admin / perfil_activo
select is(interno.es_admin(), false, 'cajero no es admin');
select is(interno.perfil_activo(), true, 'cajero activo');
select pruebas.solo_claims(:'adm');
select is(interno.es_admin(), true, 'admin es admin');
select pruebas.solo_claims(:'ina');
select is(interno.perfil_activo(), false, 'inactivo no está activo');

-- Permisos de ejecución: authenticated usa los auxiliares de RLS, pero no los internos
select pruebas.como(:'caj');
select lives_ok($$ select interno.es_admin() $$, 'authenticated puede ejecutar es_admin');
select throws_ok($$ select interno.usuario_operativo() $$, '42501', null, 'authenticated no ejecuta usuario_operativo');
select pruebas.reiniciar_rol();

-- calcular_esperado (TURNO-04), caso simple con inserción directa
select pruebas.turno_directo(:'caj', 1000) as t \gset
insert into public.ventas (clave_idempotencia, turno_id, usuario_id, total)
values (gen_random_uuid(), :'t', :'caj', 3500) returning id as v \gset
insert into public.pagos (venta_id, metodo, monto) values (:'v', 'efectivo', 3500);
select is(interno.calcular_esperado(:'t'), 4500::bigint, 'esperado = base + ventas en efectivo');

-- rango_bogota (REP-02.3)
select is(lower(interno.rango_bogota('2026-12-01', '2026-12-01')), '2026-12-01 05:00:00+00'::timestamptz,
  'el día empieza a la medianoche de Bogotá');
select is(upper(interno.rango_bogota('2026-12-01', '2026-12-01')), '2026-12-02 05:00:00+00'::timestamptz,
  'el rango termina al iniciar el día siguiente');
select throws_ok($$ select interno.rango_bogota('2026-12-02', '2026-12-01') $$, 'P0001', 'RANGO_INVALIDO',
  'desde > hasta → RANGO_INVALIDO');

-- auditar: usa app.actor cuando no hay auth.uid()
select pruebas.reiniciar_rol();
select set_config('app.actor', :'adm', true);
select interno.auditar('prueba', 'perfil', :'caj', '{"x":1}'::jsonb);
select is((select usuario_id from public.auditoria where accion = 'prueba'), :'adm'::uuid, 'auditar usa app.actor');

select * from finish();
rollback;
