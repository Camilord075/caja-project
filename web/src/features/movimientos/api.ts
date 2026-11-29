import type { DatosMovimiento } from '@caja/shared/esquemas';
import type { EstadoTurno, Movimiento, Venta } from '@caja/shared/tipos';
import type { ClienteApi } from '../../lib/api';

export type VentaBuscada = Venta & { turno_estado: EstadoTurno | null };

export const apiMovimientos = {
  subirRecibo: (c: ClienteApi, foto: Blob) => c.pedir<{ soporte_path: string }>('POST', '/recibos', { binario: foto }),
  registrar: (c: ClienteApi, d: DatosMovimiento) => c.pedir<Movimiento>('POST', '/movimientos', { cuerpo: d }),
  revisar: (c: ClienteApi, id: string, aprobar: boolean, motivo?: string) =>
    c.pedir<Movimiento>('POST', `/movimientos/${id}/revisar`, { cuerpo: { aprobar, ...(motivo ? { motivo } : {}) } }),
  urlRecibo: (c: ClienteApi, id: string) => c.pedir<{ url: string }>('GET', `/movimientos/${id}/recibo`),
  buscarVenta: (c: ClienteApi, numero: number) => c.pedir<VentaBuscada>('GET', '/ventas', { consulta: { numero } }),
};

/** Consultas que cambian al registrar o revisar un movimiento. */
export const CLAVES_AFECTADAS = [['mi-turno'], ['resumen-turno'], ['mis-solicitudes'], ['pendientes']] as const;
