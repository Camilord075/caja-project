import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { llamadas, montarConSesion, turnoDePrueba } from '../../pruebas/montar';
import { error, json, perfilDePrueba, type RutasFalsas } from '../../pruebas/servidorFalso';
import { Boton } from '../../components/Boton';
import { useState } from 'react';
import { RegistrarMovimientoDialog } from './RegistrarMovimientoDialog';
import { VerRecibo } from './VerRecibo';

vi.mock('../../lib/imagenes', () => ({
  comprimirImagen: vi.fn(async () => ({ blob: new Blob([new Uint8Array(50)], { type: 'image/webp' }), tipo: 'image/webp' })),
}));

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.restoreAllMocks());

const movimiento = (cuerpo: object, estado = 'pendiente') => json({ id: 'm1', turno_id: 't1', estado, ...cuerpo }, 201);

function Disparador() {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <Boton onClick={() => setAbierto(true)}>Abrir</Boton>
      {abierto && <RegistrarMovimientoDialog alCerrar={() => setAbierto(false)} />}
    </>
  );
}

async function abrir(rutas: RutasFalsas = {}, rol: 'cajero' | 'admin' = 'cajero') {
  const app = montarConSesion(<Disparador />, {
    perfil: perfilDePrueba({ rol }),
    turno: turnoDePrueba(),
    rutas: { 'POST /movimientos': (c) => movimiento(c as object, rol === 'cajero' ? 'pendiente' : 'aprobado'), ...rutas },
  });
  await userEvent.click(await screen.findByRole('button', { name: 'Abrir' }));
  const dialogo = screen.getByRole('dialog', { name: 'Registrar movimiento' });
  return { ...app, d: within(dialogo) };
}

