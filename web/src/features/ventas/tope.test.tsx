import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Producto } from '@caja/shared/tipos';
import { llamadas, montarConSesion, turnoDePrueba } from '../../pruebas/montar';
import { almacenMemoria, error, json, type RutasFalsas } from '../../pruebas/servidorFalso';
import { excedentes, mensajeTope, unidadesProducto, type ItemCarrito } from './carrito';
import { CarritoProvider } from './CarritoProvider';
import { VentaPage } from './VentaPage';

const linea = (producto_id: string, cantidad: number, rebaja: number | null = null, nombre = producto_id): ItemCarrito => ({
  producto_id,
  nombre,
  precio_lista: 5000,
  rebaja,
  cantidad,
});

describe('tope por existencias: funciones puras (INV-04.1, INV-04.2)', () => {
  it('unidadesProducto suma todas las líneas del producto', () => {
    const items = [linea('p1', 2), linea('p1', 1, 4000), linea('p2', 5)];
    expect(unidadesProducto(items, 'p1')).toBe(3);
    expect(unidadesProducto(items, 'p3')).toBe(0);
  });

  it('excedentes lista los productos que superan sus existencias; los desconocidos no se revisan', () => {
    const items = [linea('p1', 2, null, 'Arepa'), linea('p1', 1, 4000, 'Arepa'), linea('p2', 1, null, 'Tinto'), linea('p3', 9)];
    const existencias = new Map([
      ['p1', 2],
      ['p2', 1],
    ]);
    expect(excedentes(items, existencias)).toEqual([{ producto_id: 'p1', nombre: 'Arepa', disponible: 2 }]);
  });

  it('mensajeTope en plural, singular y en 0', () => {
    expect(mensajeTope('Arepa', 3)).toBe('Solo quedan 3 unidades de «Arepa».');
    expect(mensajeTope('Arepa', 1)).toBe('Solo queda 1 unidad de «Arepa».');
    expect(mensajeTope('Arepa', 0)).toBe('No quedan unidades de «Arepa».');
  });
});

const productos: Producto[] = [
  { id: 'p1', nombre: 'Arepa', categoria: 'Comida', precio: 5000, activo: true, foto_url: null, existencias: 2, promocion: null },
  { id: 'p2', nombre: 'Tinto', categoria: 'Bebidas', precio: 1500, activo: true, foto_url: null, existencias: 0, promocion: null },
];

function montar(rutas: RutasFalsas = {}, lista: Producto[] = productos) {
  let actuales = lista;
  const app = montarConSesion(
    <CarritoProvider usuarioId="u1" almacen={almacenMemoria()}>
      <VentaPage />
    </CarritoProvider>,
    { turno: turnoDePrueba(), rutas: { 'GET /productos': () => json(actuales), ...rutas } },
  );
  return { ...app, cambiarProductos: (p: Producto[]) => (actuales = p) };
}

const alerta = () => screen.getByRole('alert');
const carrito = () => within(screen.getByRole('region', { name: 'Carrito' }));

