import type { Notificacion, RespuestaNotificaciones } from '@caja/shared/tipos';
import type { ClienteApi } from '../../lib/api';

export const clavesNotificaciones = {
  todas: ['notificaciones'] as const,
  lista: ['notificaciones', 'lista'] as const,
  una: (id: string) => ['notificaciones', 'una', id] as const,
  llave: ['notificaciones', 'llave'] as const,
};

/** Notificaciones a los admins (NOTIF, design.md §19.5). */
export const apiNotificaciones = {
  lista: (c: ClienteApi) => c.pedir<RespuestaNotificaciones>('GET', '/notificaciones'),
  una: (c: ClienteApi, id: string) => c.pedir<Notificacion>('GET', `/notificaciones/${id}`),
  marcarLeidas: (c: ClienteApi, ids?: string[]) => c.pedir<{ cambiadas: number }>('POST', '/notificaciones/leidas', { cuerpo: ids ? { ids } : {} }),
  llave: (c: ClienteApi) => c.pedir<{ llave_publica: string | null }>('GET', '/push/llave'),
  guardarSuscripcion: (c: ClienteApi, s: PushSubscriptionJSON) => c.pedir<void>('PUT', '/push/suscripcion', { cuerpo: s }),
  borrarSuscripcion: (c: ClienteApi, endpoint: string) => c.pedir<void>('DELETE', '/push/suscripcion', { cuerpo: { endpoint } }),
};
