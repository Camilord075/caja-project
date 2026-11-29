begin;
create extension if not exists pgtap with schema extensions;
\ir _ayudas.psql

select plan(27);

-- RLS activado en todas las tablas de negocio
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0, 'todas las tablas de public tienen RLS activado');

-- ---------- Datos ----------
select pruebas.crear_usuario('caj_a') as a \gset
select pruebas.crear_usuario('caj_b') as b \gset
select pruebas.crear_usuario('adm_p', 'admin') as adm \gset
select pruebas.crear_usuario('caj_ina', 'cajero', false) as ina \gset

select pruebas.crear_producto('Activo', 1000) as p1 \gset
select pruebas.crear_producto('Inactivo', 1000, false) as p2 \gset

select pruebas.turno_directo(:'a', 0) as ta \gset
select pruebas.turno_directo(:'b', 0) as tb \gset

insert into public.ventas (clave_idempotencia, turno_id, usuario_id, total) values
  (gen_random_uuid(), :'ta', :'a', 1000) returning id as va \gset
insert into public.ventas (clave_idempotencia, turno_id, usuario_id, total) values
  (gen_random_uuid(), :'tb', :'b', 1000) returning id as vb \gset
insert into public.venta_items (venta_id, producto_id, nombre_producto, cantidad, precio_lista, precio_unitario, subtotal) values
  (:'va', :'p1', 'Activo', 1, 1000, 1000, 1000), (:'vb', :'p1', 'Activo', 1, 1000, 1000, 1000);
insert into public.pagos (venta_id, metodo, monto) values (:'va', 'efectivo', 1000), (:'vb', 'efectivo', 1000);
insert into public.movimientos (turno_id, tipo, concepto, monto, metodo, estado, registrado_por) values
  (:'ta', 'egreso', 'Hielo A', 500, 'efectivo', 'pendiente', :'a'),
  (:'tb', 'egreso', 'Hielo B', 500, 'efectivo', 'pendiente', :'b');

-- ---------- Cajero A: lecturas (NFR-01.2, REP-05.3) ----------
select pruebas.como(:'a');
select is((select count(*)::int from public.turnos), 1, 'cajero solo ve su turno (no lee turnos ajenos)');
select is((select count(*)::int from public.turnos where id = :'tb'), 0, 'cajero no lee el turno de otro cajero');
select is((select count(*)::int from public.ventas), 1, 'cajero solo ve sus ventas');
select is((select count(*)::int from public.venta_items), 1, 'cajero solo ve los ítems de sus ventas');
select is((select count(*)::int from public.movimientos), 1, 'cajero solo ve sus movimientos');
select is((select count(*)::int from public.pagos), 0, 'cajero no lee pagos (cierre ciego, TURNO-03.1)');
select is((select count(*)::int from public.auditoria), 0, 'cajero no lee la auditoría');
select is((select count(*)::int from public.perfiles), 1, 'cajero solo ve su perfil');
select is((select count(*)::int from public.productos where id in (:'p1', :'p2')), 1, 'cajero no ve productos inactivos');

-- ---------- Cajero A: escrituras ----------
update public.productos set precio = 1 where id = :'p1';
select is((select precio from public.productos where id = :'p1'), 1000::bigint, 'cajero no puede editar productos (0 filas)');
select throws_ok($$ insert into public.productos (nombre, categoria, precio) values ('X', 'Y', 10) $$,
  '42501', null, 'cajero no puede crear productos');
select throws_ok(format($$ update public.perfiles set rol = 'admin' where id = %L $$, :'a'),
  '42501', null, 'cajero no puede cambiar su rol');
select throws_ok(format($$ update public.perfiles set activo = true where id = %L $$, :'a'),
  '42501', null, 'cajero no puede cambiar su estado');
select throws_ok(format($$ insert into public.ventas (clave_idempotencia, turno_id, usuario_id, total)
  values (gen_random_uuid(), %L, %L, 1) $$, :'ta', :'a'), '42501', null, 'cajero no inserta ventas directamente');
select throws_ok(format($$ update public.turnos set base = 999 where id = %L $$, :'ta'),
  '42501', null, 'cajero no modifica turnos directamente');
select throws_ok(format($$ update public.movimientos set estado = 'aprobado' where turno_id = %L $$, :'ta'),
  '42501', null, 'cajero no aprueba egresos editando la tabla');
select throws_ok($$ delete from public.ventas $$, '42501', null, 'nadie borra ventas');
select throws_ok($$ insert into public.auditoria (accion, entidad) values ('x', 'y') $$,
  '42501', null, 'cajero no escribe en auditoría');

-- ---------- Admin ----------
select pruebas.reiniciar_rol();
select pruebas.como(:'adm');
select ok((select count(*)::int from public.turnos where id in (:'ta', :'tb')) = 2, 'admin ve los turnos de todos');
select ok((select count(*)::int from public.pagos) >= 2, 'admin lee pagos');
select ok((select count(*)::int from public.auditoria) >= 1, 'admin lee la auditoría');
select is((select count(*)::int from public.productos where id in (:'p1', :'p2')), 2, 'admin ve productos inactivos');
update public.productos set precio = 1200 where id = :'p1';
select is((select precio from public.productos where id = :'p1'), 1200::bigint, 'admin puede editar productos');
select throws_ok($$ delete from public.productos $$, '42501', null, 'ni el admin borra productos (PROD-02.1)');

-- ---------- Usuario inactivo y anónimo ----------
select pruebas.reiniciar_rol();
select pruebas.como(:'ina');
select is((select count(*)::int from public.productos), 0, 'un usuario inactivo no ve datos (AUTH-03.2)');

select pruebas.reiniciar_rol();
select pruebas.como_anon();
select throws_ok($$ select count(*) from public.productos $$, '42501', null, 'anon no lee nada');

select * from finish();
rollback;
