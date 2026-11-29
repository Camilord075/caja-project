-- turno_actual (design.md §5.2): el turno abierto del llamador o null. Lo usa /v1/yo desde la fase 1.
-- Solo exige sesión (no usuario_operativo) para que la app pueda decidir a qué pantalla ir.

create function public.turno_actual() returns public.turnos
language sql stable security definer set search_path = '' as $$
  select * from public.turnos where usuario_id = auth.uid() and estado = 'abierto'
$$;

revoke execute on function public.turno_actual() from public, anon;
grant execute on function public.turno_actual() to authenticated;
