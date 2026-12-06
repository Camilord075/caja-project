import type { DatosProducto, DatosPromocion } from '@caja/shared/esquemas';
import type { Promocion } from '@caja/shared/promociones';
import type { Producto } from '@caja/shared/tipos';
import type { ClienteApi } from '../../lib/api';

export const claves = {
  todos: ['productos'] as const,
  admin: ['productos', 'admin'] as const,
  venta: ['productos', 'venta'] as const,
  categorias: ['productos', 'categorias'] as const,
  uno: (id: string) => ['productos', 'uno', id] as const,
};

export type CambiosProducto = Partial<Omit<DatosProducto, 'id'>>;

export const apiProductos = {
  listar: (c: ClienteApi, todos = false) => c.pedir<Producto[]>('GET', '/productos', { consulta: { todos: todos ? 1 : undefined } }),
  categorias: (c: ClienteApi) => c.pedir<string[]>('GET', '/productos/categorias'),
  obtener: (c: ClienteApi, id: string) => c.pedir<Producto>('GET', `/productos/${id}`),
  crear: (c: ClienteApi, d: DatosProducto) => c.pedir<Producto>('POST', '/productos', { cuerpo: d }),
  actualizar: (c: ClienteApi, id: string, d: CambiosProducto) => c.pedir<Producto>('PATCH', `/productos/${id}`, { cuerpo: d }),
  subirFoto: (c: ClienteApi, id: string, foto: Blob) => c.pedir<Producto>('PUT', `/productos/${id}/foto`, { binario: foto }),
  quitarFoto: (c: ClienteApi, id: string) => c.pedir<Producto>('DELETE', `/productos/${id}/foto`),
  // PROMO-02
  guardarPromocion: (c: ClienteApi, id: string, d: DatosPromocion) => c.pedir<Promocion>('PUT', `/productos/${id}/promocion`, { cuerpo: d }),
  quitarPromocion: (c: ClienteApi, id: string) => c.pedir<void>('DELETE', `/productos/${id}/promocion`),
};
