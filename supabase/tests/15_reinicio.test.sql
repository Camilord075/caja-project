-- Reinicio de datos de prueba (NFR-13, design.md §16).
begin;
create extension if not exists pgtap with schema extensions;
\ir _ayudas.psql

select plan(21);

-- ---------- Datos de operación: venta con rebaja, egreso, devolución e inventario ----------
select pruebas.crear_usuario('caj_rei') as caj \gset
select pruebas.crear_usuario('adm_rei', 'admin') as adm \gset
select pruebas.crear_producto('Arepa reinicio', 5000) as p1 \gset
select pruebas.crear_producto('Tinto reinicio', 1500, true, 0) as p2 \gset

select pruebas.como(:'caj');
select public.abrir_turno(10000);
select (public.turno_actual()).id as t1 \gset
select (public.registrar_venta(gen_random_uuid(),
  jsonb_build_array(jsonb_build_object('producto_id', :'p1', 'cantidad', 2, 'precio', 5000),
                    jsonb_build_object('producto_id', :'p1', 'cantidad', 1, 'precio', 5000, 'rebaja', 4000)),
  '[{"metodo":"efectivo","monto":14000}]') ->> 'venta_id') as v1 \gset
select public.cerrar_turno(:'t1', 24000);
select public.abrir_turno(5000);
select public.registrar_movimiento('egreso', 'Devolución venta', 5000, 'efectivo', null, :'v1');
select public.registrar_movimiento('egreso', 'Compra de hielo', 2000, 'efectivo');
select pruebas.reiniciar_rol();
select pruebas.como(:'adm');
select public.registrar_entrada(:'p2', 7, 'Compra');
select public.guardar_promocion(:'p2', 'lleva_paga', 2, 1, null, true);
select public.guardar_suscripcion_push('https://push.test/reinicio', repeat('B', 87), repeat('a', 22));
select pruebas.reiniciar_rol();

-- Conteos antes del reinicio
select count(*) as n_ventas from public.ventas \gset
select count(*) as n_items from public.venta_items \gset
select count(*) as n_pagos from public.pagos \gset
select count(*) as n_turnos from public.turnos \gset
select count(*) as n_movs from public.movimientos \gset
select count(*) as n_prod from public.productos \gset
select count(*) as n_inv from public.inventario_movimientos \gset
select count(*) as n_promo from public.promociones \gset
select count(*) as n_notif from public.notificaciones \gset
select count(*) as n_perfiles from public.perfiles \gset
select count(*) as n_usuarios from auth.users \gset
select count(*) as n_auditoria from public.auditoria \gset
select ok(:n_ventas >= 1 and :n_items >= 2 and :n_turnos >= 2 and :n_movs >= 2 and :n_inv >= 3 and :n_promo >= 1 and :n_notif >= 1, 'hay datos de operación antes del reinicio');

-- ---------- Nadie de la API lo ejecuta (NFR-13.12) ----------
select pruebas.como(:'adm');
select throws_ok($$ select interno.reiniciar_datos('x', 'y') $$, '42501', null, 'un admin autenticado no puede reiniciar');
select pruebas.reiniciar_rol();
select pruebas.como_servicio();
select throws_ok($$ select interno.reiniciar_datos('x', 'y') $$, '42501', null, 'service_role tampoco');
select pruebas.reiniciar_rol();

-- ---------- Argumentos vacíos: no borra nada ----------
select throws_ok($$ select interno.reiniciar_datos('  ', 'https://x') $$, 'P0001', 'DATOS_INVALIDOS', 'sin quien lo ejecuta, no reinicia');
select throws_ok($$ select interno.reiniciar_datos('dueno', null) $$, 'P0001', 'DATOS_INVALIDOS', 'sin enlace a la corrida, no reinicia');
select is((select count(*) from public.ventas), :n_ventas::bigint, 'un intento fallido no borra nada');

-- ---------- Reinicio (NFR-13.6, NFR-13.7, NFR-13.10) ----------
select interno.reiniciar_datos('dueno-github', 'https://github.com/x/y/actions/runs/1') as r \gset
select is((:'r'::jsonb) -> 'borrados',
  jsonb_build_object('ventas', :n_ventas, 'venta_items', :n_items, 'pagos', :n_pagos, 'turnos', :n_turnos,
                     'movimientos', :n_movs, 'productos', :n_prod, 'inventario_movimientos', :n_inv,
                     'promociones', :n_promo, 'notificaciones', :n_notif),
  'devuelve cuántas filas borró de cada tabla');

select is(
  (select count(*)::int from public.ventas) + (select count(*)::int from public.venta_items) + (select count(*)::int from public.pagos)
  + (select count(*)::int from public.turnos) + (select count(*)::int from public.movimientos)
  + (select count(*)::int from public.productos) + (select count(*)::int from public.inventario_movimientos)
  + (select count(*)::int from public.promociones) + (select count(*)::int from public.notificaciones),
  0, 'las 9 tablas de operación quedan vacías (con promociones y notificaciones, §18.3, §19.2)');
select is((select count(*)::int from public.suscripciones_push where endpoint = 'https://push.test/reinicio'), 1,
  'las suscripciones push se conservan (NFR-13.6)');
select is((select count(*)::int from public.notificaciones), 0, 'no quedan notificaciones que apunten a ventas borradas');
select is((select count(*) from public.perfiles), :n_perfiles::bigint, 'los perfiles se conservan');
select is((select count(*) from auth.users), :n_usuarios::bigint, 'los usuarios de Auth se conservan');
select is((select rol::text from public.perfiles where id = :'adm'), 'admin', 'con su rol intacto');
select is((select count(*) from public.auditoria), :n_auditoria::bigint + 1, 'la auditoría conserva todo y suma un registro');

select results_eq(
  $$ select usuario_id, entidad, entidad_id, detalle - 'borrados' from public.auditoria where accion = 'datos_reiniciados' $$,
  $$ values (null::uuid, 'sistema'::text, null::uuid,
             '{"ejecutado_por":"dueno-github","corrida":"https://github.com/x/y/actions/runs/1"}'::jsonb) $$,
  'la constancia dice quién y en qué corrida');
select is((select detalle -> 'borrados' from public.auditoria where accion = 'datos_reiniciados'), (:'r'::jsonb) -> 'borrados',
  'y guarda los conteos');
select ok(exists(select 1 from public.auditoria where accion = 'venta_con_rebaja' and entidad_id = :'v1'::uuid),
  'los registros anteriores de auditoría siguen ahí');

-- ---------- Después: numeración desde 1 y protección activa ----------
select pruebas.crear_producto('Nuevo catálogo', 3000) as p3 \gset
select pruebas.como(:'caj');
select public.abrir_turno(0);
select (public.registrar_venta(gen_random_uuid(),
  jsonb_build_array(jsonb_build_object('producto_id', :'p3', 'cantidad', 1, 'precio', 3000)),
  '[{"metodo":"efectivo","monto":3000}]') ->> 'numero')::int as numero \gset
select pruebas.reiniciar_rol();
select is(:numero, 1, 'la siguiente venta es la #1');
select throws_ok($$ truncate public.inventario_movimientos $$, 'P0001', 'INVENTARIO_INMUTABLE', 'vaciar movimientos vuelve a estar prohibido');
select throws_ok($$ delete from public.inventario_movimientos $$, 'P0001', 'INVENTARIO_INMUTABLE', 'y borrarlos también');
select is((select tgenabled::text from pg_trigger where tgname = 'inventario_mov_sin_truncate'), 'O', 'el trigger quedó activo');

select * from finish();
rollback;
