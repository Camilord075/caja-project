-- Ajustes globales y cobro por encima del precio establecido (VENTA-09, design.md §20).
begin;
create extension if not exists pgtap with schema extensions;
\ir _ayudas.psql

select plan(37);

-- ---------- Regla: misma tabla que shared/src/rebajas.ts (CASOS_MAXIMO_AUMENTO) ----------
select results_eq(
  $$ select p, interno.precio_maximo_aumento(p) from (values (18000::bigint), (5000), (2999), (1)) v(p) $$,
  $$ values (18000::bigint, 36000::bigint), (5000, 10000), (2999, 5998), (1, 2) $$,
  'interno.precio_maximo_aumento coincide con la tabla compartida (VENTA-09.5)');

-- ---------- Tabla ----------
select is((select count(*)::int from public.ajustes), 1, 'ajustes tiene una sola fila');
select is((select permitir_aumento from public.ajustes), false, 'el aumento está apagado por defecto (VENTA-09.1)');
select throws_ok($$ insert into public.ajustes (id) values (false) $$, '23514', null, 'no se puede agregar otra fila');
select ok((select relrowsecurity from pg_class where oid = 'public.ajustes'::regclass), 'ajustes tiene RLS');

select pruebas.crear_usuario('caj_aum') as caj \gset
select pruebas.crear_usuario('adm_aum', 'admin') as adm \gset
select pruebas.crear_usuario('sup_aum', 'superadmin') as sup \gset
select pruebas.crear_producto('Pulsera aumento', 18000) as p1 \gset
select pruebas.crear_producto('Arepa aumento', 5000) as p2 \gset

-- 'producto:cantidad:precio[:rebaja]'
create function pruebas.lineas_aum(variadic v text[]) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'producto_id', x[1], 'cantidad', x[2]::int, 'precio', x[3]::bigint, 'rebaja', nullif(x[4], '')::bigint))), '[]'::jsonb)
  from (select string_to_array(e, ':') as x from unnest(v) e) s
$$;
grant execute on function pruebas.lineas_aum(text[]) to authenticated;

select pruebas.como(:'caj');
select throws_ok($$ select * from public.ajustes $$, '42501', null, 'un usuario no lee la tabla directamente');
select throws_ok($$ update public.ajustes set permitir_aumento = true $$, '42501', null, 'ni la modifica directamente');
select is(public.ajustes_vigentes(), '{"permitir_aumento":false}'::jsonb, 'un cajero lee el ajuste vigente');

-- ---------- cambiar_ajustes: solo superadmin (VENTA-09.2) ----------
select throws_ok($$ select public.cambiar_ajustes(true) $$, 'P0001', 'SIN_PERMISO', 'un cajero no cambia los ajustes');
select pruebas.como(:'adm');
select throws_ok($$ select public.cambiar_ajustes(true) $$, 'P0001', 'SIN_PERMISO', 'un admin no cambia los ajustes');
select pruebas.reiniciar_rol();
select is((select permitir_aumento from public.ajustes), false, 'sigue apagado tras los intentos rechazados');

-- ---------- Con el ajuste apagado, un precio mayor se rechaza (VENTA-09.5) ----------
select pruebas.como(:'caj');
select public.abrir_turno(0);
select (public.turno_actual()).id as t \gset
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.lineas_aum('%s:1:18000:20000'), '[{"metodo":"efectivo","monto":20000}]') $$, :'p1'),
  'P0001', 'REBAJA_INVALIDA', 'con el ajuste apagado, un precio mayor se rechaza');
select pruebas.reiniciar_rol();

