import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { esperarTitulo, llamadas, montarApp, turnoDePrueba } from '../../pruebas/montar';
import { error, json } from '../../pruebas/servidorFalso';

describe('RequiereTurno (TURNO-01.1)', () => {
  it('sin turno, las pantallas de caja llevan a abrir turno', async () => {
    for (const url of ['/venta', '/mi-turno', '/turno/cerrar']) {
      const { router } = await montarApp(url);
      await esperarTitulo('Abrir turno');
      expect(router.state.location.pathname).toBe('/turno/abrir');
      document.body.innerHTML = '';
    }
  });

  it('con turno abierto, abrir turno lleva a la venta', async () => {
    const { router } = await montarApp('/turno/abrir', { turno: turnoDePrueba() });
    await esperarTitulo('Venta');
    expect(router.state.location.pathname).toBe('/venta');
  });
});

describe('AbrirTurnoPage (TURNO-02)', () => {
  it('abre el turno con la base digitada y pasa a la venta', async () => {
    const turno = turnoDePrueba({ base: 50000 });
    const app = await montarApp('/turno/abrir', {
      rutas: { 'POST /turnos': () => json(turno, 201) },
    });
    await esperarTitulo('Abrir turno');
    await userEvent.type(screen.getByLabelText('Base en efectivo'), '50000');
    expect(screen.getByLabelText('Base en efectivo')).toHaveValue('50.000');
    app.fijarYo({ turno_actual: turno });
    await userEvent.click(screen.getByRole('button', { name: 'Abrir turno' }));
    await esperarTitulo('Venta');
    expect(llamadas(app.fetch, 'POST /turnos')[0]!.cuerpo).toEqual({ base: 50000 });
  });

  it('acepta base 0 pero no vacía', async () => {
    const app = await montarApp('/turno/abrir', { rutas: { 'POST /turnos': () => json(turnoDePrueba({ base: 0 }), 201) } });
    await esperarTitulo('Abrir turno');
    await userEvent.click(screen.getByRole('button', { name: 'Abrir turno' }));
    expect(await screen.findByText('El monto debe ser un número entero válido.')).toBeInTheDocument();
    expect(llamadas(app.fetch, 'POST /turnos')).toHaveLength(0);
    await userEvent.type(screen.getByLabelText('Base en efectivo'), '0');
    app.fijarYo({ turno_actual: turnoDePrueba({ base: 0 }) });
    await userEvent.click(screen.getByRole('button', { name: 'Abrir turno' }));
    await esperarTitulo('Venta');
  });

  it('si ya había un turno abierto (otro dispositivo), lo retoma', async () => {
    const turno = turnoDePrueba();
    const app = await montarApp('/turno/abrir', {
      rutas: { 'POST /turnos': () => error('TURNO_YA_ABIERTO', 'Ya tienes un turno abierto.', 409) },
    });
    await esperarTitulo('Abrir turno');
    await userEvent.type(screen.getByLabelText('Base en efectivo'), '1000');
    app.fijarYo({ turno_actual: turno });
    await userEvent.click(screen.getByRole('button', { name: 'Abrir turno' }));
    await esperarTitulo('Venta');
  });
});

describe('aviso de turno de un día anterior (TURNO-07.1)', () => {
  it('avisa que el turno sigue abierto desde otro día', async () => {
    const ayer = new Date(Date.now() - 30 * 60 * 60 * 1000).toISOString();
    await montarApp('/venta', { turno: turnoDePrueba({ abierto_en: ayer }) });
    await esperarTitulo('Venta');
    expect(screen.getByRole('status', { name: 'Turno de un día anterior' })).toHaveTextContent(/abierto desde el \d{2}\/\d{2}\/\d{4}/);
  });

  it('no avisa con un turno de hoy', async () => {
    await montarApp('/venta', { turno: turnoDePrueba() });
    await esperarTitulo('Venta');
    expect(screen.queryByRole('status', { name: 'Turno de un día anterior' })).not.toBeInTheDocument();
  });
});
