/**
 * Carrito de venta: lógica pura (VENTA-01.2, VENTA-01.3, VENTA-08, VENTA-09).
 * Cada línea agrupa las unidades de un producto con el mismo precio cobrado:
 * a precio establecido (`rebaja: null`) o con un precio especial concreto, menor (rebaja) o mayor (aumento).
 */
import { formatoCOP } from '@caja/shared/cop';
import { claveLineaVenta } from '@caja/shared/esquemas';
import { esPrecioEspecialValido } from '@caja/shared/rebajas';
import { precioConPromocion, type Promocion, type PrecioPromocion } from '@caja/shared/promociones';

export interface ItemCarrito {
  producto_id: string;
  nombre: string;
  /** Precio establecido del producto. */
  precio_lista: number;
  /** Precio unitario especial (rebaja o aumento), o null si se cobra el precio establecido. */
  rebaja: number | null;
  cantidad: number;
  /** Promoción del producto (PROMO-03); solo en la línea a precio establecido. Ausente en carritos anteriores. */
  promocion?: Promocion | null;
}

export interface ProductoParaCarrito {
  id: string;
  nombre: string;
  precio: number;
  promocion?: Promocion | null;
}

export type AccionCarrito =
  | { tipo: 'agregar'; producto: ProductoParaCarrito; rebaja?: number | null; /** Unidades a sumar; por defecto unidadesAlAgregar. */ cantidad?: number }
  | { tipo: 'fijarCantidad'; clave: string; cantidad: number }
  | { tipo: 'quitar'; clave: string }
  | { tipo: 'vaciar' }
  | { tipo: 'actualizarPrecios'; cambios: { producto_id: string; precio_actual: number }[] }
  | { tipo: 'actualizarPromociones'; cambios: { producto_id: string; promocion: Promocion | null }[] };

export const MAX_CANTIDAD = 999;
export const carritoInicial: ItemCarrito[] = [];

const acotar = (n: number) => (Number.isFinite(n) ? Math.min(MAX_CANTIDAD, Math.max(1, Math.trunc(n))) : 1);

/** Clave de línea: producto + precio cobrado ('p1:fijo', 'p1:3000'); la misma que usa la API. */
export const claveLinea = (i: Pick<ItemCarrito, 'producto_id' | 'rebaja'>) => claveLineaVenta(i);
export const precioCobrado = (i: Pick<ItemCarrito, 'precio_lista' | 'rebaja'>) => i.rebaja ?? i.precio_lista;
/** ¿La línea lleva un precio mayor que el establecido (VENTA-09)? */
export const esAumento = (i: Pick<ItemCarrito, 'precio_lista' | 'rebaja'>) => i.rebaja !== null && i.rebaja > i.precio_lista;
/**
 * Un precio especial que dejó de estar en rango: cambió el precio establecido (VENTA-08.10)
 * o se apagó el ajuste que permite cobrar por encima (VENTA-09.8).
 */
export const lineaInvalida = (i: Pick<ItemCarrito, 'precio_lista' | 'rebaja'>, permitirAumento = false) =>
  i.rebaja !== null && !esPrecioEspecialValido(i.precio_lista, i.rebaja, permitirAumento);
export const hayLineasInvalidas = (items: readonly ItemCarrito[], permitirAumento = false) => items.some((i) => lineaInvalida(i, permitirAumento));
/** Nombre visible y accesible de la línea: "Arepa", "Arepa (rebaja $ 4.000)" o "Arepa (precio $ 6.000)". */
export const etiquetaLinea = (i: Pick<ItemCarrito, 'nombre' | 'precio_lista' | 'rebaja'>) =>
  i.rebaja === null ? i.nombre : `${i.nombre} (${esAumento(i) ? 'precio' : 'rebaja'} ${formatoCOP(i.rebaja)})`;

/** Unidades que suma un toque: N en un "Lleva N, paga M" activo sin rebaja; si no, 1 (PROMO-04.2, PROMO-04.3). */
export function unidadesAlAgregar(producto: Pick<ProductoParaCarrito, 'promocion'>, rebaja?: number | null): number {
  const promo = producto.promocion;
  return rebaja == null && promo?.activa && promo.tipo === 'lleva_paga' && promo.lleva ? promo.lleva : 1;
}

