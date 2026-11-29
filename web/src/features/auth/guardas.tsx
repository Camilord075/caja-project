import { Navigate, Outlet, useLocation } from 'react-router';
import { tieneRol, type Rol } from '@caja/shared/tipos';
import { ErrorCarga } from '../../components/ErrorCarga';
import { Cargando } from '../../components/Estados';
import { mensajeDeError } from '../../lib/api';
import { useSesion } from './useSesion';

/** Sin sesión → login, recordando la ruta pedida (AUTH-04.3). */
export function RequiereSesion() {
  const { estado, perfil, errorPerfil, refrescarPerfil } = useSesion();
  const ubicacion = useLocation();

  if (estado === 'sin_sesion') {
    return <Navigate to="/login" replace state={{ desde: `${ubicacion.pathname}${ubicacion.search}` }} />;
  }
  if (!perfil) {
    return errorPerfil ? (
      <main className="mx-auto max-w-sm p-4">
        <ErrorCarga mensaje={mensajeDeError(errorPerfil)} alReintentar={() => void refrescarPerfil()} />
      </main>
    ) : (
      <Cargando />
    );
  }
  return <Outlet />;
}

/** Con cambio de clave pendiente solo se permite /cambiar-clave (AUTH-02.1). */
export function RequiereClaveCambiada() {
  const { perfil } = useSesion();
  const { pathname } = useLocation();
  if (perfil?.debe_cambiar_clave && pathname !== '/cambiar-clave') return <Navigate to="/cambiar-clave" replace />;
  return <Outlet />;
}

/** Rol insuficiente → inicio (AUTH-04.2). El servidor aplica los permisos de verdad (AUTH-04.4). */
export function RequiereRol({ minimo }: { minimo: Rol }) {
  const { perfil } = useSesion();
  if (!perfil || !tieneRol(perfil.rol, minimo)) return <Navigate to="/" replace />;
  return <Outlet />;
}

/** Pantalla de inicio según el turno y el rol (TURNO-01.4). */
export function Inicio() {
  const { perfil, turnoActual } = useSesion();
  if (turnoActual) return <Navigate to="/venta" replace />;
  if (perfil && tieneRol(perfil.rol, 'admin')) return <Navigate to="/admin/pendientes" replace />;
  return <Navigate to="/turno/abrir" replace />;
}
