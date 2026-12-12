import type { EstadoTurno } from '@caja/shared/tipos';
import type { MetodoPago } from '@caja/shared/pagos';
import type { ClienteApi } from '../../lib/api';

export interface Pendiente {
  tipo: 'egreso' | 'anulacion';
  id: string;
  turno_id: string;
  turno_estado: EstadoTurno;
  usuario_nombre: string;
  monto: number;
  texto: string;
  metodo: MetodoPago | null;
  numero_venta: number | null;
  soporte_path: string | null;
  creado_en: string;
}

export const clavesPendientes = { lista: ['pendientes', 'lista'] as const, contador: ['pendientes', 'contador'] as const };

export const apiPendientes = {
  lista: (c: ClienteApi) => c.pedir<Pendiente[]>('GET', '/pendientes'),
  /** REP-01.2 y NOTIF-02.2: pendientes y notificaciones sin leer en una sola petición. */
  contador: (c: ClienteApi) => c.pedir<{ total: number; notificaciones: number }>('GET', '/pendientes/contador'),
  resolver: (c: ClienteApi, p: Pendiente, aprobar: boolean, motivo?: string) =>
    p.tipo === 'egreso'
      ? c.pedir('POST', `/movimientos/${p.id}/revisar`, { cuerpo: { aprobar, ...(motivo ? { motivo } : {}) } })
      : c.pedir('POST', `/ventas/${p.id}/resolver-anulacion`, { cuerpo: { aprobar, ...(motivo ? { motivo_rechazo: motivo } : {}) } }),
};