describe('RegistrarMovimientoDialog: egresos (MOV-01, MOV-02)', () => {
  it('el cajero registra un egreso y se le avisa que queda pendiente', async () => {
    const { d, fetch } = await abrir();
    expect(d.queryByRole('option', { name: 'Ingreso extra' })).not.toBeInTheDocument();
    await userEvent.type(d.getByLabelText('Concepto'), 'Compra de hielo');
    await userEvent.type(d.getByLabelText('Monto'), '3000');
    await userEvent.click(d.getByRole('button', { name: 'Registrar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(llamadas(fetch, 'POST /movimientos')[0]!.cuerpo).toEqual({ tipo: 'egreso', concepto: 'Compra de hielo', monto: 3000, metodo: 'efectivo' });
    expect(await screen.findByText('Egreso registrado. Queda pendiente de aprobación.')).toBeInTheDocument();
  });

  it('valida concepto y monto con las reglas compartidas', async () => {
    const { d, fetch } = await abrir();
    await userEvent.type(d.getByLabelText('Concepto'), 'ab');
    await userEvent.click(d.getByRole('button', { name: 'Registrar' }));
    expect(d.getByText('Escribe un concepto de 3 a 120 caracteres.')).toBeInTheDocument();
    expect(d.getByText('El monto debe ser un número entero válido.')).toBeInTheDocument();
    expect(llamadas(fetch, 'POST /movimientos')).toHaveLength(0);
  });

  it('con foto, primero sube el recibo y luego registra con su ruta (MOV-01.3)', async () => {
    const { d, fetch } = await abrir({ 'POST /recibos': () => json({ soporte_path: 'u1/r1.webp' }, 201) });
    await userEvent.type(d.getByLabelText('Concepto'), 'Domicilio');
    await userEvent.type(d.getByLabelText('Monto'), '5000');
    await userEvent.upload(d.getByLabelText('Foto del recibo (opcional)'), new File(['x'], 'recibo.jpg', { type: 'image/jpeg' }));
    expect(await d.findByText('Foto lista para subir.')).toBeInTheDocument();
    await userEvent.click(d.getByRole('button', { name: 'Registrar' }));
    await waitFor(() => expect(llamadas(fetch, 'POST /movimientos')).toHaveLength(1));
    expect(llamadas(fetch, 'POST /movimientos')[0]!.cuerpo).toMatchObject({ soporte_path: 'u1/r1.webp' });
  });

  it('si la foto no sube, ofrece guardar sin foto (MOV-01.4)', async () => {
    const { d, fetch } = await abrir({ 'POST /recibos': () => error('INTERNO', 'Algo salió mal. Intenta de nuevo.', 500) });
    await userEvent.type(d.getByLabelText('Concepto'), 'Domicilio');
    await userEvent.type(d.getByLabelText('Monto'), '5000');
    await userEvent.upload(d.getByLabelText('Foto del recibo (opcional)'), new File(['x'], 'recibo.jpg', { type: 'image/jpeg' }));
    await d.findByText('Foto lista para subir.');
    await userEvent.click(d.getByRole('button', { name: 'Registrar' }));
    expect(await d.findByText(/No se pudo subir la foto del recibo/)).toBeInTheDocument();
    expect(llamadas(fetch, 'POST /movimientos')).toHaveLength(0);
    await userEvent.click(d.getByRole('button', { name: 'Guardar sin foto' }));
    await waitFor(() => expect(llamadas(fetch, 'POST /movimientos')).toHaveLength(1));
    expect(llamadas(fetch, 'POST /movimientos')[0]!.cuerpo.soporte_path).toBeUndefined();
  });
});

describe('RegistrarMovimientoDialog: ingresos (MOV-04)', () => {
  it('solo el admin ve la opción de ingreso extra y queda registrado', async () => {
    const { d, fetch } = await abrir({}, 'admin');
    await userEvent.selectOptions(d.getByLabelText('Tipo'), 'ingreso');
    await userEvent.type(d.getByLabelText('Concepto'), 'Sencillo para la caja');
    await userEvent.type(d.getByLabelText('Monto'), '20000');
    await userEvent.click(d.getByRole('button', { name: 'Registrar' }));
    await waitFor(() => expect(llamadas(fetch, 'POST /movimientos')).toHaveLength(1));
    expect(llamadas(fetch, 'POST /movimientos')[0]!.cuerpo.tipo).toBe('ingreso');
    expect(await screen.findByText('Ingreso registrado.')).toBeInTheDocument();
  });
});

describe('RegistrarMovimientoDialog: devoluciones (ANUL-03.2)', () => {
  const ventaCerrada = { id: '9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d', numero: 152, total: 8000, turno_estado: 'cerrado', estado: 'activa' };

  it('busca la venta por número, limita el monto y envía la venta devuelta', async () => {
    const { d, fetch } = await abrir({ 'GET /ventas': () => json(ventaCerrada) });
    await userEvent.click(d.getByLabelText('Es una devolución de una venta anterior'));
    await userEvent.type(d.getByLabelText('Número de la venta'), '152');
    await userEvent.click(d.getByRole('button', { name: 'Buscar venta' }));
    expect(await d.findByText(/Venta #152/)).toHaveTextContent('8.000');
    expect(d.getByLabelText('Concepto')).toHaveValue('Devolución venta #152');
    await userEvent.type(d.getByLabelText('Monto'), '9000');
    await userEvent.click(d.getByRole('button', { name: 'Registrar' }));
    expect(d.getByText('La devolución supera el valor de la venta.')).toBeInTheDocument();
    await userEvent.clear(d.getByLabelText('Monto'));
    await userEvent.type(d.getByLabelText('Monto'), '8000');
    await userEvent.click(d.getByRole('button', { name: 'Registrar' }));
    await waitFor(() => expect(llamadas(fetch, 'POST /movimientos')).toHaveLength(1));
    expect(llamadas(fetch, 'POST /movimientos')[0]!.cuerpo).toMatchObject({ tipo: 'egreso', monto: 8000, venta_devuelta_id: '9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d' });
    expect(llamadas(fetch, 'GET /ventas')[0]!.url.searchParams.get('numero')).toBe('152');
  });

  it('si la venta es de un turno abierto, indica que se debe anular', async () => {
    const { d } = await abrir({ 'GET /ventas': () => json({ ...ventaCerrada, turno_estado: 'abierto' }) });
    await userEvent.click(d.getByLabelText('Es una devolución de una venta anterior'));
    await userEvent.type(d.getByLabelText('Número de la venta'), '152');
    await userEvent.click(d.getByRole('button', { name: 'Buscar venta' }));
    expect(await d.findByText('Esa venta aún se puede anular; solicita la anulación.')).toBeInTheDocument();
  });

  it('una venta no encontrada se informa', async () => {
    const { d } = await abrir({ 'GET /ventas': () => error('NO_ENCONTRADO', 'No se encontró el registro.', 404) });
    await userEvent.click(d.getByLabelText('Es una devolución de una venta anterior'));
    await userEvent.type(d.getByLabelText('Número de la venta'), '999');
    await userEvent.click(d.getByRole('button', { name: 'Buscar venta' }));
    expect(await d.findByText('No se encontró el registro.')).toBeInTheDocument();
  });
});

describe('VerRecibo (MOV-05)', () => {
  it('abre la URL firmada en otra pestaña', async () => {
    const abrirVentana = vi.spyOn(window, 'open').mockImplementation(() => null);
    montarConSesion(<VerRecibo movimientoId="m1" />, { rutas: { 'GET /movimientos/m1/recibo': () => json({ url: 'http://x/firmada' }) } });
    await userEvent.click(await screen.findByRole('button', { name: 'Ver recibo' }));
    await waitFor(() => expect(abrirVentana).toHaveBeenCalledWith('http://x/firmada', '_blank', 'noopener'));
  });
});
