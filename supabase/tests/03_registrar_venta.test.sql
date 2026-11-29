begin;
create extension if not exists pgtap with schema extensions;
\ir _ayudas.psql

select plan(24);

select pruebas.crear_usuario('caj_ven') as caj \gset
select pruebas.crear_usuario('caj_ven2') as otro \gset
select pruebas.crear_producto('Empanada venta', 3500) as p1 \gset
select pruebas.crear_producto('Tinto venta', 1500) as p2 \gset
select pruebas.crear_producto('Inactivo venta', 2000, false) as p3 \gset

-- Atajos para armar el JSON de la venta
create function pruebas.items(variadic v text[]) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('producto_id', x[1], 'cantidad', x[2]::int, 'precio', x[3]::bigint)), '[]'::jsonb)
  from (select string_to_array(e, ':') as x from unnest(v) e) s
$$;
grant execute on function pruebas.items(text[]) to authenticated;

select pruebas.como(:'caj');

-- SIN_TURNO antes de abrir
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.items('%s:1:3500'), '[{"metodo":"efectivo","monto":3500}]') $$, :'p1'),
  'P0001', 'SIN_TURNO', 'sin turno abierto no se vende (TURNO-01.1)');

select public.abrir_turno(0);
select (public.turno_actual()).id as t \gset

-- Venta válida: 2 empanadas + 1 tinto = 8.500, pago mixto
select public.registrar_venta('11111111-1111-4111-8111-111111111111',
  pruebas.items(:'p1' || ':2:3500', :'p2' || ':1:1500'),
  '[{"metodo":"efectivo","monto":3500},{"metodo":"transferencia","subtipo":"nequi","monto":5000,"referencia":"M123"}]') as r \gset
select is(((:'r'::jsonb) ->> 'total')::bigint, 8500::bigint, 'total calculado en el servidor');
select is((:'r'::jsonb) ->> 'repetida', 'false', 'venta nueva');
select ok(((:'r'::jsonb) ->> 'numero')::bigint > 0, 'recibe número consecutivo');
select pruebas.reiniciar_rol();

select results_eq(
  format($$ select nombre_producto, cantidad, precio_unitario, subtotal from public.venta_items where venta_id = %L order by nombre_producto $$, (:'r'::jsonb) ->> 'venta_id'),
  $$ values ('Empanada venta'::text, 2, 3500::bigint, 7000::bigint), ('Tinto venta'::text, 1, 1500::bigint, 1500::bigint) $$,
  'copia nombre y precio del producto al momento de la venta (VENTA-04.2)');
select is((select count(*)::int from public.pagos where venta_id = ((:'r'::jsonb) ->> 'venta_id')::uuid), 2, 'guarda los dos pagos');

-- Cambiar el nombre y el precio después no altera la venta
update public.productos set nombre = 'Empanada renombrada', precio = 4000 where id = :'p1';
select is((select nombre_producto from public.venta_items where producto_id = :'p1'), 'Empanada venta', 'la venta conserva el nombre original');

select pruebas.como(:'caj');
-- Idempotencia (VENTA-06)
select is((public.registrar_venta('11111111-1111-4111-8111-111111111111', pruebas.items(:'p2' || ':1:1500'), '[{"metodo":"efectivo","monto":1500}]')) ->> 'repetida',
  'true', 'la misma clave devuelve la venta ya creada');
select is((select count(*)::int from public.ventas where turno_id = :'t'), 1, 'sin duplicar la venta');

-- PAGOS_NO_CUADRAN sin datos a medias (VENTA-03.2, VENTA-04.4)
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.items('%s:1:1500'), '[{"metodo":"efectivo","monto":1000}]') $$, :'p2'),
  'P0001', 'PAGOS_NO_CUADRAN', 'la suma de pagos debe ser igual al total');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.items('%s:1:1500'), '[{"metodo":"efectivo","monto":2000}]') $$, :'p2'),
  'P0001', 'PAGOS_NO_CUADRAN', 'tampoco se acepta que sobre');
