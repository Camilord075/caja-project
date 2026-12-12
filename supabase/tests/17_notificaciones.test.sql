-- Notificaciones a los admins (NOTIF-01..05, design.md §19).
begin;
create extension if not exists pgtap with schema extensions;
\ir _ayudas.psql

select plan(58);

-- ---------- Forma de las tablas ----------
select has_table('public', 'notificaciones', 'existe notificaciones');
select has_table('public', 'suscripciones_push', 'existe suscripciones_push');
select col_not_null('public', 'notificaciones', 'destinatario_id', 'toda notificación tiene destinatario');

select pruebas.crear_usuario('caj_not') as caj \gset
select pruebas.crear_usuario('caj2_not') as caj2 \gset
select pruebas.crear_usuario('adm_not', 'admin') as adm \gset
select pruebas.crear_usuario('adm2_not', 'admin') as adm2 \gset
select pruebas.crear_usuario('sup_not', 'superadmin') as sup \gset
select pruebas.crear_usuario('ina_not', 'admin', false) as ina \gset
select count(*)::int as n_admins from public.perfiles where activo and rol in ('admin', 'superadmin') \gset

select throws_ok(
  format($$ insert into public.notificaciones (destinatario_id, tipo, venta_id, origen_id, titulo, cuerpo)
            values (%L, 'egreso_pendiente', gen_random_uuid(), %L, 't', 'c') $$, :'adm', :'caj'),
  '23514', null, 'un egreso pendiente debe apuntar a un movimiento');
select throws_ok(
  format($$ insert into public.suscripciones_push (usuario_id, endpoint, p256dh, auth)
            values (%L, 'http://inseguro', repeat('B', 87), repeat('a', 22)) $$, :'adm'),
  '23514', null, 'el endpoint debe ser https');

-- ---------- formato_cop y recorte ----------
select is(interno.formato_cop(0), '$ 0', 'formato_cop(0)');
select is(interno.formato_cop(900), '$ 900', 'formato_cop(900)');
select is(interno.formato_cop(25000), '$ 25.000', 'formato_cop(25.000)');
select is(interno.formato_cop(1234567), '$ 1.234.567', 'formato_cop(1.234.567)');
select is(char_length(interno.recortar(repeat('x', 100))), 80, 'recorta a 80 caracteres');
select is(right(interno.recortar(repeat('x', 100)), 1), '…', 'con puntos suspensivos');

-- ---------- Egreso del cajero (NOTIF-01.1, NOTIF-01.5) ----------
select pruebas.como(:'caj');
select public.abrir_turno(0);
select (public.registrar_movimiento('egreso', 'Bolsa de hielo', 25000, 'efectivo')).id as m1 \gset
select pruebas.reiniciar_rol();

select is((select count(*)::int from public.notificaciones where movimiento_id = :'m1'), :n_admins,
  'un egreso de cajero notifica a cada admin y superadmin activo');
select ok(exists(select 1 from public.notificaciones where movimiento_id = :'m1' and destinatario_id = :'sup'), 'incluye al superadmin');
select ok(not exists(select 1 from public.notificaciones where movimiento_id = :'m1' and destinatario_id in (:'ina', :'caj', :'caj2')),
  'ni admins inactivos ni cajeros');
select results_eq(
  format($$ select tipo, titulo, cuerpo, origen_id from public.notificaciones where movimiento_id = %L and destinatario_id = %L $$, :'m1', :'adm'),
  format($$ values ('egreso_pendiente'::text, 'Egreso pendiente'::text, '$ 25.000 · Bolsa de hielo · Caj_not'::text, %L::uuid) $$, :'caj'),
  'título y cuerpo legibles, con quien lo originó');

select pruebas.como(:'caj');
select (public.registrar_movimiento('egreso', repeat('Concepto largo ', 8), 1000, 'efectivo')).id as m_largo \gset
select pruebas.reiniciar_rol();
select is((select split_part(cuerpo, ' · ', 2) from public.notificaciones where movimiento_id = :'m_largo' limit 1),
  interno.recortar(btrim(repeat('Concepto largo ', 8))), 'el concepto se recorta a 80 con …');

