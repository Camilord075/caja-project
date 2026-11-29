import { createContext, useContext, useEffect, useMemo, useReducer, type ReactNode } from 'react';
import { almacenLocal, leerJson, type Almacen } from '../../lib/almacenamiento';
import {
  esCarritoValido,
  hayLineasInvalidas,
  rebajadoCarrito,
  reducirCarrito,
  totalCarrito,
  unidadesCarrito,
  type ItemCarrito,
  type ProductoParaCarrito,
} from './carrito';

interface ContextoCarrito {
  items: ItemCarrito[];
  total: number;
  unidades: number;
  /** Valor rebajado del carrito (VENTA-08.8). */
  rebajado: number;
  /** Hay líneas con una rebaja que quedó fuera de rango (VENTA-08.10). */
  hayInvalidas: boolean;
  /** Agrega una unidad; con `rebaja`, a ese precio unitario (VENTA-08.2). */
  agregar(producto: ProductoParaCarrito, rebaja?: number | null): void;
  /** `clave` = claveLinea(item). */
  fijarCantidad(clave: string, cantidad: number): void;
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

  useEffect(() => {
    almacen.escribir(clave, JSON.stringify(items));
  }, [almacen, clave, items]);

  const valor = useMemo<ContextoCarrito>(
    () => ({
      items,
      total: totalCarrito(items),
      unidades: unidadesCarrito(items),
      rebajado: rebajadoCarrito(items),
      hayInvalidas: hayLineasInvalidas(items),
      agregar: (producto, rebaja) => despachar({ tipo: 'agregar', producto, rebaja }),
      fijarCantidad: (clave, cantidad) => despachar({ tipo: 'fijarCantidad', clave, cantidad }),
      quitar: (clave) => despachar({ tipo: 'quitar', clave }),
      vaciar: () => despachar({ tipo: 'vaciar' }),
      actualizarPrecios: (cambios) => despachar({ tipo: 'actualizarPrecios', cambios }),
    }),
    [items],
  );

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useCarrito(): ContextoCarrito {
  const ctx = useContext(Contexto);
  if (!ctx) throw new Error('useCarrito debe usarse dentro de <CarritoProvider>');
  return ctx;
}