select pruebas.reiniciar_rol();
select results_eq(
  format($$ select (select count(*)::int from public.ventas where turno_id = %1$L),
                   (select count(*)::int from public.venta_items vi join public.ventas v on v.id = vi.venta_id where v.turno_id = %1$L),
                   (select count(*)::int from public.pagos pa join public.ventas v on v.id = pa.venta_id where v.turno_id = %1$L) $$, :'t'),
  $$ values (1, 2, 2) $$,
  'los intentos fallidos no dejan ventas, ítems ni pagos a medias');

select pruebas.como(:'caj');
-- PRECIO_CAMBIO (el precio de p1 ahora es 4.000)
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.items('%s:1:3500'), '[{"metodo":"efectivo","monto":3500}]') $$, :'p1'),
  'P0001', 'PRECIO_CAMBIO', 'si el precio cambió desde que se cargó, se rechaza (VENTA-04.5)');
-- PRODUCTO_INACTIVO
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.items('%s:1:2000'), '[{"metodo":"efectivo","monto":2000}]') $$, :'p3'),
  'P0001', 'PRODUCTO_INACTIVO', 'no se venden productos inactivos (PROD-02.3)');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.items('%s:1:2000'), '[{"metodo":"efectivo","monto":2000}]') $$, gen_random_uuid()),
  'P0001', 'PRODUCTO_INACTIVO', 'tampoco productos inexistentes');

-- ITEMS_INVALIDOS
select throws_ok($$ select public.registrar_venta(gen_random_uuid(), '[]', '[{"metodo":"efectivo","monto":1}]') $$, 'P0001', 'ITEMS_INVALIDOS', 'carrito vacío');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.items('%s:0:1500'), '[{"metodo":"efectivo","monto":0}]') $$, :'p2'),
  'P0001', 'ITEMS_INVALIDOS', 'cantidad 0');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.items('%s:1000:1500'), '[{"metodo":"efectivo","monto":1500000}]') $$, :'p2'),
  'P0001', 'ITEMS_INVALIDOS', 'cantidad mayor a 999');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.items('%1$s:1:1500', '%1$s:1:1500'), '[{"metodo":"efectivo","monto":3000}]') $$, :'p2'),
  'P0001', 'ITEMS_INVALIDOS', 'producto repetido');
select throws_ok($$ select public.registrar_venta(gen_random_uuid(), '[{"producto_id":"no-uuid","cantidad":1,"precio":1}]', '[{"metodo":"efectivo","monto":1}]') $$,
  'P0001', 'ITEMS_INVALIDOS', 'datos mal formados');

-- Pagos inválidos
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.items('%s:2:1500'), '[{"metodo":"efectivo","monto":1500},{"metodo":"efectivo","monto":1500}]') $$, :'p2'),
  'P0001', 'PAGO_DUPLICADO', 'método repetido');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.items('%s:1:1500'), '[{"metodo":"transferencia","monto":1500}]') $$, :'p2'),
  'P0001', 'PAGO_INVALIDO', 'transferencia sin subtipo');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.items('%s:1:1500'), '[{"metodo":"cheque","monto":1500}]') $$, :'p2'),
  'P0001', 'PAGO_INVALIDO', 'método desconocido');
select pruebas.reiniciar_rol();

-- Clave de otro usuario
select pruebas.como(:'otro');
select public.abrir_turno(0);
select throws_ok(format($$ select public.registrar_venta('11111111-1111-4111-8111-111111111111', pruebas.items('%s:1:1500'), '[{"metodo":"efectivo","monto":1500}]') $$, :'p2'),
  'P0001', 'CLAVE_INVALIDA', 'no se puede reutilizar la clave de la venta de otro usuario');
select pruebas.reiniciar_rol();

select * from finish();
rollback;
