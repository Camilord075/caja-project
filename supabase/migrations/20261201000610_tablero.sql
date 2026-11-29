-- Tablero por rango de fechas en Bogotá (design.md §5.12, REP-02).

create function public.reporte_tablero(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_yo public.perfiles;
  v_rango tstzrange;
  v_ventas jsonb;
begin
  v_yo := interno.usuario_operativo();
  perform interno.exigir_admin(v_yo);
  v_rango := interno.rango_bogota(p_desde, p_hasta);

  select jsonb_build_object(
           'num', count(*) filter (where estado <> 'anulada'),
           'total', coalesce(sum(total) filter (where estado <> 'anulada'), 0),
           'ticket_promedio', coalesce(round(avg(total) filter (where estado <> 'anulada'))::bigint, 0),
           'anuladas_num', count(*) filter (where estado = 'anulada'),
           'anuladas_valor', coalesce(sum(total) filter (where estado = 'anulada'), 0))
    into v_ventas
    from public.ventas where creada_en <@ v_rango;

  return jsonb_build_object(
    'ventas', v_ventas,
    'por_metodo', coalesce((
      select jsonb_agg(jsonb_build_object('metodo', metodo, 'subtipo', subtipo, 'total', total) order by metodo::text, subtipo::text nulls first)
        from (select p.metodo, p.subtipo, sum(p.monto) as total
                from public.pagos p join public.ventas v on v.id = p.venta_id
               where v.creada_en <@ v_rango and v.estado <> 'anulada'
               group by p.metodo, p.subtipo) s), '[]'::jsonb),
    'por_usuario', coalesce((
      select jsonb_agg(jsonb_build_object('usuario_id', usuario_id, 'nombre', nombre, 'num', num, 'total', total) order by total desc, nombre)
        from (select v.usuario_id, pf.nombre, count(*) as num, sum(v.total) as total
                from public.ventas v join public.perfiles pf on pf.id = v.usuario_id
               where v.creada_en <@ v_rango and v.estado <> 'anulada'
               group by v.usuario_id, pf.nombre) s), '[]'::jsonb),
    'por_producto', coalesce((
      select jsonb_agg(jsonb_build_object('producto_id', producto_id, 'nombre', nombre, 'cantidad', cantidad, 'total', total) order by total desc, nombre)
        from (select vi.producto_id, pr.nombre, sum(vi.cantidad) as cantidad, sum(vi.subtotal) as total
                from public.venta_items vi
                join public.ventas v on v.id = vi.venta_id
                join public.productos pr on pr.id = vi.producto_id
               where v.creada_en <@ v_rango and v.estado <> 'anulada'
               group by vi.producto_id, pr.nombre) s), '[]'::jsonb),
    'egresos', (
      select jsonb_build_object(
               'aprobados', jsonb_build_object('num', count(*) filter (where estado = 'aprobado'), 'valor', coalesce(sum(monto) filter (where estado = 'aprobado'), 0)),
               'pendientes', jsonb_build_object('num', count(*) filter (where estado = 'pendiente'), 'valor', coalesce(sum(monto) filter (where estado = 'pendiente'), 0)),
               'rechazados', jsonb_build_object('num', count(*) filter (where estado = 'rechazado'), 'valor', coalesce(sum(monto) filter (where estado = 'rechazado'), 0)))
        from public.movimientos where tipo = 'egreso' and creado_en <@ v_rango),
    'ingresos', (
      select jsonb_build_object('num', count(*), 'valor', coalesce(sum(monto), 0))
        from public.movimientos where tipo = 'ingreso' and estado = 'aprobado' and creado_en <@ v_rango));
end $$;

revoke execute on function public.reporte_tablero(date, date) from public, anon;
grant execute on function public.reporte_tablero(date, date) to authenticated;
