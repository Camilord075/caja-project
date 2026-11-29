import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Venta } from '@caja/shared/tipos';
import { esperarTitulo, llamadas, montarConSesion, turnoDePrueba } from '../../pruebas/montar';
import { error, json, type RutasFalsas } from '../../pruebas/servidorFalso';
import { MisSolicitudesPage } from '../turnos/MisSolicitudesPage';
import { MiTurnoPage } from '../turnos/MiTurnoPage';

const venta = (numero: number, extra: Partial<Venta> = {}): Venta => ({
  id: `v${numero}`,
  numero,
  turno_id: 't1',
  usuario_id: 'u1',
  creada_en: '2026-12-01T15:00:00Z',
  total: 8000,
  estado: 'activa',
  motivo_solicitud: null,
  solicitada_en: null,
  motivo_anulacion: null,
  motivo_rechazo: null,
  ...extra,
});

function montarMiTurno(rutas: RutasFalsas = {}) {
  return montarConSesion(<MiTurnoPage />, {
    turno: turnoDePrueba({ id: 't1' }),
    rutas: {
      'GET /turnos/t1/resumen': () => json({ vista: 'limitada', id: 't1', estado: 'abierto', base: 0, num_ventas: 2, total_general: 16000 }),
      'GET /turnos/t1/ventas': () => json([venta(12), venta(11, { estado: 'anulacion_solicitada', motivo_solicitud: 'Error' })], 200, { 'X-Total-Count': '2' }),
      'GET /turnos/t1/movimientos': () => json([], 200, { 'X-Total-Count': '0' }),
      ...rutas,
    },
  });
}

describe('solicitar anulación desde Mi turno (ANUL-02.1)', () => {
  it('cada venta activa tiene su botón; la que ya tiene solicitud no', async () => {
    montarMiTurno();
    const lista = await screen.findByRole('list', { name: 'Ventas del turno' });
    expect(within(lista).getByRole('button', { name: 'Solicitar anulación de la venta #12' })).toBeInTheDocument();
    expect(within(lista).queryByRole('button', { name: 'Solicitar anulación de la venta #11' })).not.toBeInTheDocument();
  });

  it('exige motivo y envía la solicitud', async () => {
    const { fetch } = montarMiTurno({ 'POST /ventas/v12/solicitar-anulacion': () => json(venta(12, { estado: 'anulacion_solicitada' })) });
    await userEvent.click(await screen.findByRole('button', { name: 'Solicitar anulación de la venta #12' }));
    const dialogo = screen.getByRole('dialog', { name: 'Solicitar anulación de la venta #12' });
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Enviar solicitud' }));
    expect(within(dialogo).getByText('Escribe un motivo de 3 a 200 caracteres.')).toBeInTheDocument();
    expect(llamadas(fetch, 'POST /ventas/v12/solicitar-anulacion')).toHaveLength(0);
    await userEvent.type(within(dialogo).getByLabelText('Motivo'), 'El cliente cambió de opinión');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Enviar solicitud' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(llamadas(fetch, 'POST /ventas/v12/solicitar-anulacion')[0]!.cuerpo).toEqual({ motivo: 'El cliente cambió de opinión' });
    expect(await screen.findByText('Solicitud enviada. Un administrador la revisará.')).toBeInTheDocument();
  });

  it('si el turno ya cerró, sugiere registrar una devolución (ANUL-03.1)', async () => {
    montarMiTurno({
      'POST /ventas/v12/solicitar-anulacion': () => error('TURNO_CERRADO', 'Ese turno ya está cerrado. Registra una devolución en tu turno actual.', 409),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Solicitar anulación de la venta #12' }));
    const dialogo = screen.getByRole('dialog', { name: 'Solicitar anulación de la venta #12' });
    await userEvent.type(within(dialogo).getByLabelText('Motivo'), 'Se devolvió');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Enviar solicitud' }));
    expect(await within(dialogo).findByText(/Registra una devolución/)).toBeInTheDocument();
  });
});

describe('MisSolicitudesPage (REP-05.2)', () => {
  it('muestra el estado de cada solicitud, incluidas las rechazadas con su motivo', async () => {
    montarConSesion(<MisSolicitudesPage />, {
      rutas: {
        'GET /mis-solicitudes': () =>
          json({
            anulaciones: [
              venta(20, { estado: 'anulacion_solicitada', motivo_solicitud: 'Cobro doble' }),
              venta(19, { estado: 'anulada', motivo_solicitud: 'Error' }),
              venta(18, { estado: 'activa', motivo_solicitud: 'No quiso', motivo_rechazo: 'Sí se entregó' }),
            ],
            egresos: [
              { id: 'm1', tipo: 'egreso', concepto: 'Hielo', monto: 3000, metodo: 'efectivo', estado: 'pendiente', motivo_rechazo: null, creado_en: '2026-12-01T16:00:00Z', soporte_path: null },
              { id: 'm2', tipo: 'egreso', concepto: 'Bolsas', monto: 1500, metodo: 'efectivo', estado: 'rechazado', motivo_rechazo: 'Sin soporte', creado_en: '2026-12-01T16:30:00Z', soporte_path: null },
            ],
          }),
      },
    });
    await esperarTitulo('Mis solicitudes');
    const anulaciones = await screen.findByRole('list', { name: 'Solicitudes de anulación' });
    expect(within(within(anulaciones).getByText('Venta #20').closest('li')!).getByText('Pendiente')).toBeInTheDocument();
    expect(within(within(anulaciones).getByText('Venta #19').closest('li')!).getByText('Aprobada')).toBeInTheDocument();
    const rechazada = within(anulaciones).getByText('Venta #18').closest('li')!;
    expect(within(rechazada).getByText('Rechazada')).toBeInTheDocument();
    expect(within(rechazada).getByText('Motivo del rechazo: Sí se entregó')).toBeInTheDocument();

    const egresos = screen.getByRole('list', { name: 'Egresos registrados' });
    expect(within(egresos).getByText('Hielo').closest('li')).toHaveTextContent('Pendiente');
    expect(within(egresos).getByText('Bolsas').closest('li')).toHaveTextContent('Motivo del rechazo: Sin soporte');
  });

  it('sin solicitudes muestra un mensaje', async () => {
    montarConSesion(<MisSolicitudesPage />, { rutas: { 'GET /mis-solicitudes': () => json({ anulaciones: [], egresos: [] }) } });
    expect(await screen.findByText('No tienes solicitudes en los últimos 30 días.')).toBeInTheDocument();
  });
});
