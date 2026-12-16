-- Precio de rebaja (VENTA-08, design.md §14).
begin;
create extension if not exists pgtap with schema extensions;
\ir _ayudas.psql

select plan(23);

-- ---------- Regla del límite: misma tabla que shared/src/rebajas.ts (CASOS_MINIMO_REBAJA) ----------
select results_eq(
  $$ select p, interno.precio_minimo_rebaja(p) from (values (5000::bigint), (3500), (1500), (4000), (2999), (10), (1)) v(p) $$,
  $$ values (5000::bigint, 3000::bigint), (3500, 2100), (1500, 900), (4000, 2400), (2999, 1800), (10, 6), (1, 1) $$,
  'interno.precio_minimo_rebaja coincide con la tabla compartida (VENTA-08.5)');

select pruebas.crear_usuario('caj_reb') as caj \gset
select pruebas.crear_usuario('adm_reb', 'admin') as adm \gset
select pruebas.crear_producto('Arepa rebaja', 5000) as p1 \gset
select pruebas.crear_producto('Empanada rebaja', 3500) as p2 \gset
select pruebas.crear_producto('Dulce rebaja', 1) as p3 \gset

-- 'producto:cantidad:precio[:rebaja]'
create function pruebas.lineas(variadic v text[]) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'producto_id', x[1], 'cantidad', x[2]::int, 'precio', x[3]::bigint, 'rebaja', nullif(x[4], '')::bigint))), '[]'::jsonb)
  from (select string_to_array(e, ':') as x from unnest(v) e) s
$$;
grant execute on function pruebas.lineas(text[]) to authenticated;

select pruebas.como(:'caj');
select public.abrir_turno(0);
select (public.turno_actual()).id as t \gset

-- Arepa: 2 a precio establecido, 3 a $4.000 y 1 a $3.000 (borde exacto del 40 %); Empanada: 1 a precio establecido.
select public.registrar_venta('22222222-2222-4222-8222-222222222222',
  pruebas.lineas(:'p1' || ':2:5000', :'p1' || ':3:5000:4000', :'p1' || ':1:5000:3000', :'p2' || ':1:3500'),
  '[{"metodo":"efectivo","monto":28500}]') as r \gset
select is(((:'r'::jsonb) ->> 'total')::bigint, 28500::bigint, 'total con rebajas: 10.000 + 12.000 + 3.000 + 3.500 (VENTA-04.3)');
select pruebas.reiniciar_rol();

select results_eq(
  format($$ select nombre_producto, cantidad, precio_lista, precio_unitario, subtotal from public.venta_items
             where venta_id = %L order by nombre_producto, precio_unitario desc $$, (:'r'::jsonb) ->> 'venta_id'),
  $$ values ('Arepa rebaja'::text, 2, 5000::bigint, 5000::bigint, 10000::bigint),
            ('Arepa rebaja', 3, 5000, 4000, 12000),
            ('Arepa rebaja', 1, 5000, 3000, 3000),
            ('Empanada rebaja', 1, 3500, 3500, 3500) $$,
  'una línea por producto y precio cobrado, con precio establecido y cobrado (VENTA-08.4, VENTA-08.9)');

-- ---------- Auditoría (VENTA-08.11) ----------
select is((select count(*)::int from public.auditoria where accion = 'venta_con_rebaja' and entidad_id = ((:'r'::jsonb) ->> 'venta_id')::uuid),
  1, 'una fila venta_con_rebaja por venta');
select is((select usuario_id from public.auditoria where accion = 'venta_con_rebaja' and entidad_id = ((:'r'::jsonb) ->> 'venta_id')::uuid),
  :'caj'::uuid, 'a nombre de quien vendió');
select is((select entidad from public.auditoria where accion = 'venta_con_rebaja' and entidad_id = ((:'r'::jsonb) ->> 'venta_id')::uuid),
  'venta', 'la entidad es la venta');
select is(
  (select detalle from public.auditoria where accion = 'venta_con_rebaja' and entidad_id = ((:'r'::jsonb) ->> 'venta_id')::uuid),
  jsonb_build_object(
    'numero', ((:'r'::jsonb) ->> 'numero')::bigint,
    'turno_id', :'t',
    'lineas', jsonb_build_array(
      jsonb_build_object('producto_id', :'p1', 'nombre', 'Arepa rebaja', 'cantidad', 3, 'precio_lista', 5000, 'precio_unitario', 4000, 'porcentaje', 20),
      jsonb_build_object('producto_id', :'p1', 'nombre', 'Arepa rebaja', 'cantidad', 1, 'precio_lista', 5000, 'precio_unitario', 3000, 'porcentaje', 40))),
  'el detalle trae número, turno y solo las líneas rebajadas con su porcentaje');

select pruebas.como(:'caj');
select is((public.registrar_venta('22222222-2222-4222-8222-222222222222', pruebas.lineas(:'p2' || ':1:3500'), '[{"metodo":"efectivo","monto":3500}]')) ->> 'repetida',
  'true', 'reintento con la misma clave');
