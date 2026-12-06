-- Promociones por producto (PROMO-01..05, design.md §18).
begin;
create extension if not exists pgtap with schema extensions;
\ir _ayudas.psql

select plan(56);

select pruebas.crear_usuario('caj_pro') as caj \gset
select pruebas.crear_usuario('adm_pro', 'admin') as adm \gset
select pruebas.crear_producto('Pulsera pro', 15000) as p1 \gset
select pruebas.crear_producto('Gorra pro', 20000) as p2 \gset

-- ---------- Cálculo (§18.2): la misma tabla que CASOS_PROMOCION en shared/src/promociones.ts ----------
create temp table casos (promo text, precio bigint, cantidad integer, total bigint, armado text) on commit drop;
insert into casos values
  ('pulseras', 15000, 1, 15000, '[[1,1]]'),
  ('pulseras', 15000, 2, 28000, '[[2,1]]'),
  ('pulseras', 15000, 3, 38000, '[[3,1]]'),
  ('pulseras', 15000, 4, 53000, '[[3,1],[1,1]]'),
  ('pulseras', 15000, 5, 66000, '[[3,1],[2,1]]'),
  ('pulseras', 15000, 6, 76000, '[[3,2]]'),
  ('pulseras', 15000, 7, 91000, '[[3,2],[1,1]]'),
  ('dosPorUno', 15000, 1, 15000, '[[1,1]]'),
  ('dosPorUno', 15000, 2, 15000, '[[2,1]]'),
  ('dosPorUno', 15000, 3, 30000, '[[2,1],[1,1]]'),
  ('dosPorUno', 15000, 4, 30000, '[[2,2]]'),
  ('dosPorUno', 15000, 5, 45000, '[[2,2],[1,1]]'),
  ('tresPorDos', 1000, 2, 2000, '[[1,2]]'),
  ('tresPorDos', 1000, 3, 2000, '[[3,1]]'),
  ('tresPorDos', 1000, 7, 5000, '[[3,2],[1,1]]'),
  ('inactiva', 15000, 3, 45000, '[[1,3]]');

select is(
  (select count(*)::int from casos c,
          lateral (select interno.precio_con_promocion(c.precio, pruebas.promo(c.promo), c.cantidad) as r) x
    where (x.r ->> 'total')::bigint <> c.total
       or (select jsonb_agg(jsonb_build_array((a ->> 'cantidad')::int, (a ->> 'veces')::int)) from jsonb_array_elements(x.r -> 'armado') a)
          <> c.armado::jsonb),
  0, 'la tabla de casos compartida da lo mismo que en TypeScript');
select is((select count(*)::int from casos), 16, 'con sus 16 casos');
select is(interno.precio_con_promocion(15000, pruebas.promo('pulseras'), 4) -> 'armado',
  '[{"cantidad":3,"precio":38000,"veces":1},{"cantidad":1,"precio":15000,"veces":1}]'::jsonb, 'el armado trae cantidad, precio y veces');
select is((interno.precio_con_promocion(15000, pruebas.promo('pulseras'), 1) ->> 'aplicada')::boolean, false, 'una unidad no aplica paquete');
select is((interno.precio_con_promocion(15000, pruebas.promo('pulseras'), 2) ->> 'aplicada')::boolean, true, 'dos sí');
select is(interno.precio_con_promocion(15000, null, 3) ->> 'total', '45000', 'sin promoción: precio establecido');
select is(interno.precio_con_promocion(15000, pruebas.promo('pulseras'), 0) ->> 'total', '0', '0 unidades → 0');
select is((interno.precio_con_promocion(15000, pruebas.promo('pulseras'), 999) ->> 'total')::bigint, 333 * 38000::bigint, 'resuelve 999 unidades');
select is(
  interno.precio_con_promocion(15000,
    row(null, 'escala', null, null, '[{"cantidad":2,"precio":20000},{"cantidad":4,"precio":40000}]', true, now(), null)::public.promociones, 4) -> 'armado',
  '[{"cantidad":4,"precio":40000,"veces":1}]'::jsonb, 'con el mismo total gana el paquete más grande');

-- ---------- Tabla y permisos (§18.3) ----------
select throws_ok($$ insert into public.promociones (producto_id, tipo, lleva, paga) values (gen_random_uuid(), 'lleva_paga', 2, 2) $$,
  '23514', null, 'el check de forma rechaza paga = lleva');