-- ---------- Lo que no espera revisión no notifica (NOTIF-01.3) ----------
select count(*)::int as n_antes from public.notificaciones \gset
select pruebas.como(:'adm');
select public.abrir_turno(0);
select public.registrar_movimiento('egreso', 'Egreso de admin', 3000, 'efectivo');
select public.registrar_movimiento('ingreso', 'Ingreso extra', 3000, 'efectivo');
select pruebas.reiniciar_rol();
select is((select count(*)::int from public.notificaciones), :n_antes, 'egresos e ingresos del admin no notifican');

-- ---------- Revisar el egreso: copia el resultado y marca leídas (NOTIF-02.6) ----------
select pruebas.como(:'adm2');
select public.revisar_movimiento(:'m1', true);
select pruebas.reiniciar_rol();
select is((select count(*)::int from public.notificaciones), :n_antes, 'revisar no crea notificaciones');
select is((select count(*)::int from public.notificaciones
            where movimiento_id = :'m1' and resultado = 'aprobada' and resuelta_por = :'adm2' and leida_en is not null and resuelta_en is not null),
  :n_admins, 'el resultado y quién lo revisó quedan en las de todos, marcadas leídas');

select pruebas.como(:'adm');
select public.revisar_movimiento(:'m_largo', false, 'No corresponde');
select pruebas.reiniciar_rol();
select is((select distinct resultado from public.notificaciones where movimiento_id = :'m_largo'), 'rechazada', 'un rechazo queda como rechazada');

-- ---------- Solicitud de anulación (NOTIF-01.2, NOTIF-01.6) ----------
select pruebas.crear_producto('Arepa notif', 5000) as p \gset
select pruebas.como(:'caj');
select (public.registrar_venta(gen_random_uuid(),
  jsonb_build_array(jsonb_build_object('producto_id', :'p', 'cantidad', 2, 'precio', 5000)),
  '[{"metodo":"efectivo","monto":10000}]') ->> 'venta_id') as v1 \gset
select public.solicitar_anulacion(:'v1', 'Cliente pagó dos veces');
select pruebas.reiniciar_rol();
select numero as num1 from public.ventas where id = :'v1' \gset

select is((select count(*)::int from public.notificaciones where venta_id = :'v1'), :n_admins, 'la solicitud notifica a cada admin activo');
select is((select cuerpo from public.notificaciones where venta_id = :'v1' and destinatario_id = :'adm'),
  'Venta #' || :num1 || ' · $ 10.000 · Cliente pagó dos veces · Caj_not', 'cuerpo con número, total, motivo y nombre');

select pruebas.como(:'adm');
select public.resolver_anulacion(:'v1', false, 'Sí fue una venta');
select pruebas.reiniciar_rol();
select is((select count(*)::int from public.notificaciones where venta_id = :'v1' and resultado = 'rechazada' and resuelta_por = :'adm'),
  :n_admins, 'rechazar la anulación lo copia en todas');

select pruebas.como(:'caj');
select public.solicitar_anulacion(:'v1', 'Segunda solicitud');
select pruebas.reiniciar_rol();
select is((select count(*)::int from public.notificaciones where venta_id = :'v1'), 2 * :n_admins, 'volver a pedirla crea notificaciones nuevas');
select is((select count(*)::int from public.notificaciones where venta_id = :'v1' and resuelta_en is null), :n_admins,
  'las nuevas quedan pendientes');

select pruebas.como(:'adm2');
select public.resolver_anulacion(:'v1', true);
select pruebas.reiniciar_rol();
select results_eq(
  format($$ select resultado, count(*)::int from public.notificaciones where venta_id = %L group by resultado order by resultado $$, :'v1'),
  format($$ values ('aprobada'::text, %s), ('rechazada'::text, %s) $$, :n_admins, :n_admins),
  'cada notificación guarda el resultado de su propia solicitud');

-- Un admin que pide anular no se notifica a sí mismo.
select pruebas.como(:'caj');
select (public.registrar_venta(gen_random_uuid(),
  jsonb_build_array(jsonb_build_object('producto_id', :'p', 'cantidad', 1, 'precio', 5000)),
  '[{"metodo":"efectivo","monto":5000}]') ->> 'venta_id') as v2 \gset
