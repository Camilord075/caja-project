-- Semilla SOLO para desarrollo local (USR-05.1). No se aplica en producción.
-- Usuarios (clave para todos: clave1234), sin cambio de clave pendiente:
--   super (superadmin) · admin1 (admin) · cajero1 y cajero2 (cajeros)

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select '00000000-0000-0000-0000-000000000000', u.id::uuid, 'authenticated', 'authenticated',
       u.usuario || '@negocio.local', extensions.crypt('clave1234', extensions.gen_salt('bf')), now(),
       jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'),
                          'usuario', u.usuario, 'nombre', u.nombre, 'rol', u.rol),
       '{}'::jsonb, now(), now(), '', '', '', ''
from (values
  ('a0000000-0000-4000-8000-000000000001', 'super',   'Super Admin',   'superadmin'),
  ('a0000000-0000-4000-8000-000000000002', 'admin1',  'Ana Admin',     'admin'),
  ('a0000000-0000-4000-8000-000000000003', 'cajero1', 'Carlos Cajero', 'cajero'),
  ('a0000000-0000-4000-8000-000000000004', 'cajero2', 'Camila Cajera', 'cajero')
) as u(id, usuario, nombre, rol);

-- La semilla corre en una transacción: se fuerza ya el trigger diferido que crea los perfiles.
set constraints all immediate;

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select u.id::text, u.id,
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       'email', now(), now(), now()
from auth.users u
where u.email like '%@negocio.local';

-- El trigger diferido ya creó los perfiles; en local no se obliga a cambiar la clave.
update public.perfiles set debe_cambiar_clave = false
 where id in ('a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002',
              'a0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000004');

insert into public.productos (id, nombre, categoria, precio) values
  ('b0000000-0000-4000-8000-000000000001', 'Empanada de carne',  'Comida',  3500),
  ('b0000000-0000-4000-8000-000000000002', 'Empanada de pollo',  'Comida',  3500),
  ('b0000000-0000-4000-8000-000000000003', 'Arepa con queso',    'Comida',  5000),
  ('b0000000-0000-4000-8000-000000000004', 'Tinto',              'Bebidas', 1500),
  ('b0000000-0000-4000-8000-000000000005', 'Jugo de limón',      'Bebidas', 4000),
  ('b0000000-0000-4000-8000-000000000006', 'Gaseosa 400 ml',     'Bebidas', 3000),
  ('b0000000-0000-4000-8000-000000000007', 'Brownie',            'Postres', 4500),
  ('b0000000-0000-4000-8000-000000000008', 'Torta de chocolate', 'Postres', 6000);

-- Existencias de ejemplo (INV-03.2: siempre con un movimiento).
select interno.mover_existencias(id, 50, 'entrada', 'a0000000-0000-4000-8000-000000000001', null, 'Existencias de ejemplo')
  from public.productos where id::text like 'b0000000-%';
