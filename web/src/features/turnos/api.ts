import type { Movimiento, Pagina, ResumenTurno, ResumenTurnoCompleto, Turno, Venta } from '@caja/shared/tipos';
import type { ClienteApi } from '../../lib/api';

export const clavesTurno = {
  resumen: (id: string) => ['resumen-turno', id] as const,
  ventas: (id: string, pagina: number) => ['mi-turno', id, 'ventas', pagina] as const,
  movimientos: (id: string, pagina: number) => ['mi-turno', id, 'movimientos', pagina] as const,
  delTurno: (id: string) => ['mi-turno', id] as const,
};

export const apiTurnos = {
  abrir: (c: ClienteApi, base: number) => c.pedir<Turno>('POST', '/turnos', { cuerpo: { base } }),
  cerrar: (c: ClienteApi, id: string, contado: number) => c.pedir<ResumenTurnoCompleto>('POST', `/turnos/${id}/cerrar`, { cuerpo: { contado } }),
  resumen: (c: ClienteApi, id: string) => c.pedir<ResumenTurno>('GET', `/turnos/${id}/resumen`),
  ventas: (c: ClienteApi, id: string, pagina: number): Promise<Pagina<Venta>> => c.pedirPagina('GET', `/turnos/${id}/ventas`, { consulta: { pagina } }),
  movimientos: (c: ClienteApi, id: string, pagina: number): Promise<Pagina<Movimiento>> =>
    c.pedirPagina('GET', `/turnos/${id}/movimientos`, { consulta: { pagina } }),
};