select pruebas.reiniciar_rol();
select pruebas.como(:'adm');
select public.solicitar_anulacion(:'v2', 'La pide un admin');
select pruebas.reiniciar_rol();
select is((select count(*)::int from public.notificaciones where venta_id = :'v2'), :n_admins - 1, 'excluye a quien la solicita');
select ok(not exists(select 1 from public.notificaciones where venta_id = :'v2' and destinatario_id = :'adm'), 'el solicitante no recibe la suya');

-- Anulación directa: no notifica.
select pruebas.como(:'caj');
select (public.registrar_venta(gen_random_uuid(),
  jsonb_build_array(jsonb_build_object('producto_id', :'p', 'cantidad', 1, 'precio', 5000)),
  '[{"metodo":"efectivo","monto":5000}]') ->> 'venta_id') as v3 \gset
select pruebas.reiniciar_rol();
select pruebas.como(:'adm');
select public.anular_venta(:'v3', 'Anulación directa');
select pruebas.reiniciar_rol();
select is((select count(*)::int from public.notificaciones where venta_id = :'v3'), 0, 'la anulación directa no notifica');

-- ---------- Misma transacción (NOTIF-01.4) ----------
select count(*)::int as n_antes2 from public.notificaciones \gset
select pruebas.como(:'caj');
select throws_ok($$ do $b$ begin
    perform public.registrar_movimiento('egreso', 'Egreso que se revierte', 1000, 'efectivo');
    raise exception 'FALLA_DESPUES';
  end $b$ $$, 'P0001', 'FALLA_DESPUES', 'una solicitud que falla después de crearse…');
select pruebas.reiniciar_rol();
select is((select count(*)::int from public.notificaciones), :n_antes2, '…no deja notificaciones');

-- ---------- RPC: solo lo propio (NOTIF-05.1) ----------
select pruebas.como(:'caj');
select (public.registrar_movimiento('egreso', 'Pendiente sin leer', 2000, 'efectivo')).id as m_nuevo \gset
select pruebas.reiniciar_rol();
-- Todo ocurre en una transacción (now() fijo): se adelanta para probar el orden.
update public.notificaciones set creada_en = now() + interval '1 second' where movimiento_id = :'m_nuevo';
select pruebas.como(:'adm');
select is(jsonb_array_length(public.mis_notificaciones() -> 'items'),
  (select count(*)::int from public.notificaciones where destinatario_id = :'adm'), 'mis_notificaciones trae solo las propias');
select is((public.mis_notificaciones() ->> 'sin_leer')::int, public.contar_notificaciones(), 'sin_leer cuadra con el contador');
select is((public.mis_notificaciones(1) -> 'items' -> 0 ->> 'origen_nombre'), 'Caj_not', 'la más reciente primero, con el nombre de origen');
select is((public.mis_notificaciones(1) -> 'items' -> 0 ->> 'movimiento_id')::uuid, :'m_nuevo'::uuid, 'que es la última creada');
select is((select (public.notificacion(id) ->> 'numero')::bigint from public.notificaciones where venta_id = :'v1' and destinatario_id = :'adm' limit 1),
  :num1::bigint, 'notificacion() trae el número de la venta');
select is((select public.notificacion(id) ->> 'resuelta_por_nombre' from public.notificaciones where movimiento_id = :'m1' and destinatario_id = :'adm'),
  'Adm2_not', 'y quién la revisó');
select throws_ok(format($$ select public.notificacion(%L) $$,
    (select id from public.notificaciones where destinatario_id = :'adm2' limit 1)),
  'P0001', 'NO_ENCONTRADO', 'la notificación de otro admin no existe para mí');
select throws_ok($$ select public.mis_notificaciones(0) $$, 'P0001', 'DATOS_INVALIDOS', 'el límite va de 1 a 50');
select is((select count(*)::int from public.notificaciones), (select count(*)::int from public.notificaciones where destinatario_id = :'adm'),
  'la RLS solo deja ver las propias');
select is(public.marcar_notificaciones_leidas(array(select id from public.notificaciones where destinatario_id = :'adm2')), 0,
  'marcar ids ajenos no cambia nada');
