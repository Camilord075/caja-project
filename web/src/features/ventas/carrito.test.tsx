import { act, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { almacenMemoria } from '../../pruebas/servidorFalso';
import {
  carritoInicial,
  claveLinea,
  etiquetaLinea,
  hayLineasInvalidas,
  lineaInvalida,
  precioCobrado,
  reducirCarrito,
  totalCarrito,
  unidadesCarrito,
  type ItemCarrito,
} from './carrito';
import { CarritoProvider, useCarrito } from './CarritoProvider';

const empanada = { id: 'p1', nombre: 'Empanada', precio: 3500 };
const tinto = { id: 'p2', nombre: 'Tinto', precio: 1500 };

describe('reducirCarrito por líneas (VENTA-01.2, VENTA-01.3, VENTA-08.4)', () => {
  const agregar = (c: ItemCarrito[], producto: typeof empanada, rebaja?: number) => reducirCarrito(c, { tipo: 'agregar', producto, rebaja });

  it('tocar un producto suma 1 a su línea con precio establecido', () => {
    let c = agregar(carritoInicial, empanada);
    c = agregar(c, tinto);
    c = agregar(c, empanada);
    expect(c).toEqual([
      { producto_id: 'p1', nombre: 'Empanada', precio_lista: 3500, rebaja: null, cantidad: 2 },
      { producto_id: 'p2', nombre: 'Tinto', precio_lista: 1500, rebaja: null, cantidad: 1 },
    ]);
    expect(totalCarrito(c)).toBe(8500);
    expect(unidadesCarrito(c)).toBe(3);
  });

  it('la misma rebaja se suma; rebajas distintas y el precio establecido van en líneas separadas (VENTA-08.4)', () => {
    let c = agregar(carritoInicial, empanada);
    c = agregar(c, empanada, 3000);
    c = agregar(c, empanada, 3000);
    c = agregar(c, empanada, 2500);
    c = agregar(c, empanada);
    expect(c.map((i) => [claveLinea(i), i.cantidad])).toEqual([
      ['p1:fijo', 2],
      ['p1:3000', 2],
      ['p1:2500', 1],
    ]);
    expect(c.map(precioCobrado)).toEqual([3500, 3000, 2500]);
    expect(totalCarrito(c)).toBe(7000 + 6000 + 2500);
    expect(unidadesCarrito(c)).toBe(5);
  });

  it('una rebaja inválida no se agrega (VENTA-08.5)', () => {
    expect(agregar(carritoInicial, empanada, 2099)).toEqual([]);
    expect(agregar(carritoInicial, empanada, 3500)).toEqual([]);
  });

  it('la cantidad se fija por línea, entre 1 y 999 y solo enteros', () => {
    let c = agregar(carritoInicial, empanada);
    c = agregar(c, empanada, 3000);
    const fijar = (clave: string, cantidad: number) => reducirCarrito(c, { tipo: 'fijarCantidad', clave, cantidad });
    expect(fijar('p1:3000', 5).map((i) => i.cantidad)).toEqual([1, 5]);
    expect(fijar('p1:fijo', 0)[0]!.cantidad).toBe(1);
    expect(fijar('p1:fijo', 5000)[0]!.cantidad).toBe(999);
    expect(fijar('p1:fijo', 2.7)[0]!.cantidad).toBe(2);
    expect(fijar('p1:fijo', Number.NaN)[0]!.cantidad).toBe(1);
    let lleno = c;
    for (let i = 0; i < 1005; i++) lleno = agregar(lleno, empanada);
    expect(lleno[0]!.cantidad).toBe(999);
  });

  it('quitar actúa sobre una sola línea; vaciar borra todo', () => {
    let c = agregar(carritoInicial, empanada);
    c = agregar(c, empanada, 3000);
    c = agregar(c, tinto);
    expect(reducirCarrito(c, { tipo: 'quitar', clave: 'p1:3000' }).map(claveLinea)).toEqual(['p1:fijo', 'p2:fijo']);
    expect(reducirCarrito(c, { tipo: 'vaciar' })).toEqual([]);
  });

  it('actualizar precios conserva la rebaja y marca la que quedó fuera de rango (VENTA-04.5, VENTA-08.10)', () => {
    let c = agregar(carritoInicial, empanada);
    c = agregar(c, empanada, 3000);
    c = agregar(c, empanada, 2100);
    c = agregar(c, tinto);
    c = reducirCarrito(c, { tipo: 'actualizarPrecios', cambios: [{ producto_id: 'p1', precio_actual: 4000 }] });
    expect(c.map((i) => [i.precio_lista, i.rebaja])).toEqual([
      [4000, null],
      [4000, 3000],
      [4000, 2100],
      [1500, null],
    ]);
    expect(c.map((i) => lineaInvalida(i))).toEqual([false, false, true, false]);
    expect(hayLineasInvalidas(c)).toBe(true);
    expect(hayLineasInvalidas(reducirCarrito(c, { tipo: 'quitar', clave: 'p1:2100' }))).toBe(false);
  });

  it('si al bajar el precio una rebaja queda igual o mayor que el precio, la línea queda inválida', () => {
    let c = agregar(carritoInicial, empanada, 3000);
    c = reducirCarrito(c, { tipo: 'actualizarPrecios', cambios: [{ producto_id: 'p1', precio_actual: 3000 }] });
    expect(lineaInvalida(c[0]!)).toBe(true);
  });

  it('el total de un carrito vacío es 0', () => {
    expect(totalCarrito([])).toBe(0);
  });

  it('etiqueta de la línea: con rebaja lleva el precio cobrado', () => {
    const c = agregar(agregar(carritoInicial, empanada), empanada, 3000);
    expect(c.map(etiquetaLinea)).toEqual(['Empanada', 'Empanada (rebaja $\u00a03.000)']);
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
    expect(otra.result.current.items).toEqual([{ producto_id: 'p1', nombre: 'Empanada', precio_lista: 3500, rebaja: null, cantidad: 2 }]);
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

  it('descarta un carrito guardado con el formato anterior (sin precio_lista)', () => {
    const almacen = almacenMemoria({ 'carrito:u1': JSON.stringify([{ producto_id: 'p1', nombre: 'Empanada', precio: 3500, cantidad: 2 }]) });
    expect(renderHook(() => useCarrito(), { wrapper: envoltorio(almacen, 'u1') }).result.current.items).toEqual([]);
  });

  it('el proveedor agrega con rebaja y opera por clave de línea', () => {
    const almacen = almacenMemoria();
    const { result } = renderHook(() => useCarrito(), { wrapper: envoltorio(almacen, 'u1') });
    act(() => result.current.agregar(empanada));
    act(() => result.current.agregar(empanada, 3000));
    act(() => result.current.fijarCantidad('p1:3000', 3));
    expect(result.current.total).toBe(3500 + 9000);
    expect(result.current.unidades).toBe(4);
    act(() => result.current.quitar('p1:fijo'));
    expect(result.current.items.map(claveLinea)).toEqual(['p1:3000']);
    expect(result.current.hayInvalidas).toBe(false);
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

