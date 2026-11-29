begin;
create extension if not exists pgtap with schema extensions;
\ir _ayudas.psql

select plan(26);

-- Tablas y tipos
select has_table('public', t, 'existe la tabla ' || t)
  from unnest(array['perfiles','productos','turnos','ventas','venta_items','pagos','movimientos','auditoria']) t;
select has_type('public', t, 'existe el tipo ' || t)
  from unnest(array['rol_usuario','estado_turno','estado_venta','metodo_pago',
                    'subtipo_transferencia','tipo_movimiento','estado_movimiento']) t;

-- Datos base
select pruebas.crear_usuario('cajero_esq') as u \gset
select pruebas.crear_producto('Empanada', 3500) as p \gset

-- TURNO-01.3: máximo un turno abierto por usuario
select lives_ok(format($$ select pruebas.turno_directo(%L, 1000) $$, :'u'), 'abre el primer turno');
select throws_ok(format($$ select pruebas.turno_directo(%L, 1000) $$, :'u'), '23505', null,
  'no permite un segundo turno abierto del mismo usuario');

-- Checks de coherencia
select throws_ok($$ select pruebas.crear_producto('Gratis', 0) $$, '23514', null, 'precio 0 rechazado');

select throws_ok(format($$ update public.turnos set estado = 'cerrado' where usuario_id = %L $$, :'u'),
  '23514', null, 'turno cerrado sin datos de cierre rechazado');
select throws_ok(format($$ update public.turnos set estado = 'cerrado', cerrado_en = now(),
  efectivo_contado = 100, efectivo_esperado = 50, diferencia = 0 where usuario_id = %L $$, :'u'),
  '23514', null, 'diferencia incoherente rechazada');

select id as t from public.turnos where usuario_id = :'u' \gset
insert into public.ventas (clave_idempotencia, turno_id, usuario_id, total)
values (gen_random_uuid(), :'t', :'u', 7000) returning id as v \gset

select throws_ok(format($$ insert into public.venta_items (venta_id, producto_id, nombre_producto, cantidad, precio_lista, precio_unitario, subtotal)
  values (%L, %L, 'Empanada', 2, 3500, 3500, 6000) $$, :'v', :'p'), '23514', null, 'subtotal incoherente rechazado');

select throws_ok(format($$ insert into public.pagos (venta_id, metodo, monto) values (%L, 'transferencia', 7000) $$, :'v'),
  '23514', null, 'transferencia sin subtipo rechazada');
select throws_ok(format($$ insert into public.pagos (venta_id, metodo, subtipo, monto) values (%L, 'efectivo', 'nequi', 7000) $$, :'v'),
  '23514', null, 'efectivo con subtipo rechazado');

insert into public.pagos (venta_id, metodo, monto) values (:'v', 'efectivo', 3500);
select throws_ok(format($$ insert into public.pagos (venta_id, metodo, monto) values (%L, 'efectivo', 3500) $$, :'v'),
  '23505', null, 'método de pago repetido en la misma venta rechazado');

select throws_ok(format($$ insert into public.movimientos (turno_id, tipo, concepto, monto, metodo, estado, registrado_por)
  values (%L, 'ingreso', 'Sencillo', 1000, 'efectivo', 'pendiente', %L) $$, :'t', :'u'),
  '23514', null, 'ingreso pendiente rechazado');

select ok((select numero is not null and numero > 0 from public.ventas where id = :'v'), 'la venta recibe número consecutivo');

select * from finish();
rollback;
