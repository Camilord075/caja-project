import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DialogoRebaja } from './DialogoRebaja';

const empanada = { id: 'p1', nombre: 'Empanada', precio: 5000 };
const n = (t: string | null) => (t ?? '').replace(/\u00a0/g, ' ');

function montar(producto: { id: string; nombre: string; precio: number } | null = empanada) {
  const alAgregar = vi.fn();
  const alCerrar = vi.fn();
  render(<DialogoRebaja producto={producto} alAgregar={alAgregar} alCerrar={alCerrar} />);
  return { alAgregar, alCerrar };
}

describe('DialogoRebaja (VENTA-08.2, VENTA-08.5)', () => {
  it('muestra el producto, su precio y el rango permitido, con el foco en el precio de rebaja', () => {
    montar();
    const d = within(screen.getByRole('dialog', { name: 'Rebaja' }));
    expect(d.getByText('Empanada')).toBeInTheDocument();
    expect(n(d.getByTestId('precio-establecido').textContent)).toBe('$ 5.000');
    expect(n(d.getByText(/Entre/).textContent)).toBe('Entre $ 3.000 y $ 4.999 · rebaja máxima 40 %');
    expect(d.getByLabelText('Precio de rebaja')).toHaveFocus();
    expect(d.getByRole('button', { name: 'Agregar' })).toBeDisabled();
  });

  it('fuera de rango no deja agregar y lo dice', async () => {
    const { alAgregar } = montar();
    const d = within(screen.getByRole('dialog'));
    await userEvent.type(d.getByLabelText('Precio de rebaja'), '2999');
    expect(d.getByLabelText('Precio de rebaja')).toHaveAttribute('aria-invalid', 'true');
    expect(d.getByText('Fuera del rango permitido.')).toBeInTheDocument();
    expect(d.getByRole('button', { name: 'Agregar' })).toBeDisabled();
    await userEvent.keyboard('{Enter}');
    expect(alAgregar).not.toHaveBeenCalled();

    await userEvent.clear(d.getByLabelText('Precio de rebaja'));
    await userEvent.type(d.getByLabelText('Precio de rebaja'), '5000');
    expect(d.getByRole('button', { name: 'Agregar' })).toBeDisabled();
  });

  it('en rango muestra la rebaja y su porcentaje, y agrega con clic', async () => {
    const { alAgregar } = montar();
    const d = within(screen.getByRole('dialog'));
    await userEvent.type(d.getByLabelText('Precio de rebaja'), '4000');
    expect(n(d.getByTestId('rebaja-calculada').textContent)).toBe('Rebaja de $ 1.000 (20 %)');
    await userEvent.click(d.getByRole('button', { name: 'Agregar' }));
    expect(alAgregar).toHaveBeenCalledWith(4000);
  });

  it('el borde exacto del 40 % se acepta y se confirma con Enter', async () => {
    const { alAgregar } = montar();
    await userEvent.type(screen.getByLabelText('Precio de rebaja'), '3000{Enter}');
    expect(alAgregar).toHaveBeenCalledWith(3000);
  });

  it('el porcentaje lleva un decimal con coma', async () => {
    montar({ id: 'p2', nombre: 'Tinto', precio: 3000 });
    await userEvent.type(screen.getByLabelText('Precio de rebaja'), '2900');
    expect(n(screen.getByTestId('rebaja-calculada').textContent)).toBe('Rebaja de $ 100 (3,3 %)');
  });

  it('Cancelar cierra sin agregar', async () => {
    const { alAgregar, alCerrar } = montar();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(alCerrar).toHaveBeenCalled();
    expect(alAgregar).not.toHaveBeenCalled();
  });

  it('un producto de $1 no admite rebaja', () => {
    montar({ id: 'p3', nombre: 'Dulce', precio: 1 });
    expect(screen.getByText('Este producto no admite rebaja.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Agregar' })).toBeDisabled();
  });

  it('sin producto no se muestra', () => {
    montar(null);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
