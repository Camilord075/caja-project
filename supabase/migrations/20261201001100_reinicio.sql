-- Reinicio de datos de prueba (NFR-13, design.md §16).
-- Vacía los datos de operación y conserva perfiles, usuarios de Auth y la auditoría, que recibe una constancia.
-- Solo la ejecuta postgres por conexión directa (workflow manual reiniciar-datos.yml); ningún rol de la API.

create function interno.reiniciar_datos(p_ejecutado_por text, p_corrida text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_borrados jsonb;
begin
  if nullif(btrim(p_ejecutado_por), '') is null or nullif(btrim(p_corrida), '') is null then
    raise exception 'DATOS_INVALIDOS';
  end if;

  v_borrados := jsonb_build_object(
    'ventas',                 (select count(*) from public.ventas),
    'venta_items',            (select count(*) from public.venta_items),
    'pagos',                  (select count(*) from public.pagos),
    'turnos',                 (select count(*) from public.turnos),
    'movimientos',            (select count(*) from public.movimientos),
    'productos',              (select count(*) from public.productos),
    'inventario_movimientos', (select count(*) from public.inventario_movimientos));

  -- INV-03.3: la protección contra vaciar se levanta solo dentro de esta transacción;
  -- si algo falla, el rollback la deja activa (el DDL es transaccional).
  alter table public.inventario_movimientos disable trigger inventario_mov_sin_truncate;
  -- Sin cascade: si otra tabla llegara a referenciar estas, falla en vez de borrarla en silencio.
  truncate public.pagos, public.venta_items, public.inventario_movimientos, public.movimientos,
           public.ventas, public.turnos, public.productos restart identity;
  alter table public.inventario_movimientos enable trigger inventario_mov_sin_truncate;

  -- NFR-13.10: constancia en la auditoría, que no se borra.
  insert into public.auditoria (usuario_id, accion, entidad, entidad_id, detalle)
  values (null, 'datos_reiniciados', 'sistema', null,
          jsonb_build_object('ejecutado_por', btrim(p_ejecutado_por), 'corrida', btrim(p_corrida), 'borrados', v_borrados));

  return jsonb_build_object('borrados', v_borrados);
end $$;

revoke execute on function interno.reiniciar_datos(text, text) from public, anon, authenticated, service_role;
