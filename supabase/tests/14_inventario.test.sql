-- Inventario (INV-01..06, design.md §15).
begin;
create extension if not exists pgtap with schema extensions;
\ir _ayudas.psql

select plan(56);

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


-- ======================= T10.03: venta y anulación =======================
-- 'producto:cantidad:precio[:rebaja]'
create function pruebas.lineas(variadic v text[]) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'producto_id', x[1], 'cantidad', x[2]::int, 'precio', x[3]::bigint, 'rebaja', nullif(x[4], '')::bigint))), '[]'::jsonb)
  from (select string_to_array(e, ':') as x from unnest(v) e) s
$$;
create function pruebas.efectivo(p_monto bigint) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('metodo', 'efectivo', 'monto', p_monto))
$$;
-- Ejecuta una sentencia y devuelve el detalle jsonb del error (o null si no falla).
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
grant execute on function pruebas.lineas(text[]), pruebas.efectivo(bigint), pruebas.detalle_error(text) to authenticated;

select pruebas.crear_producto('Venta inv A', 5000, true, 4) as pa \gset
select pruebas.crear_producto('Venta inv B', 3000, true, 2) as pb \gset
create function pruebas.existencias(p uuid) returns integer language sql security definer as $$
  select existencias from public.productos where id = p
$$;
grant execute on function pruebas.existencias(uuid) to authenticated;

select pruebas.como(:'caj');
select public.abrir_turno(0);
select (public.turno_actual()).id as t \gset

-- ---------- La venta descuenta (INV-04.3) ----------
select public.registrar_venta('33333333-3333-4333-8333-333333333333',
  pruebas.lineas(:'pa' || ':1:5000', :'pa' || ':1:5000:4000', :'pb' || ':1:3000'), pruebas.efectivo(12000)) as r \gset
select (:'r'::jsonb ->> 'venta_id') as v1 \gset
select is(pruebas.existencias(:'pa'), 2, 'la venta descuenta la suma de las líneas fija y rebajada (INV-04.1)');
select is(pruebas.existencias(:'pb'), 1, 'y las de otro producto');

-- Reintento idempotente (INV-04.6)
select is((public.registrar_venta('33333333-3333-4333-8333-333333333333',
  pruebas.lineas(:'pa' || ':1:5000', :'pa' || ':1:5000:4000', :'pb' || ':1:3000'), pruebas.efectivo(12000))) ->> 'repetida', 'true',
  'el reintento devuelve la misma venta');
select is(pruebas.existencias(:'pa'), 2, 'y no descuenta dos veces');

-- ---------- STOCK_INSUFICIENTE (INV-04.4) ----------
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.lineas(%1$L || ':2:5000', %1$L || ':1:5000:4000'),
  pruebas.efectivo(14000)) $$, :'pa'), 'P0001', 'STOCK_INSUFICIENTE', 'no se vende más que las existencias, sumando líneas');
select is(pruebas.detalle_error(format($$ select public.registrar_venta(gen_random_uuid(),
    pruebas.lineas(%1$L || ':3:5000', %2$L || ':2:3000'), pruebas.efectivo(21000)) $$, :'pa', :'pb')),
  jsonb_build_object('nombre', 'Venta inv A', 'disponible', 2,
    'productos', jsonb_build_array(
      jsonb_build_object('producto_id', :'pa', 'nombre', 'Venta inv A', 'disponible', 2, 'pedido', 3),
      jsonb_build_object('producto_id', :'pb', 'nombre', 'Venta inv B', 'disponible', 1, 'pedido', 2))),
  'el detalle lista cada producto que falta, con lo disponible');
select is(pruebas.existencias(:'pa'), 2, 'una venta rechazada no cambia existencias');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.lineas(%L || ':9:4999'), pruebas.efectivo(44991)) $$, :'pa'),
  'P0001', 'PRECIO_CAMBIO', 'PRECIO_CAMBIO gana sobre STOCK_INSUFICIENTE');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.lineas(%L || ':9:5000:1000'), pruebas.efectivo(9000)) $$, :'pa'),
  'P0001', 'REBAJA_INVALIDA', 'REBAJA_INVALIDA gana sobre STOCK_INSUFICIENTE');

-- Justo en el tope sí se vende, hasta 0.
select (public.registrar_venta(gen_random_uuid(), pruebas.lineas(:'pb' || ':1:3000'), pruebas.efectivo(3000)) ->> 'venta_id') as v2 \gset
select is(pruebas.existencias(:'pb'), 0, 'se vende hasta llegar a 0');
select throws_ok(format($$ select public.registrar_venta(gen_random_uuid(), pruebas.lineas(%L || ':1:3000'), pruebas.efectivo(3000)) $$, :'pb'),
  'P0001', 'STOCK_INSUFICIENTE', 'con 0 existencias no se vende');