select pruebas.como(:'adm');
select throws_ok(format($$ insert into public.promociones (producto_id, tipo, lleva, paga) values (%L, 'lleva_paga', 2, 1) $$, :'p1'),
  '42501', null, 'ni el admin escribe la tabla directamente');
select pruebas.reiniciar_rol();

-- ---------- guardar_promocion (PROMO-01, PROMO-02) ----------
select pruebas.como(:'caj');
select throws_ok(format($$ select public.guardar_promocion(%L, 'lleva_paga', 2, 1, null, true) $$, :'p1'),
  'P0001', 'SIN_PERMISO', 'el cajero no guarda promociones (PROMO-02.4)');
select throws_ok(format($$ select public.quitar_promocion(%L) $$, :'p1'), 'P0001', 'SIN_PERMISO', 'ni las quita');
select pruebas.reiniciar_rol();

select pruebas.como(:'adm');
select throws_ok(format($$ select public.guardar_promocion(%L, 'escala', null, null, '[{"cantidad":2,"precio":30000}]', true) $$, :'p1'),
  'P0001', 'PROMOCION_INVALIDA', 'una fila igual al precio de sus unidades se rechaza (PROMO-01.2)');
select lives_ok(format($$ select public.guardar_promocion(%L, 'escala', null, null, '[{"cantidad":2,"precio":29999}]', true) $$, :'p1'),
  'un peso menos se acepta');
select throws_ok(format($$ select public.guardar_promocion(%L, 'escala', null, null, '[{"cantidad":2,"precio":20000},{"cantidad":2,"precio":19000}]', true) $$, :'p1'),
  'P0001', 'PROMOCION_INVALIDA', 'cantidades repetidas');
select throws_ok(format($$ select public.guardar_promocion(%L, 'escala', null, null, '[{"cantidad":1,"precio":10000}]', true) $$, :'p1'),
  'P0001', 'PROMOCION_INVALIDA', 'la fila de 1 no se configura');
select throws_ok(format($$ select public.guardar_promocion(%L, 'escala', null, null, '[]', true) $$, :'p1'),
  'P0001', 'PROMOCION_INVALIDA', 'sin filas');
select throws_ok(format($$ select public.guardar_promocion(%L, 'escala', null, null, '[{"cantidad":2,"precio":"x"}]', true) $$, :'p1'),
  'P0001', 'PROMOCION_INVALIDA', 'precio que no es número');
select throws_ok(format($$ select public.guardar_promocion(%L, 'lleva_paga', 2, 2, null, true) $$, :'p1'),
  'P0001', 'PROMOCION_INVALIDA', 'lleva 2 paga 2');
select throws_ok(format($$ select public.guardar_promocion(%L, 'combo', null, null, null, true) $$, :'p1'),
  'P0001', 'PROMOCION_INVALIDA', 'tipo desconocido');
select throws_ok($$ select public.guardar_promocion(gen_random_uuid(), 'lleva_paga', 2, 1, null, true) $$,
  'P0001', 'NO_ENCONTRADO', 'producto que no existe');

-- La escala de las pulseras, desordenada: se guarda ordenada por cantidad.
select public.guardar_promocion(:'p1', 'escala', null, null, '[{"cantidad":3,"precio":38000},{"cantidad":2,"precio":28000}]', true);
select is((select escala from public.promociones where producto_id = :'p1'),
  '[{"cantidad":2,"precio":28000},{"cantidad":3,"precio":38000}]'::jsonb, 'upsert con la escala ordenada');
select pruebas.reiniciar_rol();

select is((select count(*)::int from public.auditoria where accion = 'promocion_cambiada' and entidad_id = :'p1'), 2,
  'cada guardado que cambia algo se audita (PROMO-02.6)');
select is((select detalle -> 'nueva' from public.auditoria where accion = 'promocion_cambiada' and entidad_id = :'p1' and detalle -> 'anterior' <> 'null'),
  '{"tipo":"escala","lleva":null,"paga":null,"escala":[{"cantidad":2,"precio":28000},{"cantidad":3,"precio":38000}],"activa":true}'::jsonb,
  'con la promoción nueva');
select is((select detalle -> 'anterior' -> 'escala' from public.auditoria where accion = 'promocion_cambiada' and entidad_id = :'p1' and detalle -> 'anterior' <> 'null'),
  '[{"cantidad":2,"precio":29999}]'::jsonb, 'y la anterior');

