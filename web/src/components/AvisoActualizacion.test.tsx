import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { marcarCobro } from '../lib/cobroEnCurso';
import { AvisoActualizacion } from './AvisoActualizacion';

describe('AvisoActualizacion (NFR-02.3)', () => {
  it('avisa de la nueva versión y actualiza al tocar', async () => {
    const actualizar = vi.fn();
    render(<AvisoActualizacion necesitaActualizar alActualizar={actualizar} />);
    expect(screen.getByRole('status')).toHaveTextContent('Hay una nueva versión de la app.');
    await userEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
    expect(actualizar).toHaveBeenCalledOnce();
  });

  it('sin versión nueva no muestra nada', () => {
    render(<AvisoActualizacion necesitaActualizar={false} alActualizar={() => {}} />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('se oculta mientras hay un cobro abierto y reaparece al cerrarlo', () => {
    render(<AvisoActualizacion necesitaActualizar alActualizar={() => {}} />);
    act(() => marcarCobro(true));
    expect(screen.queryByRole('button', { name: 'Actualizar' })).not.toBeInTheDocument();
    act(() => marcarCobro(false));
    expect(screen.getByRole('button', { name: 'Actualizar' })).toBeInTheDocument();
  });
});
