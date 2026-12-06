import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Producto } from '@caja/shared/tipos';
import { esperarTitulo, llamadas, montarConSesion, turnoDePrueba } from '../../pruebas/montar';
import { almacenMemoria, json } from '../../pruebas/servidorFalso';
import { CarritoProvider } from './CarritoProvider';
import { tamanoPrecio } from './CuadriculaProductos';
import { VentaPage } from './VentaPage';

const productos: Producto[] = [
  { id: 'p1', nombre: 'Empanada de carne', categoria: 'Comida', precio: 3500, activo: true, foto_url: null, existencias: 999, promocion: null },
  { id: 'p2', nombre: 'Jugo de limón', categoria: 'Bebidas', precio: 4000, activo: true, foto_url: null, existencias: 999, promocion: null },
  { id: 'p3', nombre: 'Tinto', categoria: 'Bebidas', precio: 1500, activo: true, foto_url: null, existencias: 999, promocion: null },
];

function montar() {
  return montarConSesion(
    <CarritoProvider usuarioId="u1" almacen={almacenMemoria()}>
      <VentaPage />
    </CarritoProvider>,
    { turno: turnoDePrueba(), rutas: { 'GET /productos': () => json(productos) } },
  );
}

const tarjetas = () =>
  within(screen.getByRole('region', { name: 'Productos' }))
    .getAllByRole('button', { name: /^Agregar / })
    .map((b) => b.getAttribute('aria-label')?.replace(/\u00a0/g, ' '));
const n = (t: string | null) => (t ?? '').replace(/\u00a0/g, ' ');

