-- Bandeja de pendientes del admin (design.md §5.12, REP-01).

create function public.contar_pendientes() returns integer
language plpgsql stable security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
begin
  v_yo := interno.usuario_operativo();
  perform interno.exigir_admin(v_yo);
  return (select count(*) from public.movimientos where estado = 'pendiente')
       + (select count(*) from public.ventas where estado = 'anulacion_solicitada');
end $$;

create function public.bandeja_pendientes()
returns table (
  tipo text,
  id uuid,
  turno_id uuid,
  turno_estado public.estado_turno,
  usuario_nombre text,
  monto bigint,
  texto text,
  metodo public.metodo_pago,
  numero_venta bigint,
  soporte_path text,
  creado_en timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
begin
  v_yo := interno.usuario_operativo();
  perform interno.exigir_admin(v_yo);
  return query
    select x.* from (
      select 'egreso'::text, m.id, m.turno_id, t.estado, p.nombre, m.monto, m.concepto, m.metodo,
             v.numero, m.soporte_path, m.creado_en
        from public.movimientos m
        join public.turnos t on t.id = m.turno_id
        join public.perfiles p on p.id = m.registrado_por
        left join public.ventas v on v.id = m.venta_devuelta_id
       where m.estado = 'pendiente'
      union all
      select 'anulacion'::text, v.id, v.turno_id, t.estado, p.nombre, v.total, v.motivo_solicitud, null::public.metodo_pago,
             v.numero, null::text, v.solicitada_en
        from public.ventas v
        join public.turnos t on t.id = v.turno_id
        join public.perfiles p on p.id = v.solicitada_por
       where v.estado = 'anulacion_solicitada'
    ) as x
    order by x.creado_en asc;
end $$;

revoke execute on function public.contar_pendientes() from public, anon;
revoke execute on function public.bandeja_pendientes() from public, anon;
grant execute on function public.contar_pendientes() to authenticated;
grant execute on function public.bandeja_pendientes() to authenticated;