select pruebas.reiniciar_rol();

select results_eq(
  format($$ select producto_id, tipo::text, cantidad, existencias_despues, usuario_id from public.inventario_movimientos
             where venta_id = %L order by producto_id = %L desc $$, :'v1', :'pa'),
  format($$ values (%1$L::uuid, 'venta', -2, 2, %3$L::uuid), (%2$L::uuid, 'venta', -1, 1, %3$L::uuid) $$, :'pa', :'pb', :'caj'),
  'un movimiento venta por producto, con referencia a la venta y el cajero');

-- ---------- Anulación (INV-05) ----------
select pruebas.como(:'caj');
select public.solicitar_anulacion(:'v1', 'Cliente desistió');
select pruebas.reiniciar_rol();
select is(pruebas.existencias(:'pa'), 2, 'la solicitud no devuelve unidades (INV-05.2)');
select pruebas.como(:'adm');
select public.resolver_anulacion(:'v1', false, 'Sí se entregó');
select pruebas.reiniciar_rol();
select is(pruebas.existencias(:'pa'), 2, 'el rechazo tampoco');
select pruebas.como(:'caj');
select public.solicitar_anulacion(:'v1', 'Ahora sí desistió');
select pruebas.reiniciar_rol();
select pruebas.como(:'adm');
select public.resolver_anulacion(:'v1', true);
select pruebas.reiniciar_rol();
select is(pruebas.existencias(:'pa'), 4, 'la anulación aprobada devuelve las unidades (INV-05.1)');
select is(pruebas.existencias(:'pb'), 1, 'de todos los productos de la venta');
select results_eq(
  format($$ select tipo::text, cantidad, usuario_id from public.inventario_movimientos
             where venta_id = %L and producto_id = %L order by id $$, :'v1', :'pa'),
  format($$ values ('venta', -2, %L::uuid), ('anulacion', 2, %L::uuid) $$, :'caj', :'adm'),
  'la devolución queda como movimiento anulacion de quien anuló');

select pruebas.como(:'adm');
select public.anular_venta(:'v2', 'Venta duplicada');
select pruebas.reiniciar_rol();
select is(pruebas.existencias(:'pb'), 2, 'la anulación directa también devuelve');

-- Venta anterior al inventario: sin movimientos, anularla no suma.
insert into public.ventas (clave_idempotencia, turno_id, usuario_id, total)
values (gen_random_uuid(), :'t', :'caj', 5000) returning id as v_vieja \gset
insert into public.venta_items (venta_id, producto_id, nombre_producto, cantidad, precio_lista, precio_unitario, subtotal)
values (:'v_vieja', :'pa', 'Venta inv A', 1, 5000, 5000, 5000);
select pruebas.como(:'adm');
select public.anular_venta(:'v_vieja', 'Venta antigua');
select pruebas.reiniciar_rol();
select is(pruebas.existencias(:'pa'), 4, 'anular una venta sin movimientos no infla las existencias');

-- Devolución de un turno cerrado: no cambia existencias (INV-05.3).
select pruebas.como(:'caj');
select (public.registrar_venta(gen_random_uuid(), pruebas.lineas(:'pa' || ':1:5000'), pruebas.efectivo(5000)) ->> 'venta_id') as v3 \gset
select public.cerrar_turno(:'t', 5000);
select public.abrir_turno(10000);
select public.registrar_movimiento('egreso', 'Devolución venta', 5000, 'efectivo', null, :'v3');
select pruebas.reiniciar_rol();
select is(pruebas.existencias(:'pa'), 3, 'la devolución no devuelve unidades');

-- ---------- Invariante (INV-03.2) ----------
select is(
  (select count(*)::int from public.productos p
    where p.id in (:'p1', :'p2', :'pa', :'pb')
      and p.existencias <> coalesce((select sum(m.cantidad) from public.inventario_movimientos m where m.producto_id = p.id), 0)),
  0, 'existencias = suma de movimientos en los productos de esta prueba');

-- ---------- Exportación (REP-04.6) ----------
select pruebas.como(:'adm');
select ok((select count(*) from public.reporte_inventario_movimientos(current_date - 1, current_date + 1)) >= 10,
  'el admin exporta los movimientos del rango');
select is((select venta_numero from public.reporte_inventario_movimientos(current_date - 1, current_date + 1)
            where tipo = 'anulacion' and producto = 'Venta inv B' and cantidad = 1 limit 1),
  (select numero from public.ventas where id = :'v1'), 'con el número de la venta');
select pruebas.reiniciar_rol();
select pruebas.como(:'caj');
select throws_ok($$ select * from public.reporte_inventario_movimientos(current_date, current_date) $$, 'P0001', 'SIN_PERMISO',
  'el cajero no exporta movimientos');
select pruebas.reiniciar_rol();

select * from finish();
rollback;