describe('VentaPage: precio de rebaja (VENTA-08)', () => {
  it('cada tarjeta ofrece la rebaja con un botón táctil', async () => {
    montar();
    const rebaja = await screen.findByRole('button', { name: 'Rebaja para Empanada de carne' });
    expect(rebaja.className).toMatch(/min-h-11/);
    expect(within(screen.getByRole('region', { name: 'Productos' })).getAllByRole('button', { name: /^Rebaja para / })).toHaveLength(3);
  });

  it('agrega una unidad con rebaja en su propia línea y la tarjeta cuenta todas las unidades', async () => {
    montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Rebaja para Empanada de carne' }));
    const dialogo = screen.getByRole('dialog', { name: 'Rebaja' });
    await userEvent.type(within(dialogo).getByLabelText('Precio de rebaja'), '3000{Enter}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const carrito = screen.getByRole('region', { name: 'Carrito' });
    expect(within(carrito).getByLabelText('Cantidad de Empanada de carne (rebaja $ 3.000)')).toHaveValue('1');
    expect(screen.getByTestId('total-venta')).toHaveTextContent('3.000');

    const tarjeta = screen.getByRole('button', { name: /^Agregar Empanada de carne/ });
    await userEvent.click(tarjeta);
    expect(within(carrito).getByLabelText('Cantidad de Empanada de carne')).toHaveValue('1');
    expect(n(screen.getByTestId('total-venta').textContent)).toMatch('6.500');
    expect(within(tarjeta).getByText('2')).toBeInTheDocument();

    // La misma rebaja otra vez se suma a su línea
    await userEvent.click(screen.getByRole('button', { name: 'Rebaja para Empanada de carne' }));
    await userEvent.type(screen.getByLabelText('Precio de rebaja'), '3000{Enter}');
    expect(within(carrito).getByLabelText('Cantidad de Empanada de carne (rebaja $ 3.000)')).toHaveValue('2');
    expect(within(tarjeta).getByText('3')).toBeInTheDocument();
  });

  it('la línea rebajada lleva insignia y el precio establecido tachado (VENTA-08.8)', async () => {
    montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Rebaja para Empanada de carne' }));
    await userEvent.type(screen.getByLabelText('Precio de rebaja'), '3000{Enter}');
    const linea = within(screen.getByRole('region', { name: 'Carrito' })).getByRole('listitem');
    expect(within(linea).getByText('Rebaja')).toBeInTheDocument();
    expect(n(within(linea).getByRole('deletion').textContent)).toBe('antes $ 3.500');
    expect(within(linea).getByRole('button', { name: 'Quitar Empanada de carne (rebaja $\u00a03.000)' })).toBeInTheDocument();
  });

  it('una línea con rebaja fuera de rango muestra el error y bloquea Cobrar (VENTA-08.10)', async () => {
    const almacen = almacenMemoria({
      'carrito:u1': JSON.stringify([{ producto_id: 'p1', nombre: 'Empanada de carne', precio_lista: 3500, rebaja: 2000, cantidad: 1 }]),
    });
    montarConSesion(
      <CarritoProvider usuarioId="u1" almacen={almacen}>
        <VentaPage />
      </CarritoProvider>,
      { turno: turnoDePrueba(), rutas: { 'GET /productos': () => json(productos) } },
    );
    const linea = within(await screen.findByRole('region', { name: 'Carrito' })).getByRole('listitem');
    expect(within(linea).getByText(/rebaja ya no es válida/)).toBeInTheDocument();
    expect(n(within(linea).getByText(/rebaja ya no es válida/).textContent)).toBe('Esta rebaja ya no es válida: debe estar entre $ 2.100 y $ 3.499. Quítala y agrégala de nuevo.');
    expect(screen.getByRole('button', { name: 'Cobrar' })).toBeDisabled();
    await userEvent.click(within(linea).getByRole('button', { name: /^Quitar Empanada de carne/ }));
    await userEvent.click(screen.getByRole('button', { name: /^Agregar Tinto/ }));
    expect(screen.getByRole('button', { name: 'Cobrar' })).toBeEnabled();
  });

  it('cancelar la rebaja no agrega nada', async () => {
    montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Rebaja para Tinto' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('region', { name: 'Carrito' })).toHaveTextContent('El carrito está vacío.');
  });
});

describe('precio de la tarjeta (VENTA-01.1)', () => {
  const divisor = (css: string) => Number(/\/ ([\d.]+)\)/.exec(css)![1]);

  it('la letra baja cuando el precio tiene más caracteres', () => {
    expect(divisor(tamanoPrecio('$ 150.000'))).toBeGreaterThan(divisor(tamanoPrecio('$ 1.500')));
    expect(divisor(tamanoPrecio('$ 1.500.000'))).toBeGreaterThan(divisor(tamanoPrecio('$ 150.000')));
  });

  it('nunca pasa de 0,875 rem ni baja de 0,625 rem y depende del ancho de la tarjeta', () => {
    const css = tamanoPrecio('$ 1.500');
    expect(css).toMatch(/^max\(0\.625rem, min\(0\.875rem, calc\(\(100cqi - var\(--reserva-precio\)\)/);
  });

  it('la tarjeta aplica ese tamaño al precio', async () => {
    montar();
    const precio = within(await screen.findByRole('button', { name: /^Agregar Empanada de carne/ })).getByTestId('precio-tarjeta');
    expect(precio.parentElement!.style.getPropertyValue('--tam-precio')).toContain('cqi');
  });
});

describe('VentaPage (VENTA-01)', () => {
  it('muestra solo productos activos pidiéndolos sin todos=1', async () => {
    const { fetch } = montar();
    await esperarTitulo('Venta');
    await screen.findByRole('button', { name: /Agregar Empanada de carne/ });
    expect(llamadas(fetch, 'GET /productos')[0]!.url.searchParams.has('todos')).toBe(false);
    expect(tarjetas()).toHaveLength(3);
  });

  it('busca sin importar mayúsculas ni tildes', async () => {
    montar();
    await screen.findByRole('button', { name: /Agregar Empanada/ });
    await userEvent.type(screen.getByLabelText('Buscar producto'), 'LIMON');
    expect(tarjetas()).toEqual(['Agregar Jugo de limón, $ 4.000']);
  });

  it('filtra por categoría con botones', async () => {
    montar();
    await screen.findByRole('button', { name: /Agregar Empanada/ });
    await userEvent.click(screen.getByRole('button', { name: 'Bebidas' }));
    expect(screen.getByRole('button', { name: 'Bebidas' })).toHaveAttribute('aria-pressed', 'true');
    expect(tarjetas()).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Todas' }));
    expect(tarjetas()).toHaveLength(3);
  });

  it('tocar un producto lo agrega y tocarlo otra vez suma 1; el total se actualiza', async () => {
    montar();
    const empanada = await screen.findByRole('button', { name: /Agregar Empanada de carne/ });
    await userEvent.click(empanada);
    await userEvent.click(empanada);
    await userEvent.click(screen.getByRole('button', { name: /Agregar Tinto/ }));
    const carrito = screen.getByRole('region', { name: 'Carrito' });
    expect(within(carrito).getByLabelText('Cantidad de Empanada de carne')).toHaveValue('2');
    expect(screen.getByTestId('total-venta')).toHaveTextContent('8.500');
    expect(within(empanada).getByText('2')).toBeInTheDocument();
  });

  it('edita la cantidad, quita productos y vacía el carrito', async () => {
    montar();
    await userEvent.click(await screen.findByRole('button', { name: /Agregar Tinto/ }));
    const carrito = screen.getByRole('region', { name: 'Carrito' });
    await userEvent.click(within(carrito).getByRole('button', { name: 'Agregar uno de Tinto' }));
    expect(within(carrito).getByLabelText('Cantidad de Tinto')).toHaveValue('2');
    const cantidad = within(carrito).getByLabelText('Cantidad de Tinto');
    await userEvent.clear(cantidad);
    await userEvent.type(cantidad, '12');
    expect(screen.getByTestId('total-venta')).toHaveTextContent('18.000');
    await userEvent.click(within(carrito).getByRole('button', { name: 'Quitar Tinto' }));
    expect(within(carrito).getByText('El carrito está vacío.')).toBeInTheDocument();
  });

  it('Cobrar está deshabilitado con el carrito vacío (VENTA-01.5)', async () => {
    montar();
    await screen.findByRole('button', { name: /Agregar Tinto/ });
    expect(screen.getByRole('button', { name: /Cobrar/ })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: /Agregar Tinto/ }));
    expect(screen.getByRole('button', { name: /Cobrar/ })).toBeEnabled();
  });
});
