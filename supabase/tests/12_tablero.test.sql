begin;
create extension if not exists pgtap with schema extensions;
\ir _ayudas.psql

select plan(13);

select pruebas.crear_usuario('caj_tab') as c1 \gset
select pruebas.crear_usuario('caj_tab2') as c2 \gset
select pruebas.crear_usuario('adm_tab', 'admin') as adm \gset
select pruebas.crear_producto('Empanada tablero', 3000) as p1 \gset
select pruebas.crear_producto('Jugo tablero', 5000) as p2 \gset
select pruebas.turno_directo(:'c1', 0) as t1 \gset
select pruebas.turno_directo(:'c2', 0) as t2 \gset

-- Venta con fecha fija, ítems y pagos. Fechas en 2030 para no chocar con otros datos.
create function pruebas.venta_en(p_turno uuid, p_cuando timestamptz, p_items jsonb, p_pagos jsonb, p_estado text default 'activa')
returns uuid language plpgsql as $$
declare v uuid; u uuid := (select usuario_id from public.turnos where id = p_turno);
begin
  insert into public.ventas (clave_idempotencia, turno_id, usuario_id, total, creada_en, estado, motivo_solicitud, solicitada_por, solicitada_en, anulada_por, anulada_en)
  values (gen_random_uuid(), p_turno, u, (select sum((e->>1)::bigint * (e->>2)::bigint) from jsonb_array_elements(p_items) e), p_cuando,
          p_estado::public.estado_venta,
          case when p_estado = 'anulada' then 'Prueba' end, case when p_estado = 'anulada' then u end, case when p_estado = 'anulada' then p_cuando end,
          case when p_estado = 'anulada' then u end, case when p_estado = 'anulada' then p_cuando end)
  returning id into v;
  insert into public.venta_items (venta_id, producto_id, nombre_producto, cantidad, precio_lista, precio_unitario, subtotal)
  select v, (e->>0)::uuid, p.nombre, (e->>1)::int, (e->>2)::bigint, (e->>2)::bigint, (e->>1)::int * (e->>2)::bigint
    from jsonb_array_elements(p_items) e join public.productos p on p.id = (e->>0)::uuid;
  insert into public.pagos (venta_id, metodo, subtipo, monto)
  select v, (e->>0)::public.metodo_pago, (e->>2)::public.subtipo_transferencia, (e->>1)::bigint from jsonb_array_elements(p_pagos) e;
  return v;
end $$;

-- 15/01/2030 en Bogotá (UTC−5)
select pruebas.venta_en(:'t1', '2030-01-15 09:00-05', jsonb_build_array(jsonb_build_array(:'p1', 2, 3000)), '[["efectivo", 6000]]');
select pruebas.venta_en(:'t1', '2030-01-15 12:00-05', jsonb_build_array(jsonb_build_array(:'p2', 1, 5000)), '[["transferencia", 5000, "nequi"]]');
select pruebas.venta_en(:'t2', '2030-01-15 23:59-05', jsonb_build_array(jsonb_build_array(:'p1', 1, 3000), jsonb_build_array(:'p2', 1, 5000)), '[["efectivo", 2000], ["datafono", 6000]]');
select pruebas.venta_en(:'t2', '2030-01-15 15:00-05', jsonb_build_array(jsonb_build_array(:'p2', 2, 5000)), '[["efectivo", 10000]]', 'anulada');
-- Fuera del rango: 16/01 a las 00:00 en Bogotá (05:00 UTC)
select pruebas.venta_en(:'t1', '2030-01-16 00:00-05', jsonb_build_array(jsonb_build_array(:'p1', 1, 3000)), '[["efectivo", 3000]]');
-- 14/01 a las 23:30 Bogotá = 15/01 04:30 UTC: también fuera
select pruebas.venta_en(:'t1', '2030-01-15 04:30+00', jsonb_build_array(jsonb_build_array(:'p1', 1, 3000)), '[["efectivo", 3000]]');