select ok(public.marcar_notificaciones_leidas() >= 1, 'marcar todas cambia las propias sin leer');
select is(public.contar_notificaciones(), 0, 'y el contador queda en 0');
select throws_ok($$ update public.notificaciones set leida_en = null $$, '42501', null, 'no se actualizan directamente');
select pruebas.reiniciar_rol();
select ok((select count(*) from public.notificaciones where destinatario_id = :'adm2' and leida_en is null) >= 1,
  'las del otro admin siguen sin leer');

select pruebas.como(:'caj');
select throws_ok($$ select public.mis_notificaciones() $$, 'P0001', 'SIN_PERMISO', 'el cajero no lee notificaciones');
select throws_ok($$ select public.contar_notificaciones() $$, 'P0001', 'SIN_PERMISO', 'ni las cuenta');
select is((select count(*)::int from public.notificaciones), 0, 'ni las ve por RLS');
select pruebas.reiniciar_rol();

-- ---------- Suscripciones push (NOTIF-03, NOTIF-05.2) ----------
select pruebas.como(:'adm');
select public.guardar_suscripcion_push('https://push.test/a', repeat('B', 87), repeat('a', 22));
select public.guardar_suscripcion_push('https://push.test/b', repeat('C', 87), repeat('b', 22));
select throws_ok($$ select * from public.suscripciones_push $$, '42501', null, 'authenticated no lee suscripciones');
select throws_ok($$ insert into public.suscripciones_push (usuario_id, endpoint, p256dh, auth) values (auth.uid(), 'https://x', repeat('B', 87), repeat('a', 22)) $$,
  '42501', null, 'ni las inserta');
select pruebas.reiniciar_rol();
select pruebas.como(:'adm2');
select public.guardar_suscripcion_push('https://push.test/a', repeat('D', 87), repeat('c', 22));
select pruebas.reiniciar_rol();
select is((select usuario_id from public.suscripciones_push where endpoint = 'https://push.test/a'), :'adm2'::uuid,
  'un endpoint compartido pasa a quien lo registra ahora');
select is((select p256dh from public.suscripciones_push where endpoint = 'https://push.test/a'), repeat('D', 87), 'con sus llaves nuevas');

select pruebas.como(:'caj');
select throws_ok($$ select public.guardar_suscripcion_push('https://push.test/c', repeat('B', 87), repeat('a', 22)) $$,
  'P0001', 'SIN_PERMISO', 'un cajero no se suscribe');
select lives_ok($$ select public.borrar_suscripcion_push('https://push.test/b') $$, 'pero borrar no falla');
select pruebas.reiniciar_rol();
select is((select count(*)::int from public.suscripciones_push where endpoint = 'https://push.test/b'), 1, 'y no borra la de otro');

select pruebas.como(:'adm');
select public.borrar_suscripcion_push('https://push.test/b');
select pruebas.reiniciar_rol();
select is((select count(*)::int from public.suscripciones_push where endpoint = 'https://push.test/b'), 0, 'cada uno borra la suya');

-- Pasar a cajero o desactivar borra todas sus suscripciones (NOTIF-03.8).
select pruebas.crear_usuario('adm3_not', 'admin') as adm3 \gset
select pruebas.como(:'adm3');
select public.guardar_suscripcion_push('https://push.test/s1', repeat('B', 87), repeat('a', 22));
select public.guardar_suscripcion_push('https://push.test/s2', repeat('B', 87), repeat('a', 22));
select pruebas.reiniciar_rol();
update public.perfiles set rol = 'cajero' where id = :'adm2';
update public.perfiles set activo = false where id = :'adm3';
select is((select count(*)::int from public.suscripciones_push where usuario_id in (:'adm2', :'adm3')), 0,
  'pasar a cajero o desactivar borra sus suscripciones');

-- ---------- Limpieza de más de 30 días (NOTIF-05.5) ----------
update public.notificaciones set creada_en = now() - interval '31 days' where movimiento_id = :'m1';
select pruebas.como(:'caj');
select public.registrar_movimiento('egreso', 'Egreso que limpia', 1000, 'efectivo');
select pruebas.reiniciar_rol();
select is((select count(*)::int from public.notificaciones where movimiento_id = :'m1'), 0, 'las de más de 30 días se borran');

select * from finish();
rollback;