select pruebas.como(:'adm');
select public.guardar_promocion(:'p1', 'escala', null, null, '[{"cantidad":2,"precio":28000},{"cantidad":3,"precio":38000}]', true);
select pruebas.reiniciar_rol();
select is((select count(*)::int from public.auditoria where accion = 'promocion_cambiada' and entidad_id = :'p1'), 2,
  'guardar lo mismo no audita');

select pruebas.como(:'adm');
select is((public.guardar_promocion(:'p1', 'escala', null, null, '[{"cantidad":2,"precio":28000},{"cantidad":3,"precio":38000}]', false)).activa,
  false, 'se desactiva sin perder la escala (PROMO-02.2)');
select public.guardar_promocion(:'p2', 'lleva_paga', 2, 1, '[{"cantidad":2,"precio":1}]', true);
select pruebas.reiniciar_rol();
select is((select (lleva, paga, escala)::text from public.promociones where producto_id = :'p2'), '(2,1,)', 'lleva/paga se guarda sin escala');

-- El cajero lee las promociones (Venta las necesita).
select pruebas.como(:'caj');
select is((select count(*)::int from public.promociones where producto_id in (:'p1', :'p2')), 2, 'el cajero lee las promociones');
select pruebas.reiniciar_rol();

-- ---------- PROMO-01.3: el precio no puede dejar la escala cara ----------
select pruebas.como(:'adm');
select throws_ok(format($$ update public.productos set precio = 14000 where id = %L $$, :'p1'),
  'P0001', 'PROMOCION_INVALIDA', 'un precio que invalida la escala (aunque esté inactiva) se rechaza');
select lives_ok(format($$ update public.productos set precio = 16000 where id = %L $$, :'p1'), 'un precio que la deja válida pasa');
select lives_ok(format($$ update public.productos set precio = 1000 where id = %L $$, :'p2'), 'lleva/paga nunca bloquea el precio');

-- ---------- quitar_promocion ----------
select public.quitar_promocion(:'p2');
select pruebas.reiniciar_rol();
select is((select count(*)::int from public.promociones where producto_id = :'p2'), 0, 'quitar borra la promoción');
select is((select count(*)::int from public.auditoria where accion = 'promocion_cambiada' and entidad_id = :'p2' and detalle -> 'nueva' = 'null'),
  1, 'y lo audita con nueva = null');
select pruebas.como(:'adm');
select lives_ok(format($$ select public.quitar_promocion(%L) $$, :'p2'), 'quitar sin promoción no falla');
select pruebas.reiniciar_rol();

-- ========== Venta con promoción (T13.03: PROMO-03.2..6, PROMO-05.1..3) ==========
create function pruebas.item(p uuid, cantidad integer, precio bigint, subtotal bigint default null, rebaja bigint default null)
returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('producto_id', p, 'cantidad', cantidad, 'precio', precio, 'subtotal', subtotal, 'rebaja', rebaja))
$$;
create function pruebas.pago(monto bigint) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('metodo', 'efectivo', 'monto', monto))
$$;
create function pruebas.detalle_error(p_sql text) returns jsonb language plpgsql as $$
declare
  v_detalle text;
begin
  execute p_sql;
  return null;
exception when others then
  get stacked diagnostics v_detalle = pg_exception_detail;
  return v_detalle::jsonb;
end $$;
create function pruebas.existencias(p uuid) returns integer language sql security definer as $$
  select existencias from public.productos where id = p
$$;
grant execute on function pruebas.item(uuid, integer, bigint, bigint, bigint), pruebas.pago(bigint),
  pruebas.detalle_error(text), pruebas.existencias(uuid) to authenticated;

select pruebas.crear_producto('Pulsera venta', 15000) as pv \gset
select pruebas.crear_producto('Gorra 2x1', 15000) as pg \gset
select pruebas.crear_producto('Agua sin promo', 1000) as pa \gset
select pruebas.como(:'adm');
select public.guardar_promocion(:'pv', 'escala', null, null, '[{"cantidad":2,"precio":28000},{"cantidad":3,"precio":38000}]', true);
select public.guardar_promocion(:'pg', 'lleva_paga', 2, 1, null, true);
select pruebas.reiniciar_rol();

