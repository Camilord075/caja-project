import { act, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { almacenMemoria } from '../../pruebas/servidorFalso';
import { carritoInicial, reducirCarrito, totalCarrito, unidadesCarrito } from './carrito';
import { CarritoProvider, useCarrito } from './CarritoProvider';

const empanada = { id: 'p1', nombre: 'Empanada', precio: 3500 };
const tinto = { id: 'p2', nombre: 'Tinto', precio: 1500 };

describe('reducirCarrito (VENTA-01.2, VENTA-01.3)', () => {
  it('agregar suma 1 si el producto ya está', () => {
    let c = reducirCarrito(carritoInicial, { tipo: 'agregar', producto: empanada });
    c = reducirCarrito(c, { tipo: 'agregar', producto: tinto });
    c = reducirCarrito(c, { tipo: 'agregar', producto: empanada });
    expect(c).toEqual([
      { producto_id: 'p1', nombre: 'Empanada', precio: 3500, cantidad: 2 },
      { producto_id: 'p2', nombre: 'Tinto', precio: 1500, cantidad: 1 },
    ]);
    expect(totalCarrito(c)).toBe(8500);
    expect(unidadesCarrito(c)).toBe(3);
  });

  it('la cantidad queda entre 1 y 999 y solo acepta enteros', () => {
    const c = reducirCarrito(carritoInicial, { tipo: 'agregar', producto: empanada });
    expect(reducirCarrito(c, { tipo: 'fijarCantidad', producto_id: 'p1', cantidad: 5 })[0]!.cantidad).toBe(5);
    expect(reducirCarrito(c, { tipo: 'fijarCantidad', producto_id: 'p1', cantidad: 0 })[0]!.cantidad).toBe(1);
    expect(reducirCarrito(c, { tipo: 'fijarCantidad', producto_id: 'p1', cantidad: 5000 })[0]!.cantidad).toBe(999);
    expect(reducirCarrito(c, { tipo: 'fijarCantidad', producto_id: 'p1', cantidad: 2.7 })[0]!.cantidad).toBe(2);
    expect(reducirCarrito(c, { tipo: 'fijarCantidad', producto_id: 'p1', cantidad: Number.NaN })[0]!.cantidad).toBe(1);
    let lleno = c;
    for (let i = 0; i < 1005; i++) lleno = reducirCarrito(lleno, { tipo: 'agregar', producto: empanada });
    expect(lleno[0]!.cantidad).toBe(999);
  });

  it('quitar y vaciar', () => {
    let c = reducirCarrito(carritoInicial, { tipo: 'agregar', producto: empanada });
    c = reducirCarrito(c, { tipo: 'agregar', producto: tinto });
    expect(reducirCarrito(c, { tipo: 'quitar', producto_id: 'p1' }).map((i) => i.producto_id)).toEqual(['p2']);
    expect(reducirCarrito(c, { tipo: 'vaciar' })).toEqual([]);
  });

  it('actualiza los precios que cambiaron en el servidor (VENTA-04.5)', () => {
    let c = reducirCarrito(carritoInicial, { tipo: 'agregar', producto: empanada });
    c = reducirCarrito(c, { tipo: 'agregar', producto: tinto });
    c = reducirCarrito(c, { tipo: 'actualizarPrecios', cambios: [{ producto_id: 'p1', precio_actual: 4000 }] });
    expect(c.map((i) => i.precio)).toEqual([4000, 1500]);
  });

  it('el total de un carrito vacío es 0', () => {
    expect(totalCarrito([])).toBe(0);
  });
});

describe('CarritoProvider: persistencia por usuario (AUTH-06.2)', () => {
  const envoltorio = (almacen: ReturnType<typeof almacenMemoria>, usuario: string) =>
    function Envoltorio({ children }: { children: ReactNode }) {
      return (
        <CarritoProvider usuarioId={usuario} almacen={almacen}>
          {children}
        </CarritoProvider>
      );
    };

  it('guarda el carrito y lo recupera al volver a montar con el mismo usuario', () => {
    const almacen = almacenMemoria();
    const { result, unmount } = renderHook(() => useCarrito(), { wrapper: envoltorio(almacen, 'u1') });
    act(() => result.current.agregar(empanada));
    act(() => result.current.agregar(empanada));
    expect(result.current.total).toBe(7000);
    unmount();
    const otra = renderHook(() => useCarrito(), { wrapper: envoltorio(almacen, 'u1') });
    expect(otra.result.current.items).toEqual([{ producto_id: 'p1', nombre: 'Empanada', precio: 3500, cantidad: 2 }]);
  });

  it('otro usuario en el mismo dispositivo empieza con el carrito vacío', () => {
    const almacen = almacenMemoria();
    const a = renderHook(() => useCarrito(), { wrapper: envoltorio(almacen, 'u1') });
    act(() => a.result.current.agregar(tinto));
    a.unmount();
    const b = renderHook(() => useCarrito(), { wrapper: envoltorio(almacen, 'u2') });
    expect(b.result.current.items).toEqual([]);
  });

  it('ignora datos guardados dañados', () => {
    const almacen = almacenMemoria({ 'carrito:u1': '[{"producto_id":1}]', 'carrito:u2': '{malo' });
    expect(renderHook(() => useCarrito(), { wrapper: envoltorio(almacen, 'u1') }).result.current.items).toEqual([]);
    expect(renderHook(() => useCarrito(), { wrapper: envoltorio(almacen, 'u2') }).result.current.items).toEqual([]);
  });

  it('vaciar borra lo guardado', () => {
    const almacen = almacenMemoria();
    const { result } = renderHook(() => useCarrito(), { wrapper: envoltorio(almacen, 'u1') });
    act(() => result.current.agregar(tinto));
    act(() => result.current.vaciar());
    expect(JSON.parse(almacen.datos.get('carrito:u1') ?? '[]')).toEqual([]);
  });

  it('useCarrito fuera del proveedor da un error claro', () => {
    function Suelto() {
      useCarrito();
      return null;
    }
    expect(() => render(<Suelto />)).toThrow(/CarritoProvider/);
    expect(screen.queryByText('x')).toBeNull();
  });
});

