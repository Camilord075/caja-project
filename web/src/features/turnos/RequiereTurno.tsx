import { Navigate, Outlet } from 'react-router';
import { useSesion } from '../auth/useSesion';

/** Sin turno abierto no se vende ni se registran movimientos (TURNO-01.1). */
export function RequiereTurno() {
  const { turnoActual } = useSesion();
  if (!turnoActual) return <Navigate to="/turno/abrir" replace />;
  return <Outlet />;
}