select public.registrar_venta(gen_random_uuid(), pruebas.lineas(:'p2' || ':2:3500'), '[{"metodo":"efectivo","monto":7000}]');
select pruebas.reiniciar_rol();
select is((select count(*)::int from public.auditoria where accion = 'venta_con_rebaja' and usuario_id = :'caj'),
  1, 'ni el reintento ni una venta sin rebaja escriben auditoría');

-- ---------- Validaciones (VENTA-08.5) ----------
select pruebas.como(:'caj');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.lineas('%s:1:5000:2999'), '[{"metodo":"efectivo","monto":2999}]') $$, :'p1'),
  'P0001', 'REBAJA_INVALIDA', 'un peso por debajo del 40 % se rechaza');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.lineas('%s:1:5000:5000'), '[{"metodo":"efectivo","monto":5000}]') $$, :'p1'),
  'P0001', 'REBAJA_INVALIDA', 'una rebaja igual al precio se rechaza');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.lineas('%s:1:5000:6000'), '[{"metodo":"efectivo","monto":6000}]') $$, :'p1'),
  'P0001', 'REBAJA_INVALIDA', 'una rebaja mayor que el precio se rechaza');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.lineas('%s:1:5000:0'), '[{"metodo":"efectivo","monto":1}]') $$, :'p1'),
  'P0001', 'REBAJA_INVALIDA', 'una rebaja de $0 se rechaza');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.lineas('%s:1:1:1'), '[{"metodo":"efectivo","monto":1}]') $$, :'p3'),
  'P0001', 'REBAJA_INVALIDA', 'un producto de $1 no admite rebaja');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.lineas('%1$s:1:5000:4000', '%1$s:1:5000:4000'), '[{"metodo":"efectivo","monto":8000}]') $$, :'p1'),
  'P0001', 'ITEMS_INVALIDOS', 'dos líneas con el mismo producto y la misma rebaja se rechazan');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.lineas('%s:1:4500:100'), '[{"metodo":"efectivo","monto":100}]') $$, :'p1'),
  'P0001', 'PRECIO_CAMBIO', 'si el precio establecido cambió, responde PRECIO_CAMBIO antes de validar la rebaja (VENTA-08.10)');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), '[{"producto_id":"%s","cantidad":1,"precio":5000,"rebaja":"x"}]', '[{"metodo":"efectivo","monto":1}]') $$, :'p1'),
  'P0001', 'ITEMS_INVALIDOS', 'una rebaja que no es número se rechaza');
select pruebas.reiniciar_rol();

-- El check de la tabla es la última defensa
select throws_ok(format($$ insert into public.venta_items (venta_id, producto_id, nombre_producto, cantidad, precio_lista, precio_unitario, subtotal)
  values (%L, %L, 'X', 1, 5000, 2999, 2999) $$, (:'r'::jsonb) ->> 'venta_id', :'p2'), '23514', null, 'el check rechaza una rebaja de más del 40 %');
select throws_ok(format($$ insert into public.venta_items (venta_id, producto_id, nombre_producto, cantidad, precio_lista, precio_unitario, subtotal)
  values (%L, %L, 'X', 1, 5000, 10001, 10001) $$, (:'r'::jsonb) ->> 'venta_id', :'p2'), '23514', null, 'el check rechaza un precio cobrado de más del doble (VENTA-09.5)');

-- ---------- Tablero (REP-02.5) ----------
select pruebas.como(:'caj');
select public.registrar_venta(gen_random_uuid(), pruebas.lineas(:'p1' || ':1:5000:3500'), '[{"metodo":"efectivo","monto":3500}]') as r2 \gset
select pruebas.reiniciar_rol();
-- Fechas fijas en 2030 para no mezclarse con otros datos; la segunda venta con rebaja queda anulada.
update public.ventas set creada_en = '2030-03-10 10:00-05' where turno_id = :'t';
update public.ventas set estado = 'anulada', motivo_solicitud = 'Prueba', solicitada_por = :'caj', solicitada_en = now(),
       anulada_por = :'adm', anulada_en = now()
 where id = ((:'r2'::jsonb) ->> 'venta_id')::uuid;

select pruebas.como(:'adm');
select public.reporte_tablero('2030-03-10', '2030-03-10') as tab \gset
select pruebas.reiniciar_rol();
select is((:'tab'::jsonb) -> 'rebajas', '{"unidades":4,"valor":5000}'::jsonb,
  'el tablero suma unidades y valor rebajado sin contar anuladas: 3 × 1.000 + 1 × 2.000');
select is((:'tab'::jsonb) -> 'por_producto' -> 0 ->> 'cantidad', '6',
  'por producto suma las líneas a precio establecido y las rebajadas');
select is(((:'tab'::jsonb) -> 'por_producto' -> 0 ->> 'total')::bigint, 25000::bigint, 'con el total cobrado');
select pruebas.como(:'adm');
select is((public.reporte_tablero('2030-02-01', '2030-02-01')) -> 'rebajas', '{"unidades":0,"valor":0}'::jsonb, 'sin datos, rebajas en cero');
select pruebas.reiniciar_rol();

select * from finish();
rollback;
