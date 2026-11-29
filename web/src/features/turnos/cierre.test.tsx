import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { ResumenTurnoCompleto } from '@caja/shared/tipos';
import { esperarTitulo, llamadas, montarApp, turnoDePrueba } from '../../pruebas/montar';
import { json } from '../../pruebas/servidorFalso';
import { ResumenTurno } from './ResumenTurno';

const n = (s: string | null | undefined) => (s ?? '').replace(/\u00a0/g, ' ');

function resumen(extra: Partial<ResumenTurnoCompleto> = {}): ResumenTurnoCompleto {
  return {
    vista: 'completa',
    id: 't1',
    estado: 'cerrado',
    usuario: { id: 'u1', nombre: 'Carlos Cajero' },
    abierto_en: '2026-12-01T13:00:00Z',
    cerrado_en: '2026-12-01T23:00:00Z',
    base: 50000,
    ventas: { num: 3, total: 33000, anuladas_num: 1, anuladas_valor: 10000 },
    por_metodo: { efectivo: 15000, datafono: 10000, transferencia: { total: 8000, nequi: 8000, daviplata: 0, bancolombia: 0, otro: 0 } },
    ingresos_efectivo: 0,
    ingresos_otros: 0,
    egresos_efectivo: { aprobados: 3000, pendientes: 0, rechazados: 0 },
    egresos_otros: 0,
    esperado: 62000,
    contado: 61000,
    diferencia: -1000,
    pendientes: { egresos: 0, anulaciones: 0 },
    ...extra,
  };
}

describe('CerrarTurnoPage: cierre ciego (TURNO-03)', () => {
  it('solo pide el efectivo contado, confirma el monto y luego muestra el resumen', async () => {
    const turno = turnoDePrueba({ id: 't1' });
    let cerrar = () => {};
    const app = await montarApp('/turno/cerrar', {
      turno,
      rutas: {
        'POST /turnos/t1/cerrar': () => {
          cerrar(); // como en el servidor: el turno queda cerrado al procesar el cierre
          return json(resumen());
        },
        'GET /turnos/t1/resumen': () => json(resumen()),
      },
    });
    await esperarTitulo('Cerrar turno');
    expect(screen.queryByText(/esperado/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/62\.000/)).not.toBeInTheDocument();
    expect(llamadas(app.fetch, 'GET /turnos/t1/resumen')).toHaveLength(0);

    await userEvent.type(screen.getByLabelText('Efectivo contado'), '61000');
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar turno' }));
    const dialogo = screen.getByRole('dialog', { name: 'Confirmar cierre' });
    expect(n(dialogo.textContent)).toContain('¿Confirmas que contaste $ 61.000?');
    cerrar = () => app.fijarYo({ turno_actual: null });
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Sí, cerrar turno' }));

    await esperarTitulo('Resumen del turno');
    expect(app.router.state.location.pathname).toBe('/turnos/t1/resumen');
    expect(llamadas(app.fetch, 'POST /turnos/t1/cerrar')[0]!.cuerpo).toEqual({ contado: 61000 });
    expect(n(screen.getByTestId('diferencia').textContent)).toContain('-$ 1.000');
    expect(screen.getByText('Faltante')).toBeInTheDocument();
  });

  it('no deja cerrar sin escribir el contado', async () => {
    const app = await montarApp('/turno/cerrar', { turno: turnoDePrueba({ id: 't1' }) });
    await esperarTitulo('Cerrar turno');
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar turno' }));
    expect(screen.getByText('El monto debe ser un número entero válido.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(llamadas(app.fetch, 'POST /turnos/t1/cerrar')).toHaveLength(0);
  });
});

describe('ResumenTurno (TURNO-03.3, TURNO-06)', () => {
  it('muestra el cuadre del efectivo con la etiqueta en texto', () => {
    render(<ResumenTurno resumen={resumen()} />);
    const efectivo = screen.getByRole('region', { name: 'Efectivo' });
    expect(n(within(efectivo).getByTestId('esperado').textContent)).toContain('$ 62.000');
    expect(n(within(efectivo).getByTestId('contado').textContent)).toContain('$ 61.000');
    expect(within(efectivo).getByText('Faltante')).toBeInTheDocument();
  });

  it.each([
    [500, 'Sobrante'],
    [0, 'Cuadrado'],
  ])('diferencia %i → %s', (diferencia, etiqueta) => {
    render(<ResumenTurno resumen={resumen({ diferencia })} />);
    expect(screen.getByText(etiqueta)).toBeInTheDocument();
  });

  it('desglosa transferencias por subtipo y muestra datáfono para cruzar con banco y voucher', () => {
    render(<ResumenTurno resumen={resumen()} />);
    const otros = screen.getByRole('region', { name: 'Otros medios de pago' });
    expect(n(within(otros).getByText('Nequi').nextElementSibling?.textContent)).toBe('$ 8.000');
    expect(n(within(otros).getByText('Datáfono').nextElementSibling?.textContent)).toBe('$ 10.000');
    expect(within(otros).queryByText('Daviplata')).not.toBeInTheDocument();
  });

  it('avisa si el turno quedó pendiente de revisión (TURNO-05)', () => {
    render(<ResumenTurno resumen={resumen({ estado: 'cerrado_pendiente', pendientes: { egresos: 1, anulaciones: 1 } })} />);
    expect(screen.getByText(/pendiente de revisión/)).toHaveTextContent('1 egreso y 1 anulación');
  });
});