select pruebas.como(:'caj');
select public.abrir_turno(0);
select gen_random_uuid() as clave_a \gset
select public.registrar_venta(:'clave_a',
  jsonb_build_array(pruebas.item(:'pv', 4, 15000, 53000), pruebas.item(:'pg', 3, 15000, 30000), pruebas.item(:'pa', 1, 1000, 1000)),
  pruebas.pago(84000)) as ra \gset
select pruebas.reiniciar_rol();
select is(((:'ra'::jsonb) ->> 'total')::bigint, 84000::bigint, 'el total suma las líneas con la combinación más barata');
select results_eq(
  format($$ select producto_id, cantidad, precio_lista, precio_unitario, subtotal, promocion -> 'armado'
             from public.venta_items where venta_id = %L and producto_id in (%L, %L) order by subtotal desc $$,
         (:'ra'::jsonb) ->> 'venta_id', :'pv', :'pg'),
  format($$ values (%L::uuid, 4, 15000::bigint, 15000::bigint, 53000::bigint,
                    '[{"cantidad":3,"precio":38000,"veces":1},{"cantidad":1,"precio":15000,"veces":1}]'::jsonb),
                   (%L::uuid, 3, 15000::bigint, 15000::bigint, 30000::bigint,
                    '[{"cantidad":2,"precio":15000,"veces":1},{"cantidad":1,"precio":15000,"veces":1}]'::jsonb) $$, :'pv', :'pg'),
  'cada línea guarda el subtotal real, precio_unitario = precio_lista y el armado (PROMO-05.1)');
select is((select promocion - 'armado' from public.venta_items where venta_id = ((:'ra'::jsonb) ->> 'venta_id')::uuid and producto_id = :'pv'),
  '{"tipo":"escala","lleva":null,"paga":null,"escala":[{"cantidad":2,"precio":28000},{"cantidad":3,"precio":38000}],"activa":true}'::jsonb,
  'y una copia de la promoción');
select is((select promocion from public.venta_items where venta_id = ((:'ra'::jsonb) ->> 'venta_id')::uuid and producto_id = :'pa'), null,
  'un producto sin promoción no guarda copia');
select is(pruebas.existencias(:'pv'), 996, 'las existencias se descuentan');

select pruebas.como(:'caj');
select is((public.registrar_venta(:'clave_a', jsonb_build_array(pruebas.item(:'pv', 4, 15000, 53000)), pruebas.pago(53000)) ->> 'repetida')::boolean,
  true, 'un reintento devuelve la misma venta');
select pruebas.reiniciar_rol();
select is(pruebas.existencias(:'pv'), 996, 'sin descontar dos veces');

-- Una sola pulsera: sin paquete, la línea no lleva promoción; tampoco hace falta enviar el subtotal.
select pruebas.como(:'caj');
select public.registrar_venta(gen_random_uuid(), jsonb_build_array(pruebas.item(:'pv', 1, 15000)), pruebas.pago(15000)) as rb \gset
select pruebas.reiniciar_rol();
select is((select (subtotal, promocion)::text from public.venta_items where venta_id = ((:'rb'::jsonb) ->> 'venta_id')::uuid),
  '(15000,)', 'una unidad se cobra a precio establecido sin copia de promoción');

-- Rebaja junto a promoción del mismo producto: la rebaja no cuenta (PROMO-03.3).
select pruebas.como(:'caj');
select public.registrar_venta(gen_random_uuid(),
  jsonb_build_array(pruebas.item(:'pv', 2, 15000, 28000), pruebas.item(:'pv', 1, 15000, 12000, 12000)), pruebas.pago(40000)) as rc \gset
select pruebas.reiniciar_rol();
select results_eq(
  format($$ select cantidad, precio_unitario, subtotal, promocion is not null from public.venta_items where venta_id = %L order by subtotal desc $$,
         (:'rc'::jsonb) ->> 'venta_id'),
  $$ values (2, 15000::bigint, 28000::bigint, true), (1, 12000::bigint, 12000::bigint, false) $$,
  'la línea rebajada va aparte a su precio y la promoción solo toma las de precio establecido');

-- ---------- PROMOCION_CAMBIO (PROMO-03.5) ----------
select pruebas.como(:'caj');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), jsonb_build_array(pruebas.item(%L, 4, 15000, 60000)), pruebas.pago(60000)) $$, :'pv'),
  'P0001', 'PROMOCION_CAMBIO', 'un subtotal que no coincide se rechaza');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), jsonb_build_array(pruebas.item(%L, 4, 15000)), pruebas.pago(53000)) $$, :'pv'),
  'P0001', 'PROMOCION_CAMBIO', 'sin subtotal y con un paquete que aplica, también (cliente desactualizado)');
