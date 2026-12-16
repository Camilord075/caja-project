import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { esperarTitulo, llamadas, montarConSesion } from '../../pruebas/montar';
import { error, json, perfilDePrueba, type RutasFalsas } from '../../pruebas/servidorFalso';
import { AjustesPage } from './AjustesPage';

const superadmin = perfilDePrueba({ id: 's1', usuario: 'super', nombre: 'Super Admin', rol: 'superadmin' });
const NOMBRE = 'Permitir cobrar por encima del precio establecido';

function montar(rutas: RutasFalsas = {}, inicial = false) {
  let valor = inicial;
  return montarConSesion(<AjustesPage />, {
    perfil: superadmin,
    rutas: {
      'GET /ajustes': () => json({ permitir_aumento: valor }),
      'PUT /ajustes': (cuerpo) => {
        valor = (cuerpo as { permitir_aumento: boolean }).permitir_aumento;
        return json({ permitir_aumento: valor });
      },
      ...rutas,
    },
  });
}

describe('AjustesPage (VENTA-09.1..3)', () => {
  it('muestra el interruptor apagado y explica qué hace', async () => {
    montar();
    await esperarTitulo('Ajustes');
    const interruptor = await screen.findByRole('switch', { name: NOMBRE });
    expect(interruptor).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText(/hasta por el doble de su precio desde el botón Precio/)).toBeInTheDocument();
  });

  it('muestra el estado prendido', async () => {
    montar({}, true);
    expect(await screen.findByRole('switch', { name: NOMBRE })).toHaveAttribute('aria-checked', 'true');
  });

  it('al tocarlo lo guarda con PUT /ajustes y avisa', async () => {
    const { fetch } = montar();
    await userEvent.click(await screen.findByRole('switch', { name: NOMBRE }));
    expect(await screen.findByText('Ajuste guardado.')).toBeInTheDocument();
    const put = llamadas(fetch, 'PUT /ajustes');
    expect(put).toHaveLength(1);
    expect(put[0]!.cuerpo).toEqual({ permitir_aumento: true });
    await waitFor(() => expect(screen.getByRole('switch', { name: NOMBRE })).toHaveAttribute('aria-checked', 'true'));
  });

  it('si falla, muestra el error y el interruptor no cambia', async () => {
    montar({ 'PUT /ajustes': () => error('SIN_PERMISO', 'No tienes permiso para hacer esto.', 403) });
    await userEvent.click(await screen.findByRole('switch', { name: NOMBRE }));
    expect(await screen.findByText('No tienes permiso para hacer esto.')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: NOMBRE })).toHaveAttribute('aria-checked', 'false');
  });

  it('si no carga, ofrece reintentar', async () => {
    montar({ 'GET /ajustes': () => error('NO_ENCONTRADO', 'No existe.', 404) });
    expect(await screen.findByRole('button', { name: /Reintentar/ })).toBeInTheDocument();
  });
});
