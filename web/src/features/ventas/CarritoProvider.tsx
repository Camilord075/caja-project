import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState, type ReactNode } from 'react';
import { almacenLocal, leerJson, type Almacen } from '../../lib/almacenamiento';
import {
  claveLinea,
  esCarritoValido,
  excedentes,
  mensajeTope,
  unidadesProducto,
  hayLineasInvalidas,
  rebajadoCarrito,
  reducirCarrito,
  totalCarrito,
  unidadesCarrito,
  type Excedente,
  type ItemCarrito,
  type ProductoParaCarrito,
} from './carrito';

/** Resultado de un cambio que puede chocar con el tope de existencias (INV-04.2). */
export type ResultadoTope = { ok: true } | { ok: false; mensaje: string };

interface ContextoCarrito {
  items: ItemCarrito[];
  total: number;
  unidades: number;
  /** Valor rebajado del carrito (VENTA-08.8). */
  rebajado: number;
  /** Hay líneas con una rebaja fuera de rango (VENTA-08.10) o productos que superan sus existencias (INV-04.5). */
  hayInvalidas: boolean;
  /** Productos que superan las existencias conocidas (INV-04.5). */
  excedentes: Excedente[];
  /** ¿Cabe una unidad más de este producto? No cambia el carrito (INV-04.2). */
  puedeAgregar(producto: ProductoParaCarrito): ResultadoTope;
  /** Agrega una unidad; con `rebaja`, a ese precio unitario (VENTA-08.2). No pasa del tope (INV-04.2). */
  agregar(producto: ProductoParaCarrito, rebaja?: number | null): ResultadoTope;
  /** `clave` = claveLinea(item). Subir no pasa del tope; bajar siempre se puede. */
  fijarCantidad(clave: string, cantidad: number): ResultadoTope;
  /** Existencias vigentes de los productos, desde la lista de productos de la venta. */
  actualizarExistencias(productos: readonly { id: string; existencias: number }[]): void;
  quitar(clave: string): void;
  vaciar(): void;
  actualizarPrecios(cambios: { producto_id: string; precio_actual: number }[]): void;
}

const Contexto = createContext<ContextoCarrito | null>(null);

/**
 * Carrito persistido por usuario en el dispositivo (carrito:<uid>), para no perderlo
 * si la sesión expira a mitad de una venta (AUTH-06.2).
 */
export function CarritoProvider({ usuarioId, almacen = almacenLocal, children }: { usuarioId: string; almacen?: Almacen; children: ReactNode }) {
  const clave = `carrito:${usuarioId}`;
  const [items, despachar] = useReducer(reducirCarrito, null, () => {
    const guardado = leerJson<unknown>(almacen, clave);
    return esCarritoValido(guardado) ? guardado : [];
  });

  // Existencias conocidas por producto; no se guardan en el dispositivo: siempre vienen de la API.
  const [existencias, setExistencias] = useState<ReadonlyMap<string, number>>(() => new Map());
  const actualizarExistencias = useCallback((productos: readonly { id: string; existencias: number }[]) => {
    setExistencias(new Map(productos.map((p) => [p.id, p.existencias])));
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
      hayInvalidas: hayLineasInvalidas(items) || sobrantes.length > 0,
      excedentes: sobrantes,
      puedeAgregar,
      agregar: (producto, rebaja) => {
        const r = puedeAgregar(producto);
        if (r.ok) despachar({ tipo: 'agregar', producto, rebaja });
        return r;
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
    };
  }, [items, existencias, actualizarExistencias]);

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useCarrito(): ContextoCarrito {
  const ctx = useContext(Contexto);
  if (!ctx) throw new Error('useCarrito debe usarse dentro de <CarritoProvider>');
  return ctx;
}
