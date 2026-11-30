import type { DatosAjuste, EntradaNueva } from '@caja/shared/esquemas';
import type { Pagina } from '@caja/shared/tipos';
import type { ClienteApi } from '../../lib/api';

export type TipoMovimientoInventario = 'entrada' | 'ajuste' | 'venta' | 'anulacion';

/** Fila del historial de un producto (INV-03.4), como la devuelve GET /inventario/movimientos. */
export interface MovimientoInventario {
  id: number;
  tipo: TipoMovimientoInventario;
  cantidad: number;
  existencias_despues: number;
  nota: string | null;
  creado_en: string;
  usuario: string;
  venta_numero: number | null;
}

export interface RespuestaInventario {
  producto_id: string;
  existencias: number;
}

export const TAMANO_HISTORIAL = 50;

export const clavesInventario = {
  /** Bajo 'productos' para que invalidar los productos también refresque esta lista. */
  lista: (todos: boolean) => ['productos', 'inventario', todos] as const,
  historial: (productoId: string) => ['inventario', productoId] as const,
  pagina: (productoId: string, pagina: number) => ['inventario', productoId, pagina] as const,
};

export const apiInventario = {
  entrada: (c: ClienteApi, d: EntradaNueva) => c.pedir<RespuestaInventario>('POST', '/inventario/entradas', { cuerpo: d }),
  ajuste: (c: ClienteApi, d: DatosAjuste) => c.pedir<RespuestaInventario>('POST', '/inventario/ajustes', { cuerpo: d }),
  movimientos: (c: ClienteApi, productoId: string, pagina: number): Promise<Pagina<MovimientoInventario>> =>
    c.pedirPagina('GET', '/inventario/movimientos', { consulta: { producto_id: productoId, pagina } }),
};

/** Cantidad con signo tipográfico: "+2", "−3". */
export const conSigno = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');