select is(pruebas.detalle_error(format($$ select public.registrar_venta(gen_random_uuid(),
            jsonb_build_array(pruebas.item(%L, 4, 15000, 60000), pruebas.item(%L, 2, 15000, 30000)), pruebas.pago(90000)) $$, :'pv', :'pg')) -> 'cambios',
  jsonb_build_array(
    jsonb_build_object('producto_id', :'pg', 'nombre', 'Gorra 2x1', 'subtotal', 15000,
                       'promocion', '{"tipo":"lleva_paga","lleva":2,"paga":1,"escala":null,"activa":true}'::jsonb),
    jsonb_build_object('producto_id', :'pv', 'nombre', 'Pulsera venta', 'subtotal', 53000,
                       'promocion', '{"tipo":"escala","lleva":null,"paga":null,"escala":[{"cantidad":2,"precio":28000},{"cantidad":3,"precio":38000}],"activa":true}'::jsonb)),
  'el detalle trae todos los productos con su promoción actual y el subtotal correcto');
select pruebas.reiniciar_rol();

select pruebas.como(:'adm');
select public.guardar_promocion(:'pg', 'lleva_paga', 2, 1, null, false);
select pruebas.reiniciar_rol();
select pruebas.como(:'caj');
select is(pruebas.detalle_error(format($$ select public.registrar_venta(gen_random_uuid(), jsonb_build_array(pruebas.item(%L, 2, 15000, 15000)), pruebas.pago(15000)) $$, :'pg'))
            -> 'cambios' -> 0 -> 'subtotal',
  '30000'::jsonb, 'una promoción desactivada mientras se cobraba: PROMOCION_CAMBIO con el precio normal');
select pruebas.reiniciar_rol();

-- PRECIO_CAMBIO va primero.
update public.productos set precio = 16000 where id = :'pv';
select pruebas.como(:'caj');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), jsonb_build_array(pruebas.item(%L, 4, 15000, 60000)), pruebas.pago(60000)) $$, :'pv'),
  'P0001', 'PRECIO_CAMBIO', 'un precio cambiado se informa antes que la promoción');
select pruebas.reiniciar_rol();
update public.productos set precio = 15000 where id = :'pv';

-- ---------- El check de venta_items ----------
select throws_ok(format($$ insert into public.venta_items (venta_id, producto_id, nombre_producto, cantidad, precio_lista, precio_unitario, subtotal, promocion)
                           values (%L, %L, 'X', 2, 15000, 15000, 30000, '{}') $$, (:'ra'::jsonb) ->> 'venta_id', :'pa'),
  '23514', null, 'una línea con promoción debe costar menos que sus unidades a precio establecido');

-- ---------- Tablero y anulación (PROMO-05.2, PROMO-05.3) ----------
update public.ventas set creada_en = '2031-04-10 10:00-05'
 where id in (((:'ra'::jsonb) ->> 'venta_id')::uuid, ((:'rb'::jsonb) ->> 'venta_id')::uuid, ((:'rc'::jsonb) ->> 'venta_id')::uuid);
select pruebas.como(:'adm');
select is(public.reporte_tablero('2031-04-10', '2031-04-10') -> 'promociones', '{"unidades":9,"valor":24000}'::jsonb,
  'el tablero suma unidades y descuento por promociones: 7.000 + 15.000 + 2.000');
select is(public.reporte_tablero('2031-04-10', '2031-04-10') -> 'rebajas', '{"unidades":1,"valor":3000}'::jsonb,
  'sin mezclarlas con las rebajas');
select public.anular_venta(((:'ra'::jsonb) ->> 'venta_id')::uuid, 'Prueba de promoción');
select is(public.reporte_tablero('2031-04-10', '2031-04-10') -> 'promociones', '{"unidades":2,"valor":2000}'::jsonb,
  'una venta anulada sale del descuento');
select is(public.reporte_tablero('2031-05-10', '2031-05-10') -> 'promociones', '{"unidades":0,"valor":0}'::jsonb, 'sin datos, en cero');
select pruebas.reiniciar_rol();
select is(pruebas.existencias(:'pv'), 1000 - 1 - 3, 'la anulación devuelve las unidades de la promoción');

select * from finish();
rollback;
