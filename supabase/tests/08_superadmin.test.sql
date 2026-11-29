begin;
create extension if not exists pgtap with schema extensions;
\ir _ayudas.psql

select plan(19);

-- ---------- Trigger auth.users → perfiles (USR-01.1, USR-01.5) ----------
insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '3f1c2b4a-5d6e-4f70-8a9b-0c1d2e3f4a5b', 'authenticated',
        'authenticated', 'nuevo@negocio.local',
        '{"usuario":"nuevo","nombre":"Nuevo Usuario","rol":"admin","creado_por":null}', now(), now());
set constraints all immediate;
select results_eq(
  $$ select usuario, nombre, rol::text, debe_cambiar_clave from public.perfiles where id = '3f1c2b4a-5d6e-4f70-8a9b-0c1d2e3f4a5b' $$,
  $$ values ('nuevo', 'Nuevo Usuario', 'admin', true) $$,
  'el trigger crea el perfil desde app_metadata con cambio de clave obligatorio');
set constraints all deferred;

select throws_ok($$
  insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
          'sinmeta@negocio.local', '{}', now(), now());
  set constraints all immediate;
$$, 'P0001', 'USUARIO_INVALIDO', 'sin app_metadata.usuario la creación falla');
set constraints all deferred;

-- ---------- Último superadmin (USR-03) ----------
select pruebas.crear_usuario('sa_uno', 'superadmin') as sa1 \gset
-- Deja a sa_uno como único superadmin activo (los demás, si existen, pasan a admin)
update public.perfiles set rol = 'admin' where rol = 'superadmin' and id <> :'sa1';

select throws_ok(format($$ update public.perfiles set rol = 'admin' where id = %L $$, :'sa1'),
  'P0001', 'ULTIMO_SUPERADMIN', 'no se puede degradar al último superadmin');
select throws_ok(format($$ update public.perfiles set activo = false where id = %L $$, :'sa1'),
  'P0001', 'ULTIMO_SUPERADMIN', 'no se puede desactivar al último superadmin');

select pruebas.crear_usuario('sa_dos', 'superadmin') as sa2 \gset
select lives_ok(format($$ update public.perfiles set rol = 'admin' where id = %L $$, :'sa1'),
  'con otro superadmin activo sí se puede degradar');
select throws_ok(format($$ update public.perfiles set activo = false where id = %L $$, :'sa2'),
  'P0001', 'ULTIMO_SUPERADMIN', 'tras degradar a uno, el otro queda protegido');
select lives_ok(format($$ update public.perfiles set nombre = 'Otro nombre' where id = %L $$, :'sa2'),
  'cambiar el nombre del último superadmin sí se permite');

-- ---------- Turno abierto (USR-02.7) ----------
select pruebas.crear_usuario('caj_sa') as caj \gset
select pruebas.turno_directo(:'caj', 0);
select throws_ok(format($$ update public.perfiles set activo = false where id = %L $$, :'caj'),
  'P0001', 'TURNO_ABIERTO', 'no se puede desactivar a un usuario con turno abierto');

select pruebas.crear_usuario('caj_libre') as libre \gset
select lives_ok(format($$ update public.perfiles set activo = false where id = %L $$, :'libre'),
  'sin turno abierto sí se puede desactivar');

-- ---------- Usuario inmutable (USR-02.5) ----------
select throws_ok(format($$ update public.perfiles set usuario = 'otro' where id = %L $$, :'libre'),
  'P0001', 'USUARIO_INMUTABLE', 'el nombre de usuario no se puede cambiar');

-- ---------- Auditoría de cambios de usuario (AUD-01) ----------
select is(
  (select detalle from public.auditoria where accion = 'usuario_actualizado' and entidad_id = :'sa1'::uuid
      and detalle -> 'despues' ? 'rol'),
  '{"antes":{"rol":"superadmin"},"despues":{"rol":"admin"}}'::jsonb,
  'el cambio de rol queda auditado con antes y después');
select ok(exists(select 1 from public.auditoria where accion = 'usuario_creado' and entidad_id = :'caj'::uuid),
  'la creación de usuario queda auditada');

-- ---------- Funciones solo para service_role (T1.10, USR-02) ----------
select pruebas.crear_usuario('caj_srv') as srv \gset
select pruebas.como_servicio();
select is((public.admin_actualizar_perfil(:'sa2', :'srv', p_rol => 'admin')).rol::text, 'admin',
  'service_role cambia el rol con admin_actualizar_perfil');
select is((select usuario_id from public.auditoria where accion = 'usuario_actualizado' and entidad_id = :'srv'::uuid
      and detalle -> 'despues' ? 'rol'),
  :'sa2'::uuid, 'el cambio queda auditado con el actor que verificó la API');
select is((public.admin_actualizar_perfil(:'sa2', :'srv', p_nombre => '  Nombre Nuevo ')).nombre, 'Nombre Nuevo',
  'actualiza el nombre recortado y deja lo demás igual');
select throws_ok(format($$ select public.admin_actualizar_perfil(%L, gen_random_uuid(), p_activo => false) $$, :'sa2'),
  'P0001', 'NO_ENCONTRADO', 'perfil inexistente → NO_ENCONTRADO');
select is((public.admin_marcar_clave(:'sa2', :'srv', true, 'clave_restablecida')).debe_cambiar_clave, true,
  'admin_marcar_clave obliga a cambiar la clave');
select ok(exists(select 1 from public.auditoria where accion = 'clave_restablecida' and entidad_id = :'srv'::uuid
                   and usuario_id = :'sa2'::uuid and detalle = '{}'::jsonb),
  'el restablecimiento queda auditado sin datos de la clave');
select pruebas.reiniciar_rol();
select pruebas.como(:'sa2');
select throws_ok(format($$ select public.admin_actualizar_perfil(%L, %L, p_rol => 'superadmin') $$, :'sa2', :'srv'),
  '42501', null, 'authenticated (ni siquiera un superadmin) no puede llamar las funciones de servicio');
select pruebas.reiniciar_rol();

select * from finish();
rollback;
