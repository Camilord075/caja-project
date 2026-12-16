import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState, type ReactNode } from 'react';
import type { Promocion } from '@caja/shared/promociones';
import { almacenLocal, leerJson, type Almacen } from '../../lib/almacenamiento';
import {
  claveLinea,
  esCarritoValido,
  excedentes,
  mensajeTope,
  unidadesProducto,
  hayLineasInvalidas,
  aumentadoCarrito,
  promocionadoCarrito,
  rebajadoCarrito,
  reducirCarrito,
  totalCarrito,
  unidadesAlAgregar,
  unidadesCarrito,
  type Excedente,
  type ItemCarrito,
  type ProductoParaCarrito,
} from './carrito';

/** Resultado de un cambio que puede chocar con el tope de existencias (INV-04.2). */
export type ResultadoTope = { ok: true; /** Se agregó menos de lo pedido (2x1 sin existencias suficientes). */ aviso?: string } | { ok: false; mensaje: string };

interface ContextoCarrito {
  items: ItemCarrito[];
  total: number;
  unidades: number;
  /** Valor rebajado del carrito (VENTA-08.8). */
  rebajado: number;
  /** Valor aumentado del carrito (VENTA-09.7). */
  aumentado: number;
  /** Descuento por promociones (PROMO-04.6). */
  promocionado: number;
  /** El superadmin permite cobrar por encima del precio establecido (VENTA-09.4). */
  permitirAumento: boolean;
  /** Hay líneas con un precio especial fuera de rango (VENTA-08.10, VENTA-09.8) o productos que superan sus existencias (INV-04.5). */
  hayInvalidas: boolean;
  /** Productos que superan las existencias conocidas (INV-04.5). */
  excedentes: Excedente[];
  /** ¿Cabe una unidad más de este producto? No cambia el carrito (INV-04.2). */
  puedeAgregar(producto: ProductoParaCarrito): ResultadoTope;
  /**
   * Agrega una unidad, o N en un "Lleva N, paga M" (PROMO-04.2); con `rebaja`, a ese precio unitario (VENTA-08.2).
   * No pasa del tope (INV-04.2): si no caben las N, agrega las que queden y devuelve un aviso.
   */
  agregar(producto: ProductoParaCarrito, rebaja?: number | null): ResultadoTope;
  /** `clave` = claveLinea(item). Subir no pasa del tope; bajar siempre se puede. */
  fijarCantidad(clave: string, cantidad: number): ResultadoTope;
  /** Existencias y promociones vigentes de los productos, desde la lista de productos de la venta. */
  actualizarExistencias(productos: readonly { id: string; existencias: number; promocion?: Promocion | null }[]): void;
  quitar(clave: string): void;
  vaciar(): void;
  actualizarPrecios(cambios: { producto_id: string; precio_actual: number }[]): void;
  /** PROMO-03.5: la promoción vigente de esos productos (también al refrescar la lista). */
  actualizarPromociones(cambios: { producto_id: string; promocion: Promocion | null }[]): void;
}

const Contexto = createContext<ContextoCarrito | null>(null);

/**
 * Carrito persistido por usuario en el dispositivo (carrito:<uid>), para no perderlo
 * si la sesión expira a mitad de una venta (AUTH-06.2).
 */
export function CarritoProvider({
  usuarioId,
  almacen = almacenLocal,
  permitirAumento = false,
  children,
}: {
  usuarioId: string;
  almacen?: Almacen;
  /** Ajuste global vigente (VENTA-09); apagado mientras no se conozca. */
  permitirAumento?: boolean;
  children: ReactNode;
}) {
  const clave = `carrito:${usuarioId}`;
  const [items, despachar] = useReducer(reducirCarrito, null, () => {
    const guardado = leerJson<unknown>(almacen, clave);
    return esCarritoValido(guardado) ? guardado : [];
  });

  // Existencias conocidas por producto; no se guardan en el dispositivo: siempre vienen de la API.
  const [existencias, setExistencias] = useState<ReadonlyMap<string, number>>(() => new Map());
  const actualizarExistencias = useCallback((productos: readonly { id: string; existencias: number; promocion?: Promocion | null }[]) => {
    setExistencias(new Map(productos.map((p) => [p.id, p.existencias])));
    despachar({ tipo: 'actualizarPromociones', cambios: productos.map((p) => ({ producto_id: p.id, promocion: p.promocion ?? null })) });
  }, []);

  useEffect(() => {
    almacen.escribir(clave, JSON.stringify(items));
  }, [almacen, clave, items]);

  const valor = useMemo<ContextoCarrito>(() => {
    const sobrantes = excedentes(items, existencias);
    // ¿Caben `nuevas` unidades del producto, contando las de sus otras líneas?
    const cabe = (producto_id: string, nombre: string, nuevas: number): ResultadoTope => {
      const disponible = existencias.get(producto_id);
      return disponible === undefined || nuevas <= disponible ? { ok: true } : { ok: false, mensaje: mensajeTope(nombre, disponible) };
    };
    const puedeAgregar = (p: ProductoParaCarrito) => cabe(p.id, p.nombre, unidadesProducto(items, p.id) + 1);
    return {
      items,
      total: totalCarrito(items),
      unidades: unidadesCarrito(items),
      rebajado: rebajadoCarrito(items),
      aumentado: aumentadoCarrito(items),
      promocionado: promocionadoCarrito(items),
      permitirAumento,
      hayInvalidas: hayLineasInvalidas(items, permitirAumento) || sobrantes.length > 0,
      excedentes: sobrantes,
      puedeAgregar,
      agregar: (producto, rebaja) => {
        const r = puedeAgregar(producto);
        if (!r.ok) return r;
        const pedidas = unidadesAlAgregar(producto, rebaja);
        const disponible = existencias.get(producto.id);
        const libres = disponible === undefined ? pedidas : disponible - unidadesProducto(items, producto.id);
        const cantidad = Math.min(pedidas, libres);
        despachar({ tipo: 'agregar', producto, rebaja, cantidad });
        return cantidad < pedidas
          ? { ok: true, aviso: `${mensajeTope(producto.nombre, libres).slice(0, -1)}: la promoción no se completa.` }
          : { ok: true };
      },
      fijarCantidad: (claveItem, cantidad) => {
        const item = items.find((i) => claveLinea(i) === claveItem);
        if (item && cantidad > item.cantidad) {
          const r = cabe(item.producto_id, item.nombre, unidadesProducto(items, item.producto_id) - item.cantidad + cantidad);
          if (!r.ok) return r;
        }
        despachar({ tipo: 'fijarCantidad', clave: claveItem, cantidad });
        return { ok: true };
      },
      actualizarExistencias,
      quitar: (claveItem) => despachar({ tipo: 'quitar', clave: claveItem }),
      vaciar: () => despachar({ tipo: 'vaciar' }),
      actualizarPrecios: (cambios) => despachar({ tipo: 'actualizarPrecios', cambios }),
      actualizarPromociones: (cambios) => despachar({ tipo: 'actualizarPromociones', cambios }),
    };
  }, [items, existencias, actualizarExistencias, permitirAumento]);

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useCarrito(): ContextoCarrito {
  const ctx = useContext(Contexto);
  if (!ctx) throw new Error('useCarrito debe usarse dentro de <CarritoProvider>');
  return ctx;
}
