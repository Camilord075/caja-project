begin;
create extension if not exists pgtap with schema extensions;
\ir _ayudas.psql

select plan(12);

-- ---------- Buckets (PROD-03.2, MOV-01.3, NFR-03) ----------
select results_eq(
  $$ select id, public, file_size_limit, allowed_mime_types from storage.buckets where id in ('productos', 'recibos') order by id $$,
  $$ values ('productos'::text, true, 1048576::bigint, array['image/webp', 'image/jpeg']),
            ('recibos'::text, false, 1048576::bigint, array['image/webp', 'image/jpeg']) $$,
  'buckets con visibilidad, límite de 1 MiB y tipos permitidos');

select pruebas.crear_usuario('caj_sto_a') as a \gset
select pruebas.crear_usuario('caj_sto_b') as b \gset
select pruebas.crear_usuario('adm_sto', 'admin') as adm \gset

-- ---------- productos: solo admin escribe ----------
select pruebas.como(:'a');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('productos', 'b0000000-0000-4000-8000-000000000001/x.webp') $$,
  '42501', null, 'un cajero no sube fotos de productos');
select pruebas.reiniciar_rol();

select pruebas.como(:'adm');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('productos', 'b0000000-0000-4000-8000-000000000001/x.webp') $$,
  'un admin sube fotos de productos');
select pruebas.reiniciar_rol();

-- ---------- recibos: cada quien en su carpeta ----------
select pruebas.como(:'a');
select lives_ok(format($$ insert into storage.objects (bucket_id, name) values ('recibos', '%s/r1.webp') $$, :'a'),
  'el cajero sube un recibo en su carpeta');
select throws_ok(format($$ insert into storage.objects (bucket_id, name) values ('recibos', '%s/r2.webp') $$, :'b'),
  '42501', null, 'no puede subir recibos en la carpeta de otro');
select is((select count(*)::int from storage.objects where bucket_id = 'recibos' and name = :'a' || '/r1.webp'), 1,
  'el dueño ve su recibo');
select pruebas.reiniciar_rol();

select pruebas.como(:'b');
select is((select count(*)::int from storage.objects where bucket_id = 'recibos' and name = :'a' || '/r1.webp'), 0,
  'otro cajero no ve el recibo (MOV-05.2)');
select pruebas.reiniciar_rol();

select pruebas.como(:'adm');
select is((select count(*)::int from storage.objects where bucket_id = 'recibos' and name = :'a' || '/r1.webp'), 1,
  'el admin ve el recibo');
select pruebas.reiniciar_rol();

-- Nadie modifica ni borra recibos (los intentos fallan o no afectan filas)
select pruebas.como(:'a');
do $$
begin
  begin
    update storage.objects set name = name || '.x' where bucket_id = 'recibos';
  exception when others then null;
  end;
  begin
    delete from storage.objects where bucket_id = 'recibos';
  exception when others then null;
  end;
end $$;
select pruebas.reiniciar_rol();
select pruebas.como(:'adm');
do $$
begin
  begin
    delete from storage.objects where bucket_id = 'recibos';
  exception when others then null;
  end;
end $$;
select pruebas.reiniciar_rol();
select is((select count(*)::int from storage.objects where bucket_id = 'recibos' and name = :'a' || '/r1.webp'), 1,
  'el recibo sigue intacto: nadie lo modifica ni lo borra');

-- Usuario inactivo no sube recibos
select pruebas.crear_usuario('caj_sto_ina', 'cajero', false) as ina \gset
select pruebas.como(:'ina');
select throws_ok(format($$ insert into storage.objects (bucket_id, name) values ('recibos', '%s/r3.webp') $$, :'ina'),
  '42501', null, 'un usuario inactivo no sube recibos');
select pruebas.reiniciar_rol();

-- El admin puede reemplazar o borrar fotos de productos (PROD-03.3)
select pruebas.como(:'adm');
select ok((select count(*)::int from storage.objects where bucket_id = 'productos') >= 1, 'el admin lista las fotos de productos');
select pruebas.reiniciar_rol();
select pruebas.como(:'a');
select is((select count(*)::int from storage.objects where bucket_id = 'productos'), 0, 'un cajero no lista objetos del bucket (las fotos se ven por URL pública)');
select pruebas.reiniciar_rol();

select * from finish();
rollback;
