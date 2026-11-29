/**
 * Carrito de venta: lógica pura (VENTA-01.2, VENTA-01.3, VENTA-08).
 * Cada línea agrupa las unidades de un producto con el mismo precio cobrado:
 * a precio establecido (`rebaja: null`) o con una rebaja concreta.
 */
import { formatoCOP } from '@caja/shared/cop';
import { claveLineaVenta } from '@caja/shared/esquemas';
import { esRebajaValida } from '@caja/shared/rebajas';

export interface ItemCarrito {
  producto_id: string;
  nombre: string;
  /** Precio establecido del producto. */
  precio_lista: number;
  /** Precio unitario de rebaja, o null si se cobra el precio establecido. */
  rebaja: number | null;
  cantidad: number;
}

export interface ProductoParaCarrito {
  id: string;
  nombre: string;
  precio: number;
}

export type AccionCarrito =
  | { tipo: 'agregar'; producto: ProductoParaCarrito; rebaja?: number | null }
  | { tipo: 'fijarCantidad'; clave: string; cantidad: number }
  | { tipo: 'quitar'; clave: string }
  | { tipo: 'vaciar' }
  | { tipo: 'actualizarPrecios'; cambios: { producto_id: string; precio_actual: number }[] };

export const MAX_CANTIDAD = 999;
export const carritoInicial: ItemCarrito[] = [];

const acotar = (n: number) => (Number.isFinite(n) ? Math.min(MAX_CANTIDAD, Math.max(1, Math.trunc(n))) : 1);

/** Clave de línea: producto + precio cobrado ('p1:fijo', 'p1:3000'); la misma que usa la API. */
export const claveLinea = (i: Pick<ItemCarrito, 'producto_id' | 'rebaja'>) => claveLineaVenta(i);
export const precioCobrado = (i: Pick<ItemCarrito, 'precio_lista' | 'rebaja'>) => i.rebaja ?? i.precio_lista;
/** Una rebaja que dejó de estar en rango (p. ej., porque cambió el precio establecido). */
export const lineaInvalida = (i: Pick<ItemCarrito, 'precio_lista' | 'rebaja'>) => i.rebaja !== null && !esRebajaValida(i.precio_lista, i.rebaja);
export const hayLineasInvalidas = (items: readonly ItemCarrito[]) => items.some(lineaInvalida);
/** Nombre visible y accesible de la línea: "Arepa" o "Arepa (rebaja $ 4.000)". */
export const etiquetaLinea = (i: Pick<ItemCarrito, 'nombre' | 'rebaja'>) => (i.rebaja === null ? i.nombre : `${i.nombre} (rebaja ${formatoCOP(i.rebaja)})`);

export function reducirCarrito(items: ItemCarrito[], accion: AccionCarrito): ItemCarrito[] {
  switch (accion.tipo) {
    case 'agregar': {
      const { id, nombre, precio } = accion.producto;
      const rebaja = accion.rebaja ?? null;
      if (rebaja !== null && !esRebajaValida(precio, rebaja)) return items;
      const clave = claveLinea({ producto_id: id, rebaja });
      if (items.some((i) => claveLinea(i) === clave)) {
        return items.map((i) => (claveLinea(i) === clave ? { ...i, cantidad: acotar(i.cantidad + 1) } : i));
      }
      return [...items, { producto_id: id, nombre, precio_lista: precio, rebaja, cantidad: 1 }];
    }
    case 'fijarCantidad':
      return items.map((i) => (claveLinea(i) === accion.clave ? { ...i, cantidad: acotar(accion.cantidad) } : i));
    case 'quitar':
      return items.filter((i) => claveLinea(i) !== accion.clave);
    case 'vaciar':
      return [];
    case 'actualizarPrecios': {
      const precios = new Map(accion.cambios.map((c) => [c.producto_id, c.precio_actual]));
      return items.map((i) => (precios.has(i.producto_id) ? { ...i, precio_lista: precios.get(i.producto_id)! } : i));
    }
  }
}

export const totalCarrito = (items: readonly ItemCarrito[]) => items.reduce((s, i) => s + precioCobrado(i) * i.cantidad, 0);
export const unidadesCarrito = (items: readonly ItemCarrito[]) => items.reduce((s, i) => s + i.cantidad, 0);
/** Valor rebajado: Σ (precio establecido − precio cobrado) × cantidad. */
export const rebajadoCarrito = (items: readonly ItemCarrito[]) => items.reduce((s, i) => s + (i.precio_lista - precioCobrado(i)) * i.cantidad, 0);

/** Valida lo leído de localStorage: si algo no cuadra (incluido el formato anterior), se descarta todo. */
export function esCarritoValido(valor: unknown): valor is ItemCarrito[] {
  return (
    Array.isArray(valor) &&
    valor.every(
      (i) =>
        typeof i === 'object' &&
        i !== null &&
        typeof i.producto_id === 'string' &&
        typeof i.nombre === 'string' &&
        Number.isSafeInteger(i.precio_lista) &&
        (i.rebaja === null || Number.isSafeInteger(i.rebaja)) &&
        Number.isSafeInteger(i.cantidad) &&
        i.cantidad >= 1 &&
        i.cantidad <= MAX_CANTIDAD,
    )
  );
}
