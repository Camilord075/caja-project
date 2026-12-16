import { Navigate, Outlet } from 'react-router';
import { usePermitirAumento } from '../ajustes/api';
import { useSesion } from '../auth/useSesion';
import { CarritoProvider } from '../ventas/CarritoProvider';

/**
 * Sin turno abierto no se vende ni se registran movimientos (TURNO-01.1).
 * El carrito vive aquí para conservarse al moverse entre las pantallas de caja.
 */
export function RequiereTurno() {
  const { turnoActual, perfil } = useSesion();
  const permitirAumento = usePermitirAumento();
  if (!turnoActual || !perfil) return <Navigate to="/turno/abrir" replace />;
  return (
    <CarritoProvider usuarioId={perfil.id} permitirAumento={permitirAumento}>
      <Outlet />
    </CarritoProvider>
  );
}