-- ---------- El superadmin lo prende, con auditoría (VENTA-09.3) ----------
select pruebas.como(:'sup');
select is(public.cambiar_ajustes(true), '{"permitir_aumento":true}'::jsonb, 'el superadmin lo prende y recibe el ajuste vigente');
select is(public.cambiar_ajustes(true), '{"permitir_aumento":true}'::jsonb, 'prenderlo otra vez no falla');
select pruebas.reiniciar_rol();
select is((select actualizado_por from public.ajustes), :'sup'::uuid, 'guarda quién lo cambió');
select is((select count(*)::int from public.auditoria where accion = 'ajuste_cambiado' and usuario_id = :'sup'), 1, 'una sola fila de auditoría: repetir el mismo valor no audita');
select is((select detalle from public.auditoria where accion = 'ajuste_cambiado' and usuario_id = :'sup'),
  '{"antes":{"permitir_aumento":false},"despues":{"permitir_aumento":true}}'::jsonb, 'con el valor anterior y el nuevo');
select is((select usuario_id from public.auditoria where accion = 'ajuste_cambiado' and usuario_id = :'sup'), :'sup'::uuid, 'a nombre del superadmin');
select is((select entidad from public.auditoria where accion = 'ajuste_cambiado' and usuario_id = :'sup'), 'ajustes', 'la entidad es ajustes');

-- ---------- Con el ajuste prendido (VENTA-09.4..6, VENTA-09.9) ----------
select pruebas.como(:'caj');
select is(public.ajustes_vigentes(), '{"permitir_aumento":true}'::jsonb, 'el cajero ve el ajuste prendido');
-- Pulsera: 1 a $20.000 y 1 al doble exacto; Arepa: 1 rebajada a $4.000 y 2 a precio establecido.
select public.registrar_venta('33333333-3333-4333-8333-333333333333',
  pruebas.lineas_aum(:'p1' || ':1:18000:20000', :'p1' || ':1:18000:36000', :'p2' || ':1:5000:4000', :'p2' || ':2:5000'),
  '[{"metodo":"efectivo","monto":70000}]') as r \gset
select is(((:'r'::jsonb) ->> 'total')::bigint, 70000::bigint, 'total con aumentos y rebaja: 20.000 + 36.000 + 4.000 + 10.000');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.lineas_aum('%s:1:18000:36001'), '[{"metodo":"efectivo","monto":36001}]') $$, :'p1'),
  'P0001', 'REBAJA_INVALIDA', 'un peso por encima del doble se rechaza');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.lineas_aum('%s:1:18000:18000'), '[{"metodo":"efectivo","monto":18000}]') $$, :'p1'),
  'P0001', 'REBAJA_INVALIDA', 'un precio especial igual al establecido se rechaza');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.lineas_aum('%s:1:5000:2999'), '[{"metodo":"efectivo","monto":2999}]') $$, :'p2'),
  'P0001', 'REBAJA_INVALIDA', 'las rebajas siguen con el límite del 40 %');
select pruebas.reiniciar_rol();

select results_eq(
  format($$ select nombre_producto, cantidad, precio_lista, precio_unitario, subtotal from public.venta_items
             where venta_id = %L order by nombre_producto, precio_unitario desc $$, (:'r'::jsonb) ->> 'venta_id'),
  $$ values ('Arepa aumento'::text, 2, 5000::bigint, 5000::bigint, 10000::bigint),
            ('Arepa aumento', 1, 5000, 4000, 4000),
            ('Pulsera aumento', 1, 18000, 36000, 36000),
            ('Pulsera aumento', 1, 18000, 20000, 20000) $$,
  'una línea por producto y precio cobrado, también para los aumentos (VENTA-09.6)');

select is(
  (select detalle from public.auditoria where accion = 'venta_con_aumento' and entidad_id = ((:'r'::jsonb) ->> 'venta_id')::uuid),
  jsonb_build_object(
    'numero', ((:'r'::jsonb) ->> 'numero')::bigint,
    'turno_id', :'t',
    'lineas', jsonb_build_array(
      jsonb_build_object('producto_id', :'p1', 'nombre', 'Pulsera aumento', 'cantidad', 1, 'precio_lista', 18000, 'precio_unitario', 36000, 'porcentaje', 100),
      jsonb_build_object('producto_id', :'p1', 'nombre', 'Pulsera aumento', 'cantidad', 1, 'precio_lista', 18000, 'precio_unitario', 20000, 'porcentaje', 11.1))),
  'venta_con_aumento trae número, turno y solo las líneas aumentadas con su porcentaje (VENTA-09.9)');