/** Precio con promoción de una línea a precio establecido con promoción activa; null en las demás. */
export function promocionDeLinea(i: ItemCarrito): PrecioPromocion | null {
  return i.rebaja === null && i.promocion?.activa ? precioConPromocion(i.precio_lista, i.promocion, i.cantidad) : null;
}

/** Lo que se cobra por la línea: con la combinación más barata si tiene promoción (PROMO-03.1). */
export const subtotalLinea = (i: ItemCarrito) => promocionDeLinea(i)?.total ?? precioCobrado(i) * i.cantidad;

export function reducirCarrito(items: ItemCarrito[], accion: AccionCarrito): ItemCarrito[] {
  switch (accion.tipo) {
    case 'agregar': {
      const { id, nombre, precio } = accion.producto;
      const rebaja = accion.rebaja ?? null;
      // Hasta el doble; si el aumento está permitido lo deciden el diálogo y lineaInvalida (VENTA-09.5).
      if (rebaja !== null && !esPrecioEspecialValido(precio, rebaja, true)) return items;
      const nuevas = accion.cantidad ?? unidadesAlAgregar(accion.producto, rebaja);
      if (nuevas < 1) return items;
      // La promoción solo va en la línea a precio establecido; se toma la vigente del producto.
      const promocion = rebaja === null && accion.producto.promocion ? { promocion: accion.producto.promocion } : {};
      const clave = claveLinea({ producto_id: id, rebaja });
      if (items.some((i) => claveLinea(i) === clave)) {
        return items.map((i) => (claveLinea(i) === clave ? { ...i, ...promocion, cantidad: acotar(i.cantidad + nuevas) } : i));
      }
      return [...items, { producto_id: id, nombre, precio_lista: precio, rebaja, cantidad: acotar(nuevas), ...promocion }];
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
    case 'actualizarPromociones': {
      const promos = new Map(accion.cambios.map((c) => [c.producto_id, c.promocion]));
      let cambio = false;
      const nuevos = items.map((i) => {
        if (i.rebaja !== null || !promos.has(i.producto_id)) return i;
        const promocion = promos.get(i.producto_id) ?? null;
        if (JSON.stringify(promocion) === JSON.stringify(i.promocion ?? null)) return i;
        cambio = true;
        return { ...i, promocion };
      });
      return cambio ? nuevos : items;
    }
  }
}

export const totalCarrito = (items: readonly ItemCarrito[]) => items.reduce((s, i) => s + subtotalLinea(i), 0);
export const unidadesCarrito = (items: readonly ItemCarrito[]) => items.reduce((s, i) => s + i.cantidad, 0);
/** Valor rebajado: Σ (precio establecido − precio cobrado) × cantidad de las líneas con rebaja. */
export const rebajadoCarrito = (items: readonly ItemCarrito[]) =>
  items.reduce((s, i) => s + Math.max(0, i.precio_lista - precioCobrado(i)) * i.cantidad, 0);
/** Valor aumentado: Σ (precio cobrado − precio establecido) × cantidad de las líneas con aumento (VENTA-09.7). */
export const aumentadoCarrito = (items: readonly ItemCarrito[]) =>
  items.reduce((s, i) => s + Math.max(0, precioCobrado(i) - i.precio_lista) * i.cantidad, 0);
/** Descuento por promociones: Σ (cantidad × precio establecido − subtotal) de las líneas con promoción (PROMO-04.6). */
export const promocionadoCarrito = (items: readonly ItemCarrito[]) =>
  items.reduce((s, i) => (i.rebaja === null ? s + i.precio_lista * i.cantidad - subtotalLinea(i) : s), 0);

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
        i.cantidad <= MAX_CANTIDAD &&
        (i.promocion === undefined || i.promocion === null || (typeof i.promocion === 'object' && typeof i.promocion.tipo === 'string')),
    )
  );
}
