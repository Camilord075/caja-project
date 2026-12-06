import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { PROMOS_DE_PRUEBA, type Promocion } from '@caja/shared/promociones';
import type { Producto } from '@caja/shared/tipos';
import { llamadas, montarConSesion, turnoDePrueba } from '../../pruebas/montar';
import { almacenMemoria, error, json, type RutasFalsas } from '../../pruebas/servidorFalso';
import {
  carritoInicial,
  esCarritoValido,
  promocionadoCarrito,
  reducirCarrito,
  subtotalLinea,
  totalCarrito,
  unidadesAlAgregar,
  type ItemCarrito,
} from './carrito';
import { CarritoProvider } from './CarritoProvider';
import { VentaPage } from './VentaPage';

// PROMO-03, PROMO-04 (design.md §18.6).
const pulseras: Promocion = PROMOS_DE_PRUEBA.pulseras;
const dosPorUno: Promocion = PROMOS_DE_PRUEBA.dosPorUno;
const n = (s: string | null | undefined) => (s ?? '').replace(/\u00a0/g, ' ');

const pulsera = { id: 'p1', nombre: 'Pulsera', precio: 15000, promocion: pulseras };
const gorra = { id: 'p2', nombre: 'Gorra', precio: 15000, promocion: dosPorUno };
const agua = { id: 'p3', nombre: 'Agua', precio: 1000, promocion: null };

describe('carrito con promociones: funciones puras', () => {
  const agregar = (c: ItemCarrito[], producto: typeof pulsera | typeof gorra | typeof agua, rebaja?: number, cantidad?: number) =>
    reducirCarrito(c, { tipo: 'agregar', producto, rebaja, cantidad });

  it('un 2x1 agrega 2 unidades; la escala, 1 (PROMO-04.2, PROMO-04.3)', () => {
    expect(unidadesAlAgregar(gorra)).toBe(2);
    expect(unidadesAlAgregar(pulsera)).toBe(1);
    expect(unidadesAlAgregar(agua)).toBe(1);
    expect(unidadesAlAgregar(gorra, 12000)).toBe(1);
    expect(unidadesAlAgregar({ ...gorra, promocion: { ...dosPorUno, activa: false } })).toBe(1);
    const c = agregar(agregar(carritoInicial, gorra), gorra);
    expect(c).toEqual([{ producto_id: 'p2', nombre: 'Gorra', precio_lista: 15000, rebaja: null, cantidad: 4, promocion: dosPorUno }]);
  });

  it('la escala se recalcula con cada unidad y al fijar la cantidad (PROMO-03.2, PROMO-04.4)', () => {
    let c = carritoInicial;
    const totales: number[] = [];
    for (let k = 0; k < 6; k++) {
      c = agregar(c, pulsera);
      totales.push(totalCarrito(c));
    }
    expect(totales).toEqual([15000, 28000, 38000, 53000, 66000, 76000]);
    c = reducirCarrito(c, { tipo: 'fijarCantidad', clave: 'p1:fijo', cantidad: 4 });
    expect(subtotalLinea(c[0]!)).toBe(53000);
    expect(promocionadoCarrito(c)).toBe(7000);
  });

  it('la rebaja va en su línea y no cuenta para la promoción (PROMO-03.3)', () => {
    let c = agregar(carritoInicial, pulsera);
    c = agregar(c, pulsera);
    c = agregar(c, pulsera, 12000);
    expect(c.map((i) => [i.rebaja, i.cantidad, subtotalLinea(i)])).toEqual([
      [null, 2, 28000],
      [12000, 1, 12000],
    ]);
    expect(c[1]!.promocion ?? null).toBeNull();
    expect(totalCarrito(c)).toBe(40000);
    expect(promocionadoCarrito(c)).toBe(2000);
  });

  it('agregar con una cantidad menor (tope) suma solo esas', () => {
    expect(agregar(carritoInicial, gorra, undefined, 1)[0]!.cantidad).toBe(1);
  });

  it('actualizarPromociones cambia la promoción de las líneas a precio establecido', () => {
    let c = agregar(carritoInicial, pulsera);
    c = agregar(c, pulsera);
    c = agregar(c, pulsera, 12000);
    const desactivada = { ...pulseras, activa: false };
    c = reducirCarrito(c, { tipo: 'actualizarPromociones', cambios: [{ producto_id: 'p1', promocion: desactivada }] });
    expect(c[0]!.promocion).toEqual(desactivada);
    expect(c[1]!.promocion ?? null).toBeNull();
    expect(totalCarrito(c)).toBe(42000);
    // Sin cambios reales devuelve el mismo arreglo (no reescribe el carrito guardado).
    expect(reducirCarrito(c, { tipo: 'actualizarPromociones', cambios: [{ producto_id: 'p1', promocion: desactivada }] })).toBe(c);
  });

  it('un carrito guardado antes de las promociones sigue siendo válido', () => {
    expect(esCarritoValido([{ producto_id: 'p1', nombre: 'X', precio_lista: 1000, rebaja: null, cantidad: 2 }])).toBe(true);
    expect(esCarritoValido([{ producto_id: 'p1', nombre: 'X', precio_lista: 1000, rebaja: null, cantidad: 2, promocion: pulseras }])).toBe(true);
    expect(esCarritoValido([{ producto_id: 'p1', nombre: 'X', precio_lista: 1000, rebaja: null, cantidad: 2, promocion: 'x' }])).toBe(false);
  });
});

const productos: Producto[] = [
  { id: 'p1', nombre: 'Pulsera', categoria: 'Accesorios', precio: 15000, activo: true, foto_url: null, existencias: 100, promocion: pulseras },
  { id: 'p2', nombre: 'Gorra', categoria: 'Accesorios', precio: 15000, activo: true, foto_url: null, existencias: 1, promocion: dosPorUno },
  { id: 'p3', nombre: 'Agua', categoria: 'Bebidas', precio: 1000, activo: true, foto_url: null, existencias: 100, promocion: null },
];