describe('VentaPage: no se pasa de las existencias (INV-04.2)', () => {
  it('tocar la tarjeta no pasa del tope y avisa', async () => {
    montar();
    const tarjeta = await screen.findByRole('button', { name: /^Agregar Arepa/ });
    await userEvent.click(tarjeta);
    await userEvent.click(tarjeta);
    await userEvent.click(tarjeta);
    expect(carrito().getByLabelText('Cantidad de Arepa')).toHaveValue('2');
    expect(await within(alerta()).findByText('Solo quedan 2 unidades de «Arepa».')).toBeInTheDocument();
  });

  it('un producto en 0 no se agrega', async () => {
    montar();
    await userEvent.click(await screen.findByRole('button', { name: /^Agregar Tinto/ }));
    expect(screen.getByText('El carrito está vacío.')).toBeInTheDocument();
    expect(await within(alerta()).findByText('No quedan unidades de «Tinto».')).toBeInTheDocument();
  });

  it('las tarjetas no muestran el número de existencias (P14)', async () => {
    montar();
    const tarjeta = await screen.findByRole('button', { name: /^Agregar Arepa/ });
    expect(tarjeta).not.toHaveTextContent(/quedan|existencias|2 unidades/i);
  });

  it('la rebaja revisa el tope antes de abrir el diálogo y cuenta las unidades a precio establecido', async () => {
    montar();
    const tarjeta = await screen.findByRole('button', { name: /^Agregar Arepa/ });
    await userEvent.click(tarjeta);
    await userEvent.click(screen.getByRole('button', { name: 'Rebaja para Arepa' }));
    await userEvent.type(screen.getByLabelText('Precio de rebaja'), '4000{Enter}');
    expect(carrito().getByLabelText('Cantidad de Arepa (rebaja $ 4.000)')).toHaveValue('1');

    await userEvent.click(screen.getByRole('button', { name: 'Rebaja para Arepa' }));
    expect(screen.queryByRole('dialog', { name: 'Rebaja' })).not.toBeInTheDocument();
    expect(await within(alerta()).findByText('Solo quedan 2 unidades de «Arepa».')).toBeInTheDocument();
  });

  it('"+" y escribir la cantidad tampoco pasan del tope; bajar siempre se puede', async () => {
    montar();
    await userEvent.click(await screen.findByRole('button', { name: /^Agregar Arepa/ }));
    await userEvent.click(carrito().getByRole('button', { name: 'Agregar uno de Arepa' }));
    await userEvent.click(carrito().getByRole('button', { name: 'Agregar uno de Arepa' }));
    expect(carrito().getByLabelText('Cantidad de Arepa')).toHaveValue('2');

    const campo = carrito().getByLabelText('Cantidad de Arepa');
    await userEvent.clear(campo);
    await userEvent.type(campo, '9');
    expect(campo).toHaveValue('2');
    expect((await within(alerta()).findAllByText('Solo quedan 2 unidades de «Arepa».')).length).toBeGreaterThanOrEqual(1);

    await userEvent.click(carrito().getByRole('button', { name: 'Quitar uno de Arepa' }));
    expect(campo).toHaveValue('1');
  });
});

describe('Cobro con STOCK_INSUFICIENTE (INV-04.4, INV-04.5)', () => {
  const stock = () =>
    error('STOCK_INSUFICIENTE', 'No hay suficientes unidades de «Arepa». Quedan 1.', 409, {
      productos: [{ producto_id: 'p1', nombre: 'Arepa', disponible: 1, pedido: 2 }],
      nombre: 'Arepa',
      disponible: 1,
    });

  it('avisa, refresca las existencias, conserva el carrito, marca la línea y bloquea Cobrar', async () => {
    const app = montar({ 'POST /ventas': stock });
    const tarjeta = await screen.findByRole('button', { name: /^Agregar Arepa/ });
    await userEvent.click(tarjeta);
    await userEvent.click(tarjeta);
    await userEvent.click(screen.getByRole('button', { name: 'Cobrar' }));
    app.cambiarProductos([{ ...productos[0]!, existencias: 1 }, productos[1]!]);
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Cobrar' })).getByRole('button', { name: 'Confirmar cobro' }));

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Cobrar' })).not.toBeInTheDocument());
    expect(await screen.findByText('No hay suficientes unidades de «Arepa». Quedan 1.')).toBeInTheDocument();
    expect(carrito().getByLabelText('Cantidad de Arepa')).toHaveValue('2');
    expect(await carrito().findByText('Queda 1 unidad de «Arepa». Ajusta la cantidad.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cobrar' })).toBeDisabled();
    expect(llamadas(app.fetch, 'GET /productos').length).toBeGreaterThanOrEqual(2);

    await userEvent.click(carrito().getByRole('button', { name: 'Quitar uno de Arepa' }));
    expect(carrito().queryByText(/Ajusta la cantidad/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cobrar' })).toBeEnabled();
  });

  it('una venta exitosa refresca las existencias', async () => {
    const app = montar({ 'POST /ventas': () => json({ venta_id: 'v1', numero: 1, total: 5000, repetida: false }, 201) });
    await userEvent.click(await screen.findByRole('button', { name: /^Agregar Arepa/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Cobrar' }));
    const antes = llamadas(app.fetch, 'GET /productos').length;
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Cobrar' })).getByRole('button', { name: 'Confirmar cobro' }));
    await waitFor(() => expect(llamadas(app.fetch, 'GET /productos').length).toBeGreaterThan(antes));
  });
});