select is((select usuario_id from public.auditoria where accion = 'venta_con_aumento' and entidad_id = ((:'r'::jsonb) ->> 'venta_id')::uuid),
  :'caj'::uuid, 'a nombre de quien vendió');
select is(
  (select detalle -> 'lineas' from public.auditoria where accion = 'venta_con_rebaja' and entidad_id = ((:'r'::jsonb) ->> 'venta_id')::uuid),
  jsonb_build_array(jsonb_build_object('producto_id', :'p2', 'nombre', 'Arepa aumento', 'cantidad', 1, 'precio_lista', 5000, 'precio_unitario', 4000, 'porcentaje', 20)),
  'la misma venta deja también su fila venta_con_rebaja, solo con la línea rebajada');

select pruebas.como(:'caj');
select public.registrar_venta('33333333-3333-4333-8333-333333333333', pruebas.lineas_aum(:'p2' || ':1:5000'), '[{"metodo":"efectivo","monto":5000}]');
select pruebas.reiniciar_rol();
select is((select count(*)::int from public.auditoria where accion = 'venta_con_aumento' and usuario_id = :'caj'), 1, 'un reintento idempotente no vuelve a auditar');

-- ---------- Check de la tabla (última defensa) ----------
select lives_ok(format($$ insert into public.venta_items (venta_id, producto_id, nombre_producto, cantidad, precio_lista, precio_unitario, subtotal)
  values (%L, %L, 'X', 1, 1000, 2000, 2000) $$, (:'r'::jsonb) ->> 'venta_id', :'p2'), 'el check acepta el doble exacto');
select throws_ok(format($$ insert into public.venta_items (venta_id, producto_id, nombre_producto, cantidad, precio_lista, precio_unitario, subtotal)
  values (%L, %L, 'X', 1, 1000, 2001, 2001) $$, (:'r'::jsonb) ->> 'venta_id', :'p2'), '23514', null, 'el check rechaza más del doble');
delete from public.venta_items where nombre_producto = 'X';

-- ---------- Apagarlo con un carrito abierto (VENTA-09.8) ----------
select pruebas.como(:'sup');
select is(public.cambiar_ajustes(false), '{"permitir_aumento":false}'::jsonb, 'el superadmin lo apaga');
select pruebas.como(:'caj');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.lineas_aum('%s:1:18000:20000'), '[{"metodo":"efectivo","monto":20000}]') $$, :'p1'),
  'P0001', 'REBAJA_INVALIDA', 'apagado, el cobro con aumento se rechaza');
select pruebas.reiniciar_rol();
select is((select count(*)::int from public.venta_items where venta_id = ((:'r'::jsonb) ->> 'venta_id')::uuid and precio_unitario > precio_lista),
  2, 'las ventas ya registradas no cambian');

-- ---------- Tablero (REP-02.7) ----------
update public.ventas set creada_en = '2030-04-10 10:00-05' where turno_id = :'t';
select pruebas.como(:'adm');
select public.reporte_tablero('2030-04-10', '2030-04-10') as tab \gset
select pruebas.reiniciar_rol();
select is((:'tab'::jsonb) -> 'aumentos', '{"unidades":2,"valor":20000}'::jsonb, 'el tablero suma los aumentos: 2.000 + 18.000');
select is((:'tab'::jsonb) -> 'rebajas', '{"unidades":1,"valor":1000}'::jsonb, 'y las rebajas sin mezclarlas con los aumentos');

-- ---------- Reinicio de datos (NFR-13.6) ----------
update public.ajustes set permitir_aumento = true;
select interno.reiniciar_datos('prueba', 'https://example.test/corrida');
select is((select permitir_aumento from public.ajustes), true, 'el reinicio de datos conserva los ajustes');

select * from finish();
rollback;