insert into public.movimientos (turno_id, tipo, concepto, monto, metodo, estado, registrado_por, revisado_por, revisado_en, motivo_rechazo, creado_en) values
  (:'t1', 'egreso', 'Hielo', 2000, 'efectivo', 'aprobado', :'c1', :'adm', now(), null, '2030-01-15 10:00-05'),
  (:'t1', 'egreso', 'Bolsas', 500, 'efectivo', 'pendiente', :'c1', null, null, null, '2030-01-15 11:00-05'),
  (:'t2', 'egreso', 'Otro', 900, 'efectivo', 'rechazado', :'c2', :'adm', now(), 'No aplica', '2030-01-15 11:30-05'),
  (:'t2', 'ingreso', 'Sencillo', 10000, 'efectivo', 'aprobado', :'adm', :'adm', now(), null, '2030-01-15 08:00-05');

select pruebas.como(:'adm');
select public.reporte_tablero('2030-01-15', '2030-01-15') as r \gset
select pruebas.reiniciar_rol();

select is((:'r'::jsonb) -> 'ventas', '{"num":3,"total":19000,"ticket_promedio":6333,"anuladas_num":1,"anuladas_valor":10000}'::jsonb,
  'ventas del día en Bogotá: número, total, ticket promedio y anuladas aparte (REP-02.1, REP-02.2)');
select is((:'r'::jsonb) -> 'por_metodo',
  '[{"metodo":"datafono","subtipo":null,"total":6000},{"metodo":"efectivo","subtipo":null,"total":8000},{"metodo":"transferencia","subtipo":"nequi","total":5000}]'::jsonb,
  'totales por método y subtipo, sin anuladas');
select is(jsonb_array_length((:'r'::jsonb) -> 'por_usuario'), 2, 'una fila por usuario');
select is(((:'r'::jsonb) -> 'por_usuario' -> 0 ->> 'total')::bigint, 11000::bigint, 'ordenado por total: el primero vendió 11.000');
select is((:'r'::jsonb) -> 'por_usuario' -> 0 ->> 'nombre', 'Caj_tab', 'con su nombre');
select is((:'r'::jsonb) -> 'por_producto',
  jsonb_build_array(
    jsonb_build_object('producto_id', :'p2', 'nombre', 'Jugo tablero', 'cantidad', 2, 'total', 10000),
    jsonb_build_object('producto_id', :'p1', 'nombre', 'Empanada tablero', 'cantidad', 3, 'total', 9000)),
  'por producto: cantidades y totales sin anuladas, ordenado por total');
select is((:'r'::jsonb) -> 'egresos',
  '{"aprobados":{"num":1,"valor":2000},"pendientes":{"num":1,"valor":500},"rechazados":{"num":1,"valor":900}}'::jsonb, 'egresos por estado');
select is((:'r'::jsonb) -> 'ingresos', '{"num":1,"valor":10000}'::jsonb, 'ingresos aprobados');

-- Rango de varios días incluye la venta del 16
select pruebas.como(:'adm');
select is(((public.reporte_tablero('2030-01-15', '2030-01-16')) -> 'ventas' ->> 'num')::int, 4, 'un rango de dos días suma la venta del 16');
-- Un día sin datos
select is((public.reporte_tablero('2030-02-01', '2030-02-01')) -> 'ventas',
  '{"num":0,"total":0,"ticket_promedio":0,"anuladas_num":0,"anuladas_valor":0}'::jsonb, 'un día sin ventas da ceros');
select throws_ok($$ select public.reporte_tablero('2030-01-16', '2030-01-15') $$, 'P0001', 'RANGO_INVALIDO', 'desde > hasta');
select throws_ok($$ select public.reporte_tablero('2030-01-01', '2030-06-01') $$, 'P0001', 'RANGO_INVALIDO', 'más de 93 días');
select pruebas.reiniciar_rol();

select pruebas.como(:'c1');
select throws_ok($$ select public.reporte_tablero('2030-01-15', '2030-01-15') $$, 'P0001', 'SIN_PERMISO', 'un cajero no ve el tablero');
select pruebas.reiniciar_rol();

select * from finish();
rollback;
