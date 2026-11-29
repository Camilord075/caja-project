begin;
create extension if not exists pgtap with schema extensions;
\ir _ayudas.psql

select plan(25);

select pruebas.crear_usuario('caj_anu') as caj \gset
select pruebas.crear_usuario('caj_anu2') as otro \gset
select pruebas.crear_usuario('adm_anu', 'admin') as adm \gset
select pruebas.crear_producto('Producto anulación', 5000) as p \gset

create function pruebas.vender(p_producto uuid, p_monto bigint) returns uuid language sql as $$
  select (public.registrar_venta(gen_random_uuid(),
            jsonb_build_array(jsonb_build_object('producto_id', p_producto, 'cantidad', 1, 'precio', p_monto)),
            jsonb_build_array(jsonb_build_object('metodo', 'efectivo', 'monto', p_monto))) ->> 'venta_id')::uuid
$$;
grant execute on function pruebas.vender(uuid, bigint) to authenticated;

select pruebas.como(:'caj');
select public.abrir_turno(10000);
select (public.turno_actual()).id as t \gset
select pruebas.vender(:'p', 5000) as v1 \gset
select pruebas.vender(:'p', 5000) as v2 \gset
select pruebas.vender(:'p', 5000) as v3 \gset

-- ---------- Solicitar (ANUL-02.1) ----------
select throws_ok(format($$ select public.solicitar_anulacion(%L, 'no') $$, :'v1'), 'P0001', 'MOTIVO_REQUERIDO', 'la solicitud exige motivo');
select is((public.solicitar_anulacion(:'v1', 'Cliente desistió')).estado::text, 'anulacion_solicitada', 'el cajero solicita la anulación');
select throws_ok(format($$ select public.solicitar_anulacion(%L, 'Otra vez') $$, :'v1'), 'P0001', 'ESTADO_INVALIDO', 'no se solicita dos veces');
-- El cajero no anula ni resuelve (NFR-01.2)
select throws_ok(format($$ select public.anular_venta(%L, 'Lo anulo yo') $$, :'v2'), 'P0001', 'SIN_PERMISO', 'un cajero no puede anular ventas');
select throws_ok(format($$ select public.resolver_anulacion(%L, true) $$, :'v1'), 'P0001', 'SIN_PERMISO', 'un cajero no resuelve solicitudes');
select pruebas.reiniciar_rol();

-- Un cajero no solicita sobre ventas ajenas (P3)
select pruebas.como(:'otro');
select throws_ok(format($$ select public.solicitar_anulacion(%L, 'No es mía') $$, :'v2'), 'P0001', 'SIN_PERMISO', 'un cajero no solicita anular ventas de otro');
select pruebas.reiniciar_rol();

-- ---------- Resolver (ANUL-02.3, ANUL-02.4) ----------
select pruebas.como(:'adm');
select throws_ok(format($$ select public.resolver_anulacion(%L, false) $$, :'v1'), 'P0001', 'MOTIVO_REQUERIDO', 'rechazar exige motivo');
select is((public.resolver_anulacion(:'v1', false, 'La venta sí se entregó')).estado::text, 'activa', 'al rechazar vuelve a activa');
select results_eq(format($$ select motivo_solicitud, motivo_rechazo, rechazada_por from public.ventas where id = %L $$, :'v1'),
  format($$ values ('Cliente desistió'::text, 'La venta sí se entregó'::text, %L::uuid) $$, :'adm'),
  'el rechazo conserva el motivo de la solicitud y el del rechazo');
select throws_ok(format($$ select public.resolver_anulacion(%L, true) $$, :'v1'), 'P0001', 'YA_REVISADO', 'no se resuelve lo que ya se resolvió');
select pruebas.reiniciar_rol();

-- Volver a solicitar limpia el rechazo anterior
select pruebas.como(:'caj');
select public.solicitar_anulacion(:'v1', 'Error al registrar');
select pruebas.reiniciar_rol();
select results_eq(format($$ select estado::text, motivo_solicitud, motivo_rechazo from public.ventas where id = %L $$, :'v1'),
  $$ values ('anulacion_solicitada'::text, 'Error al registrar'::text, null::text) $$, 'una nueva solicitud reemplaza los motivos');

