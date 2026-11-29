import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Venta } from '@caja/shared/tipos';
import { esperarTitulo, montarConSesion, turnoDePrueba } from '../../pruebas/montar';
import { json, perfilDePrueba } from '../../pruebas/servidorFalso';
import { MiTurnoPage } from './MiTurnoPage';

const turno = turnoDePrueba({ id: 't1', base: 50000 });
const venta = (numero: number, total: number, estado: Venta['estado'] = 'activa'): Venta => ({
  id: `v${numero}`,
  numero,
  turno_id: 't1',
  usuario_id: 'u1',
  creada_en: '2026-12-01T15:00:00Z',
  total,
  estado,
  motivo_solicitud: null,
  solicitada_en: null,
  motivo_anulacion: null,
  motivo_rechazo: null,
});

function montar(perfil = perfilDePrueba(), resumen: object = { vista: 'limitada', id: 't1', estado: 'abierto', abierto_en: turno.abierto_en, base: 50000, num_ventas: 2, total_general: 18500 }) {
  return montarConSesion(<MiTurnoPage />, {
    perfil,
    turno,
    otras: { '/turno/cerrar': <h1>Cerrar turno</h1> },
    rutas: {
      'GET /turnos/t1/resumen': () => json(resumen),
      'GET /turnos/t1/ventas': () => json([venta(12, 8500), venta(11, 10000, 'anulacion_solicitada')], 200, { 'X-Total-Count': '2' }),
      'GET /turnos/t1/movimientos': () =>
        json(
          [
            { id: 'm1', turno_id: 't1', tipo: 'egreso', concepto: 'Hielo', monto: 3000, metodo: 'efectivo', soporte_path: 'u1/r.webp', estado: 'pendiente', registrado_por: 'u1', revisado_por: null, revisado_en: null, motivo_rechazo: null, venta_devuelta_id: null, creado_en: '2026-12-01T16:00:00Z' },
            { id: 'm2', turno_id: 't1', tipo: 'egreso', concepto: 'Bolsas', monto: 1500, metodo: 'efectivo', soporte_path: null, estado: 'rechazado', registrado_por: 'u1', revisado_por: 'a1', revisado_en: '2026-12-01T17:00:00Z', motivo_rechazo: 'Sin soporte', venta_devuelta_id: null, creado_en: '2026-12-01T16:30:00Z' },
          ],
          200,
          { 'X-Total-Count': '2' },
        ),
      'GET /ventas/v12': () =>
        json({ ...venta(12, 8500), items: [{ id: 'i1', producto_id: 'p1', nombre_producto: 'Empanada', cantidad: 2, precio_unitario: 3500, subtotal: 7000 }, { id: 'i2', producto_id: 'p2', nombre_producto: 'Tinto', cantidad: 1, precio_unitario: 1500, subtotal: 1500 }] }),
    },
  });
}

const n = (s: string | null) => (s ?? '').replace(/\u00a0/g, ' ');

describe('MiTurnoPage (REP-05.1, TURNO-03.1)', () => {
  it('muestra el total general y las ventas, sin esperado ni totales por método', async () => {
    montar();
    await esperarTitulo('Mi turno');
    expect(n((await screen.findByTestId('total-general')).textContent)).toBe('$ 18.500');
    expect(screen.getByText('2 ventas')).toBeInTheDocument();
    const lista = screen.getByRole('list', { name: 'Ventas del turno' });
    expect(within(lista).getAllByRole('listitem')).toHaveLength(2);
    expect(within(lista).getByText('Venta #12')).toBeInTheDocument();
    expect(within(lista).getByText('Anulación solicitada')).toBeInTheDocument();
    expect(screen.queryByText(/esperado/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/efectivo/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/datáfono|transferencia/i)).not.toBeInTheDocument();
  });

  it('un admin con turno propio tampoco ve el esperado en Mi turno', async () => {
    montar(perfilDePrueba({ rol: 'admin' }), {
      vista: 'completa', id: 't1', estado: 'abierto', base: 50000, esperado: 60000,
      ventas: { num: 2, total: 18500, anuladas_num: 0, anuladas_valor: 0 },
      por_metodo: { efectivo: 10000, datafono: 8500, transferencia: { total: 0, nequi: 0, daviplata: 0, bancolombia: 0, otro: 0 } },
    });
    expect(n((await screen.findByTestId('total-general')).textContent)).toBe('$ 18.500');
    expect(screen.queryByText(/esperado/i)).not.toBeInTheDocument();
    expect(screen.queryByText('$ 60.000'.replace(' ', '\u00a0'))).not.toBeInTheDocument();
  });

  it('abre el detalle de una venta con sus productos', async () => {
    montar();
    await userEvent.click(await screen.findByRole('button', { name: /Venta #12/ }));
    const dialogo = await screen.findByRole('dialog', { name: 'Venta #12' });
    expect(await within(dialogo).findByText('Empanada')).toBeInTheDocument();
    expect(within(dialogo).getByText('Tinto')).toBeInTheDocument();
    expect(n(within(dialogo).getByTestId('total-detalle').textContent)).toBe('$ 8.500');
  });

  it('lista los egresos con su estado, el motivo del rechazo y el recibo (REP-05.1)', async () => {
    montar();
    const lista = await screen.findByRole('list', { name: 'Movimientos del turno' });
    expect(within(lista).getByText('Egreso: Hielo')).toBeInTheDocument();
    expect(within(lista).getByText('Pendiente')).toBeInTheDocument();
    expect(within(lista).getByRole('button', { name: 'Ver recibo' })).toBeInTheDocument();
    expect(within(lista).getByText('Motivo del rechazo: Sin soporte')).toBeInTheDocument();
  });

  it('el botón Registrar egreso está siempre visible y abre el diálogo', async () => {
    montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Registrar egreso' }));
    expect(screen.getByRole('dialog', { name: 'Registrar movimiento' })).toBeInTheDocument();
  });

  it('tiene el acceso a cerrar el turno', async () => {
    montar();
    await userEvent.click(await screen.findByRole('link', { name: 'Cerrar turno' }));
    await esperarTitulo('Cerrar turno');
  });
});
