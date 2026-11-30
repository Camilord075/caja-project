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

// ---------- Tope por existencias (INV-04) ----------
/** Unidades de un producto en el carrito, sumando todas sus líneas (precio establecido y rebajas). */
export const unidadesProducto = (items: readonly ItemCarrito[], producto_id: string) =>
  items.reduce((s, i) => (i.producto_id === producto_id ? s + i.cantidad : s), 0);

export interface Excedente {
  producto_id: string;
  nombre: string;
  disponible: number;
}

/** Productos cuyas unidades en el carrito superan sus existencias. Un producto fuera del mapa no se revisa. */
export function excedentes(items: readonly ItemCarrito[], existencias: ReadonlyMap<string, number>): Excedente[] {
  const vistos = new Set<string>();
  const lista: Excedente[] = [];
  for (const i of items) {
    if (vistos.has(i.producto_id)) continue;
    vistos.add(i.producto_id);
    const disponible = existencias.get(i.producto_id);
    if (disponible !== undefined && unidadesProducto(items, i.producto_id) > disponible) {
      lista.push({ producto_id: i.producto_id, nombre: i.nombre, disponible });
    }
  }
  return lista;
}

/** "Queda 1 unidad", "Quedan N unidades" o "No quedan unidades", de «X». */
export function textoQuedan(nombre: string, disponible: number): string {
  if (disponible <= 0) return `No quedan unidades de «${nombre}»`;
  return disponible === 1 ? `Queda 1 unidad de «${nombre}»` : `Quedan ${disponible} unidades de «${nombre}»`;
}

/** Aviso al intentar pasar del tope (INV-04.2). */
export function mensajeTope(nombre: string, disponible: number): string {
  return disponible <= 0 ? `${textoQuedan(nombre, disponible)}.` : `Solo ${textoQuedan(nombre, disponible).replace(/^Q/, 'q')}.`;
}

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