select pruebas.como(:'adm');
select is((public.resolver_anulacion(:'v1', true)).estado::text, 'anulada', 'el admin aprueba la anulación');
select ok((select anulada_por = :'adm'::uuid and anulada_en is not null from public.ventas where id = :'v1'), 'registra quién y cuándo anuló');

-- ---------- Anulación directa (ANUL-02.3) ----------
select throws_ok(format($$ select public.anular_venta(%L, 'x') $$, :'v2'), 'P0001', 'MOTIVO_REQUERIDO', 'la anulación directa exige motivo');
select is((public.anular_venta(:'v2', 'Venta duplicada')).motivo_anulacion, 'Venta duplicada', 'el admin anula directamente con motivo');
select throws_ok(format($$ select public.anular_venta(%L, 'Otra vez') $$, :'v2'), 'P0001', 'ESTADO_INVALIDO', 'no se anula dos veces');
select pruebas.reiniciar_rol();

-- Con solicitud pendiente, la anulación directa no aplica: se resuelve desde Pendientes
select pruebas.como(:'caj');
select public.solicitar_anulacion(:'v3', 'Cobro equivocado');
select pruebas.reiniciar_rol();
select pruebas.como(:'adm');
select throws_ok(format($$ select public.anular_venta(%L, 'Directo') $$, :'v3'), 'P0001', 'ESTADO_INVALIDO', 'una venta con solicitud se resuelve, no se anula directo');
select pruebas.reiniciar_rol();

-- Auditoría (AUD-01)
select is((select count(*)::int from public.auditoria where entidad = 'venta' and entidad_id in (:'v1', :'v2', :'v3')
            and accion in ('anulacion_solicitada', 'anulacion_rechazada', 'anulacion_aprobada', 'venta_anulada')), 6,
  'cada paso de las anulaciones queda auditado');

-- ---------- Turno cerrado_pendiente: recálculo (TURNO-05.3) ----------
-- Esperado al cerrar: 10.000 + 5.000 (v3, solicitada aún suma) = 15.000
select pruebas.como(:'caj');
select public.cerrar_turno(:'t', 15000) ->> 'estado' as e \gset
select is(:'e'::text, 'cerrado_pendiente', 'cierra con la solicitud de v3 pendiente');
select pruebas.reiniciar_rol();
select pruebas.como(:'adm');
select public.resolver_anulacion(:'v3', true);
select pruebas.reiniciar_rol();
select results_eq(format($$ select estado::text, efectivo_esperado, diferencia from public.turnos where id = %L $$, :'t'),
  $$ values ('cerrado'::text, 10000::bigint, 5000::bigint) $$,
  'al anular la última pendiente: esperado sin esa venta, diferencia recalculada y turno cerrado');

-- ---------- Turno cerrado: ni solicitar ni anular (ANUL-03.1) ----------
select pruebas.como(:'caj');
select public.abrir_turno(0);
select pruebas.vender(:'p', 5000) as v4 \gset
select (public.turno_actual()).id as t2 \gset
select public.cerrar_turno(:'t2', 5000);
select throws_ok(format($$ select public.solicitar_anulacion(%L, 'Tarde') $$, :'v4'), 'P0001', 'TURNO_CERRADO', 'no se solicita sobre turnos cerrados');
select pruebas.reiniciar_rol();
select pruebas.como(:'adm');
select throws_ok(format($$ select public.anular_venta(%L, 'Tarde') $$, :'v4'), 'P0001', 'TURNO_CERRADO', 'no se anula una venta de turno cerrado');
select throws_ok($$ select public.anular_venta(gen_random_uuid(), 'No existe') $$, 'P0001', 'NO_ENCONTRADO', 'venta inexistente');
select pruebas.reiniciar_rol();

-- ---------- Nada se borra (ANUL-04) ----------
select is((select count(*)::int from public.ventas where turno_id in (:'t', :'t2')), 4, 'las ventas anuladas siguen existiendo');
select is((select count(*)::int from public.pagos pa join public.ventas v on v.id = pa.venta_id where v.turno_id = :'t'), 3, 'y sus pagos también');

select * from finish();
rollback;
