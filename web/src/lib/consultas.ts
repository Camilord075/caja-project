import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { ErrorApi, eventosSesion } from './api';

/**
 * Errores globales (design.md §8.4): avisan al SesionProvider por eventosSesion.
 * - USUARIO_INACTIVO → cerrar sesión (AUTH-03.3)
 * - SESION_EXPIRADA → volver al login (AUTH-06.2)
 * - CLAVE_PENDIENTE / SIN_PERMISO → refrescar el perfil (el rol pudo cambiar)
 */
function alError(e: unknown) {
  if (!(e instanceof ErrorApi)) return;
  const evento = {
    USUARIO_INACTIVO: 'inactivo',
    SESION_EXPIRADA: 'expirada',
    CLAVE_PENDIENTE: 'refrescar-perfil',
    SIN_PERMISO: 'refrescar-perfil',
  }[e.codigo as string];
  if (evento) eventosSesion.dispatchEvent(new Event(evento));
}

/** No reintentar errores de negocio o de permisos (4xx); sí los de red o servidor, dos veces. */
function reintentar(fallos: number, e: unknown) {
  if (e instanceof ErrorApi && e.http >= 400 && e.http < 500) return false;
  return fallos < 2;
}

export function crearQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({ onError: alError }),
    mutationCache: new MutationCache({ onError: alError }),
    defaultOptions: {
      queries: { retry: reintentar, staleTime: 30_000, refetchOnWindowFocus: true },
      mutations: { retry: false },
    },
  });
}
