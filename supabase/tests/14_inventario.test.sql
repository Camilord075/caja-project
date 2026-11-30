-- Inventario (INV-01..06, design.md §15).
begin;
create extension if not exists pgtap with schema extensions;
\ir _ayudas.psql

select plan(32);

select pruebas.crear_usuario('caj_inv') as caj \gset
select pruebas.crear_usuario('adm_inv', 'admin') as adm \gset
select pruebas.crear_producto('Arepa inv', 5000, true, 0) as p1 \gset
select pruebas.crear_producto('Inactivo inv', 2000, false, 0) as p2 \gset

-- ---------- Modelo (INV-01) ----------
select col_not_null('public', 'productos', 'existencias', 'existencias es obligatoria (INV-01.1)');
select col_default_is('public', 'productos', 'existencias', '0', 'un producto nuevo empieza en 0 (INV-01.2, INV-01.4)');
select throws_ok(format($$ update public.productos set existencias = -1 where id = %L $$, :'p1'),
  '23514', null, 'el check impide existencias negativas (INV-01.5)');

-- ---------- Nadie escribe existencias desde la API (INV-01.3) ----------
select pruebas.como(:'adm');
select throws_ok(format($$ update public.productos set existencias = 10 where id = %L $$, :'p1'),
  '42501', null, 'ni el admin escribe existencias con update directo');
select throws_ok($$ insert into public.productos (nombre, categoria, precio, existencias) values ('X', 'Y', 10, 5) $$,
  '42501', null, 'ni el admin fija existencias al insertar');
select lives_ok(format($$ update public.productos set precio = 5000 where id = %L $$, :'p1'),
  'el admin sigue editando el catálogo');

-- ---------- Entradas (INV-02.1) ----------
select is(public.registrar_entrada(:'p1', 10, '  Compra semana  '),
  jsonb_build_object('producto_id', :'p1', 'existencias', 10), 'la entrada suma y devuelve las existencias');
select is(public.registrar_entrada(:'p1', 5), jsonb_build_object('producto_id', :'p1', 'existencias', 15), 'una segunda entrada sin nota');
select throws_ok(format($$ select public.registrar_entrada(%L, 0) $$, :'p1'), 'P0001', 'CANTIDAD_INVALIDA', 'entrada de 0 rechazada');
select throws_ok(format($$ select public.registrar_entrada(%L, 100000) $$, :'p1'), 'P0001', 'CANTIDAD_INVALIDA', 'entrada de más de 99.999 rechazada');
select throws_ok(format($$ select public.registrar_entrada(%L, 1, %L) $$, :'p1', repeat('x', 201)), 'P0001', 'DATOS_INVALIDOS', 'nota de más de 200 rechazada');
select throws_ok($$ select public.registrar_entrada(gen_random_uuid(), 1) $$, 'P0001', 'NO_ENCONTRADO', 'producto inexistente');
select is((public.registrar_entrada(:'p2', 3)) ->> 'existencias', '3', 'entrada permitida en un producto inactivo (INV-02.5)');

-- ---------- Ajustes (INV-02.2, INV-02.3) ----------
select is(public.ajustar_existencias(:'p1', 12, ' Conteo físico '),
  jsonb_build_object('producto_id', :'p1', 'existencias', 12), 'el ajuste fija el conteo');
select throws_ok(format($$ select public.ajustar_existencias(%L, 12, 'Otra vez') $$, :'p1'), 'P0001', 'AJUSTE_SIN_CAMBIO', 'conteo igual rechazado');
select throws_ok(format($$ select public.ajustar_existencias(%L, 3, 'no') $$, :'p1'), 'P0001', 'MOTIVO_REQUERIDO', 'motivo corto rechazado');
select throws_ok(format($$ select public.ajustar_existencias(%L, 3, null) $$, :'p1'), 'P0001', 'MOTIVO_REQUERIDO', 'motivo obligatorio');
select throws_ok(format($$ select public.ajustar_existencias(%L, -1, 'Conteo') $$, :'p1'), 'P0001', 'CANTIDAD_INVALIDA', 'conteo negativo rechazado');
select is((public.ajustar_existencias(:'p2', 0, 'Se dañaron')) ->> 'existencias', '0', 'ajuste a 0 permitido');

