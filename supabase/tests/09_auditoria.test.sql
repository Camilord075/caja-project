begin;
create extension if not exists pgtap with schema extensions;
\ir _ayudas.psql

select plan(7);

select pruebas.crear_usuario('adm_aud', 'admin') as adm \gset
select pruebas.solo_claims(:'adm');

select pruebas.crear_producto('Tinto', 1500) as p \gset
select ok(exists(select 1 from public.auditoria where accion = 'producto_creado' and entidad_id = :'p'::uuid
                   and usuario_id = :'adm'::uuid),
  'crear producto queda auditado con el actor');

-- PROD-01.3: cambio de precio con antes y después
update public.productos set precio = 2000, actualizado_en = '2020-01-01' where id = :'p';
select is(
  (select detalle - 'nombre' from public.auditoria where accion = 'precio_cambiado' and entidad_id = :'p'::uuid),
  '{"antes":1500,"despues":2000}'::jsonb, 'precio_cambiado guarda antes y después');
select is(
  (select detalle from public.auditoria where accion = 'producto_actualizado' and entidad_id = :'p'::uuid),
  '{"antes":{"precio":1500},"despues":{"precio":2000}}'::jsonb, 'producto_actualizado guarda solo lo cambiado');
select is((select actualizado_en from public.productos where id = :'p'), now(), 'actualizado_en se fija en el servidor');

-- PROD-01.4: otro cambio sin precio
update public.productos set activo = false where id = :'p';
select is(
  (select count(*)::int from public.auditoria where accion = 'precio_cambiado' and entidad_id = :'p'::uuid),
  1, 'desactivar no registra un cambio de precio');

-- AUD-02.1: auditoría inmutable, incluso para el superusuario
select throws_ok($$ update public.auditoria set accion = 'x' $$, 'P0001', 'AUDITORIA_INMUTABLE', 'no se puede modificar');
select throws_ok($$ delete from public.auditoria $$, 'P0001', 'AUDITORIA_INMUTABLE', 'no se puede borrar');

select * from finish();
rollback;
