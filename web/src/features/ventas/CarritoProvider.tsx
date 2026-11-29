import { createContext, useContext, useEffect, useMemo, useReducer, type ReactNode } from 'react';
import { almacenLocal, leerJson, type Almacen } from '../../lib/almacenamiento';
import { esCarritoValido, reducirCarrito, totalCarrito, unidadesCarrito, type ItemCarrito, type ProductoParaCarrito } from './carrito';

interface ContextoCarrito {
  items: ItemCarrito[];
  total: number;
  unidades: number;
  agregar(producto: ProductoParaCarrito): void;
  fijarCantidad(producto_id: string, cantidad: number): void;
  quitar(producto_id: string): void;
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
      agregar: (producto) => despachar({ tipo: 'agregar', producto }),
      fijarCantidad: (producto_id, cantidad) => despachar({ tipo: 'fijarCantidad', producto_id, cantidad }),
      quitar: (producto_id) => despachar({ tipo: 'quitar', producto_id }),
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