-- ---------- Movimientos (INV-03.1) ----------
select pruebas.reiniciar_rol();
select results_eq(
  format($$ select tipo::text, cantidad, existencias_despues, nota, usuario_id from public.inventario_movimientos
             where producto_id = %L order by id $$, :'p1'),
  format($$ values ('entrada', 10, 10, 'Compra semana', %1$L::uuid), ('entrada', 5, 15, null, %1$L::uuid),
                   ('ajuste', -3, 12, 'Conteo físico', %1$L::uuid) $$, :'adm'),
  'cada cambio queda como movimiento con signo y existencias resultantes');

-- ---------- Auditoría (INV-02.6) ----------
select is(
  (select detalle from public.auditoria where accion = 'inventario_entrada' and entidad_id = :'p1'::uuid and detalle ->> 'antes' = '0'),
  '{"nombre":"Arepa inv","cantidad":10,"antes":0,"despues":10,"nota":"Compra semana"}'::jsonb, 'entrada auditada con antes y después');
select is(
  (select detalle from public.auditoria where accion = 'inventario_ajuste' and entidad_id = :'p1'::uuid),
  '{"nombre":"Arepa inv","antes":15,"despues":12,"diferencia":-3,"motivo":"Conteo físico"}'::jsonb, 'ajuste auditado con la diferencia');
select is((select usuario_id from public.auditoria where accion = 'inventario_ajuste' and entidad_id = :'p1'::uuid),
  :'adm'::uuid, 'el actor de la auditoría es el admin');

-- Cambiar existencias no es una edición del producto.
select is((select count(*)::int from public.auditoria where accion = 'producto_actualizado' and entidad_id = :'p1'::uuid), 0,
  'mover existencias no audita producto_actualizado');
set local session_replication_role = replica;  -- fija la fecha sin pasar por el trigger
update public.productos set actualizado_en = '2020-01-01' where id = :'p1';
set local session_replication_role = origin;
select pruebas.como(:'adm');
select public.registrar_entrada(:'p1', 1);
select pruebas.reiniciar_rol();
select is((select actualizado_en from public.productos where id = :'p1'), '2020-01-01'::timestamptz,
  'mover existencias no cambia actualizado_en');

-- ---------- Permisos (INV-02.4, INV-06.2) ----------
select pruebas.como(:'caj');
select throws_ok(format($$ select public.registrar_entrada(%L, 1) $$, :'p1'), 'P0001', 'SIN_PERMISO', 'el cajero no registra entradas');
select throws_ok(format($$ select public.ajustar_existencias(%L, 1, 'Conteo') $$, :'p1'), 'P0001', 'SIN_PERMISO', 'el cajero no ajusta');
select is((select existencias from public.productos where id = :'p1'), 13, 'el cajero lee las existencias de los activos');
select is((select count(*)::int from public.inventario_movimientos), 0, 'el cajero no lee el historial de movimientos');
select throws_ok($$ select interno.mover_existencias(gen_random_uuid(), 1, 'entrada', gen_random_uuid()) $$,
  '42501', null, 'el cajero no llama a mover_existencias');
select pruebas.reiniciar_rol();

-- ---------- Inmutables (INV-03.3) ----------
select throws_ok($$ update public.inventario_movimientos set cantidad = 99 $$, 'P0001', 'INVENTARIO_INMUTABLE', 'no se modifican movimientos');
select throws_ok($$ delete from public.inventario_movimientos $$, 'P0001', 'INVENTARIO_INMUTABLE', 'no se borran movimientos');

select * from finish();
rollback;
