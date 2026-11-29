import { Navigate, Outlet } from 'react-router';
import { useSesion } from '../auth/useSesion';
import { CarritoProvider } from '../ventas/CarritoProvider';

/**
 * Sin turno abierto no se vende ni se registran movimientos (TURNO-01.1).
 * El carrito vive aquí para conservarse al moverse entre las pantallas de caja.
 */
export function RequiereTurno() {
  const { turnoActual, perfil } = useSesion();
  if (!turnoActual || !perfil) return <Navigate to="/turno/abrir" replace />;
  return (
    <CarritoProvider usuarioId={perfil.id}>
      <Outlet />
    </CarritoProvider>
  );
}
