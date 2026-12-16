import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { hoyBogota, sumarDias } from '../../lib/fechas';
import { esperarTitulo, llamadas, montarConSesion } from '../../pruebas/montar';
import { json, perfilDePrueba } from '../../pruebas/servidorFalso';
import { TableroPage } from './TableroPage';

const tablero = {
  ventas: { num: 3, total: 19000, ticket_promedio: 6333, anuladas_num: 1, anuladas_valor: 10000 },
  por_metodo: [
    { metodo: 'datafono', subtipo: null, total: 6000 },
    { metodo: 'efectivo', subtipo: null, total: 8000 },
    { metodo: 'transferencia', subtipo: 'nequi', total: 5000 },
  ],
  por_usuario: [{ usuario_id: 'u1', nombre: 'Carlos Cajero', num: 2, total: 11000 }],
  por_producto: [{ producto_id: 'p1', nombre: 'Empanada', cantidad: 3, total: 9000 }],
  egresos: { aprobados: { num: 1, valor: 2000 }, pendientes: { num: 1, valor: 500 }, rechazados: { num: 0, valor: 0 } },
  ingresos: { num: 1, valor: 10000 },
  rebajas: { unidades: 4, valor: 5000 },
  aumentos: { unidades: 1, valor: 2000 },
  promociones: { unidades: 0, valor: 0 },
};
const n = (s: string | null | undefined) => (s ?? '').replace(/\u00a0/g, ' ');

function montar() {
  return montarConSesion(<TableroPage />, { perfil: perfilDePrueba({ rol: 'admin' }), rutas: { 'GET /tablero': () => json(tablero) } });
}

describe('TableroPage (REP-02)', () => {
  it('por defecto pide el día de hoy en Bogotá y muestra los indicadores', async () => {
    const { fetch } = montar();
    await esperarTitulo('Tablero');
    expect(n((await screen.findByTestId('kpi-total')).textContent)).toContain('$ 19.000');
    expect(n(screen.getByTestId('kpi-ventas').textContent)).toContain('3');
    expect(n(screen.getByTestId('kpi-ticket').textContent)).toContain('$ 6.333');
    expect(n(screen.getByTestId('kpi-anuladas').textContent)).toContain('1');
    // REP-02.5: valor rebajado y unidades con rebaja
    expect(n(screen.getByTestId('kpi-rebajas').textContent)).toBe('Rebajas$ 5.0004 unidades');
    // REP-02.7: aumentos aparte de las rebajas
    expect(n(screen.getByTestId('kpi-aumentos').textContent)).toBe('Aumentos$ 2.0001 unidad');
    const consulta = llamadas(fetch, 'GET /tablero')[0]!.url.searchParams;
    expect(consulta.get('desde')).toBe(hoyBogota());
    expect(consulta.get('hasta')).toBe(hoyBogota());
  });

  it('muestra ventas por método, usuario y producto, egresos e ingresos', async () => {
    montar();
    const metodos = await screen.findByRole('table', { name: 'Ventas por método de pago' });
    expect(n(within(metodos).getByText('Transferencia · Nequi').closest('tr')?.textContent)).toContain('$ 5.000');
    expect(within(screen.getByRole('table', { name: 'Ventas por usuario' })).getByText('Carlos Cajero')).toBeInTheDocument();
    expect(n(within(screen.getByRole('table', { name: 'Ventas por producto' })).getByText('Empanada').closest('tr')?.textContent)).toContain('3');
    const egresos = screen.getByRole('table', { name: 'Egresos e ingresos' });
    expect(n(within(egresos).getByText('Egresos pendientes').closest('tr')?.textContent)).toContain('$ 500');
    expect(n(within(egresos).getByText('Ingresos').closest('tr')?.textContent)).toContain('$ 10.000');
  });

  it('los atajos cambian el rango consultado (REP-02.4)', async () => {
    const { fetch } = montar();
    await screen.findByTestId('kpi-total');
    await userEvent.click(screen.getByRole('button', { name: 'Últimos 7 días' }));
    expect(screen.getByRole('button', { name: 'Últimos 7 días' })).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => {
      const ultima = llamadas(fetch, 'GET /tablero').at(-1)!.url.searchParams;
      expect(ultima.get('desde')).toBe(sumarDias(hoyBogota(), -6));
    });
  });

  it('un rango inválido se explica sin consultar', async () => {
    const { fetch } = montar();
    await screen.findByTestId('kpi-total');
    const antes = llamadas(fetch, 'GET /tablero').length;
    const desde = screen.getByLabelText('Desde');
    await userEvent.clear(desde);
    await userEvent.type(desde, '2030-01-10');
    expect(screen.getByText('El rango de fechas no es válido (máximo 93 días).')).toBeInTheDocument();
    expect(llamadas(fetch, 'GET /tablero').length).toBe(antes);
  });
});