const ventaOk = (cuerpo: unknown) =>
  json({ venta_id: 'v1', numero: 7, total: (cuerpo as { pagos: { monto: number }[] }).pagos.reduce((s, p) => s + p.monto, 0), repetida: false }, 201);

function montar(rutas: RutasFalsas = {}, lista: Producto[] = productos) {
  return montarConSesion(
    <CarritoProvider usuarioId="u1" almacen={almacenMemoria()}>
      <VentaPage />
    </CarritoProvider>,
    { turno: turnoDePrueba(), rutas: { 'GET /productos': () => json(lista), 'POST /ventas': ventaOk, ...rutas } },
  );
}
const carrito = () => within(screen.getByRole('region', { name: 'Carrito' }));

describe('VentaPage con promociones (PROMO-04)', () => {
  it('la tarjeta muestra la etiqueta y la nombra (PROMO-04.1)', async () => {
    montar();
    const tarjeta = await screen.findByRole('button', { name: /^Agregar Pulsera/ });
    expect(n(tarjeta.getAttribute('aria-label'))).toBe('Agregar Pulsera, $ 15.000, promoción 3 por $ 38.000');
    expect(n(screen.getByRole('button', { name: /^Agregar Gorra/ }).getAttribute('aria-label'))).toBe('Agregar Gorra, $ 15.000, promoción 2x1');
    expect(n(screen.getByRole('button', { name: /^Agregar Agua/ }).getAttribute('aria-label'))).toBe('Agregar Agua, $ 1.000');
    expect(screen.getAllByTestId('etiqueta-promo').map((e) => n(e.textContent))).toEqual(['3 por $ 38.000', '2x1']);
  });

  it('la línea con promoción muestra insignia, total tachado y cómo se armó (PROMO-04.5)', async () => {
    montar();
    const tarjeta = await screen.findByRole('button', { name: /^Agregar Pulsera/ });
    await userEvent.click(tarjeta);
    expect(n(carrito().getByText(/^Lleva 2 por/).textContent)).toBe('Lleva 2 por $ 28.000');
    expect(carrito().queryByText('Promo')).not.toBeInTheDocument();
    for (let k = 0; k < 3; k++) await userEvent.click(tarjeta);
    expect(carrito().getByText('Promo')).toBeInTheDocument();
    expect(n(carrito().getByTestId('subtotal-linea').textContent)).toBe('$ 53.000');
    expect(n(carrito().getByRole('deletion').textContent)).toBe('antes $ 60.000');
    expect(n(carrito().getByTestId('armado').textContent)).toBe('3 por $ 38.000 + 1 × $ 15.000');
  });

  it('un 2x1 con 1 sola unidad en existencias agrega 1 y avisa (PROMO-04.2)', async () => {
    montar();
    await userEvent.click(await screen.findByRole('button', { name: /^Agregar Gorra/ }));
    expect(carrito().getByLabelText('Cantidad de Gorra')).toHaveValue('1');
    expect(await within(screen.getByRole('alert')).findByText('Solo queda 1 unidad de «Gorra»: la promoción no se completa.')).toBeInTheDocument();
  });

  it('el cobro muestra el descuento por promociones y envía el subtotal de cada línea (PROMO-04.6, PROMO-03.4)', async () => {
    const { fetch } = montar();
    const tarjeta = await screen.findByRole('button', { name: /^Agregar Pulsera/ });
    for (let k = 0; k < 4; k++) await userEvent.click(tarjeta);
    await userEvent.click(screen.getByRole('button', { name: /^Agregar Agua/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Cobrar' }));
    const d = within(screen.getByRole('dialog', { name: 'Cobrar' }));
    expect(n(d.getByTestId('total-cobro').textContent)).toBe('$ 54.000');
    expect(n(d.getByTestId('promocionado-cobro').textContent)).toBe('Promociones −$ 7.000');
    await userEvent.click(d.getByRole('button', { name: 'Confirmar cobro' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const [venta] = llamadas(fetch, 'POST /ventas');
    expect((venta!.cuerpo as { items: unknown[] }).items).toEqual([
      { producto_id: 'p1', cantidad: 4, precio: 15000, subtotal: 53000 },
      { producto_id: 'p3', cantidad: 1, precio: 1000, subtotal: 1000 },
    ]);
  });

  it('PROMOCION_CAMBIO actualiza la promoción, el total y deja el cobro abierto (PROMO-03.5)', async () => {
    montar({
      'POST /ventas': () =>
        error('PROMOCION_CAMBIO', 'La promoción de un producto cambió. Revisa el nuevo total.', 409, {
          cambios: [{ producto_id: 'p1', nombre: 'Pulsera', subtotal: 60000, promocion: { ...pulseras, activa: false } }],
        }),
    });
    const tarjeta = await screen.findByRole('button', { name: /^Agregar Pulsera/ });
    for (let k = 0; k < 4; k++) await userEvent.click(tarjeta);
    await userEvent.click(screen.getByRole('button', { name: 'Cobrar' }));
    const d = within(screen.getByRole('dialog', { name: 'Cobrar' }));
    await userEvent.click(d.getByRole('button', { name: 'Confirmar cobro' }));
    expect(await d.findByText(/La promoción de un producto cambió/)).toBeInTheDocument();
    await waitFor(() => expect(n(d.getByTestId('total-cobro').textContent)).toBe('$ 60.000'));
    expect(n(d.getByText(/Nuevo total/).textContent)).toContain('$ 60.000');
    expect(screen.getByRole('dialog', { name: 'Cobrar' })).toBeInTheDocument();
  });
});
