import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Venta } from '@caja/shared/tipos';
import { montarConSesion } from '../../pruebas/montar';
import { json } from '../../pruebas/servidorFalso';
import { DetalleVenta } from './DetalleVenta';

const venta: Venta = {
  id: 'v7',
  numero: 7,
  turno_id: 't1',
  usuario_id: 'u1',
  creada_en: '2026-12-01T15:00:00Z',
  total: 13000,
  estado: 'activa',
  motivo_solicitud: null,
  solicitada_en: null,
  motivo_anulacion: null,
  motivo_rechazo: null,
};
const n = (s: string | null) => (s ?? '').replace(/\u00a0/g, ' ');

describe('DetalleVenta con rebajas (VENTA-08.8)', () => {
  it('marca las líneas rebajadas con el precio establecido tachado', async () => {
    montarConSesion(<DetalleVenta ventaId="v7" numero={7} alCerrar={() => {}} />, {
      rutas: {
        'GET /ventas/v7': () =>
          json({
            ...venta,
            items: [
              { id: 'i1', producto_id: 'p1', nombre_producto: 'Arepa', cantidad: 2, precio_lista: 5000, precio_unitario: 5000, subtotal: 10000 },
              { id: 'i2', producto_id: 'p1', nombre_producto: 'Arepa', cantidad: 1, precio_lista: 5000, precio_unitario: 3000, subtotal: 3000 },
            ],
          }),
      },
    });
    const lineas = within(await screen.findByRole('list', { name: 'Productos de la venta' })).getAllByRole('listitem');
    expect(lineas).toHaveLength(2);
    expect(within(lineas[0]!).queryByText('Rebaja')).not.toBeInTheDocument();
    expect(within(lineas[0]!).queryByRole('deletion')).not.toBeInTheDocument();
    expect(within(lineas[1]!).getByText('Rebaja')).toBeInTheDocument();
    expect(n(within(lineas[1]!).getByRole('deletion').textContent)).toBe('antes $ 5.000');
    expect(n(lineas[1]!.textContent)).toContain('1 × $ 3.000');
    expect(n(screen.getByTestId('total-detalle').textContent)).toBe('$ 13.000');
  });
});
