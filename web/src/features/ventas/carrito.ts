/** Carrito de venta: lógica pura (VENTA-01.2, VENTA-01.3). */

export interface ItemCarrito {
  producto_id: string;
  nombre: string;
  precio: number;
  cantidad: number;
}

export interface ProductoParaCarrito {
  id: string;
  nombre: string;
  precio: number;
}

export type AccionCarrito =
  | { tipo: 'agregar'; producto: ProductoParaCarrito }
  | { tipo: 'fijarCantidad'; producto_id: string; cantidad: number }
  | { tipo: 'quitar'; producto_id: string }
  | { tipo: 'vaciar' }
  | { tipo: 'actualizarPrecios'; cambios: { producto_id: string; precio_actual: number }[] };

export const MAX_CANTIDAD = 999;
export const carritoInicial: ItemCarrito[] = [];

const acotar = (n: number) => (Number.isFinite(n) ? Math.min(MAX_CANTIDAD, Math.max(1, Math.trunc(n))) : 1);

export function reducirCarrito(items: ItemCarrito[], accion: AccionCarrito): ItemCarrito[] {
  switch (accion.tipo) {
    case 'agregar': {
      const { id, nombre, precio } = accion.producto;
      if (items.some((i) => i.producto_id === id)) {
        return items.map((i) => (i.producto_id === id ? { ...i, cantidad: acotar(i.cantidad + 1) } : i));
      }
      return [...items, { producto_id: id, nombre, precio, cantidad: 1 }];
    }
    case 'fijarCantidad':
      return items.map((i) => (i.producto_id === accion.producto_id ? { ...i, cantidad: acotar(accion.cantidad) } : i));
    case 'quitar':
      return items.filter((i) => i.producto_id !== accion.producto_id);
    case 'vaciar':
      return [];
    case 'actualizarPrecios': {
      const precios = new Map(accion.cambios.map((c) => [c.producto_id, c.precio_actual]));
      return items.map((i) => (precios.has(i.producto_id) ? { ...i, precio: precios.get(i.producto_id)! } : i));
    }
  }
}

export const totalCarrito = (items: readonly ItemCarrito[]) => items.reduce((s, i) => s + i.precio * i.cantidad, 0);
export const unidadesCarrito = (items: readonly ItemCarrito[]) => items.reduce((s, i) => s + i.cantidad, 0);

/** Valida lo leído de localStorage: si algo no cuadra, se descarta todo. */
export function esCarritoValido(valor: unknown): valor is ItemCarrito[] {
  return (
    Array.isArray(valor) &&
    valor.every(
      (i) =>
        typeof i === 'object' &&
        i !== null &&
        typeof i.producto_id === 'string' &&
        typeof i.nombre === 'string' &&
        Number.isSafeInteger(i.precio) &&
        Number.isSafeInteger(i.cantidad) &&
        i.cantidad >= 1 &&
        i.cantidad <= MAX_CANTIDAD,
    )
  );
}
