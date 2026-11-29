begin;
create extension if not exists pgtap with schema extensions;
\ir _ayudas.psql

select plan(4);

select pruebas.crear_usuario('caj_tur') as caj \gset
select pruebas.crear_usuario('caj_tur2') as otro \gset

-- ---------- turno_actual (TURNO-01.4) ----------
select pruebas.como(:'caj');
select is((public.turno_actual()).id, null, 'sin turno abierto → null');
select pruebas.reiniciar_rol();

select pruebas.turno_directo(:'caj', 5000) as t \gset
select pruebas.turno_directo(:'otro', 0);

select pruebas.como(:'caj');
select is((public.turno_actual()).id, :'t'::uuid, 'devuelve el turno abierto del llamador');
select is((public.turno_actual()).base, 5000::bigint, 'con sus datos');
select pruebas.reiniciar_rol();

select pruebas.como_anon();
select throws_ok($$ select public.turno_actual() $$, '42501', null, 'anon no puede llamarla');
select pruebas.reiniciar_rol();

select * from finish();
rollback;
