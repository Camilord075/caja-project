import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Producto } from '@caja/shared/tipos';
import { llamadas, montarConSesion, turnoDePrueba } from '../../pruebas/montar';
import { almacenMemoria, error, json, type RutasFalsas } from '../../pruebas/servidorFalso';
import { CarritoProvider } from './CarritoProvider';
import { VentaPage } from './VentaPage';

/** Nombre accesible de un monto: Intl usa espacio duro después del signo. */
const cop = (s: string) => s.replace(/ /g, '\u00a0');

const productos: Producto[] = [
  { id: 'p1', nombre: 'Empanada', categoria: 'Comida', precio: 3500, activo: true, foto_url: null, existencias: 100, promocion: null },
  { id: 'p2', nombre: 'Jugo', categoria: 'Bebidas', precio: 5000, activo: true, foto_url: null, existencias: 100, promocion: null },
];

const ventaOk = (cuerpo: unknown) => json({ venta_id: 'v1', numero: 152, total: (cuerpo as { pagos: { monto: number }[] }).pagos.reduce((s, p) => s + p.monto, 0), repetida: false }, 201);
const n = (s: string | null | undefined) => (s ?? '').replace(/\u00a0/g, ' ');

/** Monta la venta, agrega Empanada + Jugo (8.500) y abre el cobro. */
async function abrirCobro(rutas: RutasFalsas = {}) {
  const app = montarConSesion(
    <CarritoProvider usuarioId="u1" almacen={almacenMemoria()}>
      <VentaPage />
    </CarritoProvider>,
    { turno: turnoDePrueba(), rutas: { 'GET /productos': () => json(productos), 'POST /ventas': ventaOk, ...rutas } },
  );
  await userEvent.click(await screen.findByRole('button', { name: /Agregar Empanada/ }));
  await userEvent.click(screen.getByRole('button', { name: /Agregar Jugo/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Cobrar' }));
  const dialogo = screen.getByRole('dialog', { name: 'Cobrar' });
  return { ...app, dialogo, d: within(dialogo) };
}

describe('CobrarModal: efectivo (VENTA-02.2, VENTA-05)', () => {
  it('por defecto un pago en efectivo por el total, con el foco en Recibido', async () => {
    const { d } = await abrirCobro();
    expect(n(d.getByTestId('total-cobro').textContent)).toBe('$ 8.500');
    expect(d.getByLabelText('Recibido')).toHaveFocus();
  });

  it('un billete calcula el cambio y se confirma en 3 toques', async () => {
    const { d, fetch } = await abrirCobro();
    await userEvent.click(d.getByRole('button', { name: cop('$ 10.000') }));
    expect(n(d.getByTestId('cambio').textContent)).toBe('Cambio: $ 1.500');
    await userEvent.click(d.getByRole('button', { name: 'Confirmar cobro' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const [venta] = llamadas(fetch, 'POST /ventas');
    expect(venta!.cuerpo).toEqual({
      clave: expect.stringMatching(/^[0-9a-f-]{36}$/),
      items: [
        { producto_id: 'p1', cantidad: 1, precio: 3500, subtotal: 3500 },
        { producto_id: 'p2', cantidad: 1, precio: 5000, subtotal: 5000 },
      ],
      pagos: [{ metodo: 'efectivo', monto: 8500 }],
    });
    expect(n((await screen.findByText(/Venta #152/)).textContent)).toBe('Venta #152 registrada · Cambio $ 1.500');
    expect(screen.getByText('El carrito está vacío.')).toBeInTheDocument();
  });

  it('"Exacto" deja el cambio en 0; sin escribir nada también se asume exacto', async () => {
    const { d } = await abrirCobro();
    expect(n(d.getByTestId('cambio').textContent)).toBe('Cambio: $ 0');
    await userEvent.click(d.getByRole('button', { name: cop('$ 20.000') }));
    await userEvent.click(d.getByRole('button', { name: 'Exacto' }));
    expect(d.getByLabelText('Recibido')).toHaveValue('8.500');
    expect(n(d.getByTestId('cambio').textContent)).toBe('Cambio: $ 0');
  });

  it('solo ofrece billetes que alcanzan para pagar', async () => {
    const { d } = await abrirCobro();
    expect(d.queryByRole('button', { name: cop('$ 5.000') })).not.toBeInTheDocument();
    expect(d.getByRole('button', { name: cop('$ 10.000') })).toBeInTheDocument();
  });

  it('si lo recibido no alcanza, muestra cuánto falta y no deja confirmar (VENTA-02.3)', async () => {
    const { d } = await abrirCobro();
    await userEvent.type(d.getByLabelText('Recibido'), '8000');
    expect(n(d.getByTestId('cambio').textContent)).toBe('Faltan $ 500');
    expect(d.getByRole('button', { name: 'Confirmar cobro' })).toBeDisabled();
  });
});

describe('CobrarModal: pago mixto (VENTA-03)', () => {
  it('agregar otro método propone el saldo y la transferencia exige subtipo', async () => {
    const { d, fetch } = await abrirCobro();
    const montoEfectivo = d.getByLabelText('Monto del pago 1');
    await userEvent.clear(montoEfectivo);
    await userEvent.type(montoEfectivo, '3500');
    expect(n(d.getByTestId('saldo').textContent)).toBe('Faltan $ 5.000 por asignar');
    expect(d.getByRole('button', { name: 'Confirmar cobro' })).toBeDisabled();

    await userEvent.click(d.getByRole('button', { name: 'Agregar otro método' }));
    expect(d.getByLabelText('Monto del pago 2')).toHaveValue('5.000');
    await userEvent.selectOptions(d.getByLabelText('Método del pago 2'), 'transferencia');
    expect(d.getByText('Elige el tipo de transferencia.')).toBeInTheDocument();
    expect(d.getByRole('button', { name: 'Confirmar cobro' })).toBeDisabled();

    await userEvent.selectOptions(d.getByLabelText('Tipo de transferencia del pago 2'), 'nequi');
    await userEvent.type(d.getByLabelText('Referencia del pago 2 (opcional)'), 'M-77');
    await userEvent.click(d.getByRole('button', { name: cop('$ 5.000') }));
    expect(n(d.getByTestId('cambio').textContent)).toBe('Cambio: $ 1.500');
    await userEvent.click(d.getByRole('button', { name: 'Confirmar cobro' }));
    await waitFor(() => expect(llamadas(fetch, 'POST /ventas')).toHaveLength(1));
    expect(llamadas(fetch, 'POST /ventas')[0]!.cuerpo.pagos).toEqual([
      { metodo: 'efectivo', monto: 3500 },
      { metodo: 'transferencia', subtipo: 'nequi', monto: 5000, referencia: 'M-77' },
    ]);
  });

  it('el datáfono permite número de aprobación y no pide recibido', async () => {
    const { d, fetch } = await abrirCobro();
    await userEvent.selectOptions(d.getByLabelText('Método del pago 1'), 'datafono');
    expect(d.queryByLabelText('Recibido')).not.toBeInTheDocument();
    await userEvent.type(d.getByLabelText('Número de aprobación del pago 1 (opcional)'), '123456');
    await userEvent.click(d.getByRole('button', { name: 'Confirmar cobro' }));
    await waitFor(() => expect(llamadas(fetch, 'POST /ventas')).toHaveLength(1));
    expect(llamadas(fetch, 'POST /ventas')[0]!.cuerpo.pagos).toEqual([{ metodo: 'datafono', monto: 8500, referencia: '123456' }]);
  });

  it('si sobra dinero asignado no deja confirmar', async () => {
    const { d } = await abrirCobro();
    await userEvent.click(d.getByRole('button', { name: 'Agregar otro método' }));
    const monto2 = d.getByLabelText('Monto del pago 2');
    await userEvent.clear(monto2);
    await userEvent.type(monto2, '1000');
    expect(n(d.getByTestId('saldo').textContent)).toBe('Sobran $ 1.000');
    expect(d.getByRole('button', { name: 'Confirmar cobro' })).toBeDisabled();
    await userEvent.click(d.getByRole('button', { name: 'Quitar pago 2' }));
    expect(d.queryByTestId('saldo')).not.toBeInTheDocument();
  });
});

describe('CobrarModal: envío (VENTA-04, VENTA-06)', () => {
  it('deshabilita Confirmar mientras envía', async () => {
    let liberar: (r: Response) => void = () => {};
    const { d } = await abrirCobro({ 'POST /ventas': () => new Promise<Response>((r) => (liberar = r)) });
    await userEvent.click(d.getByRole('button', { name: 'Confirmar cobro' }));
    expect(d.getByRole('button', { name: 'Confirmar cobro' })).toBeDisabled();
    liberar(json({ venta_id: 'v1', numero: 1, total: 8500, repetida: false }, 201));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('tras un fallo de red reintenta con la misma clave', async () => {
    let intentos = 0;
    const { d, fetch } = await abrirCobro({
      'POST /ventas': (cuerpo) => {
        intentos += 1;
        if (intentos === 1) throw new TypeError('Failed to fetch');
        return ventaOk(cuerpo);
      },
    });
    await userEvent.click(d.getByRole('button', { name: 'Confirmar cobro' }));
    expect(await d.findByText('Sin conexión. Revisa tu internet e intenta de nuevo.')).toBeInTheDocument();
    await userEvent.click(d.getByRole('button', { name: 'Confirmar cobro' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const claves = fetch.mock.calls.filter(([u]) => String(u).endsWith('/ventas')).map(([, i]) => JSON.parse(String(i?.body)).clave);
    expect(claves).toHaveLength(2);
    expect(claves[0]).toBe(claves[1]);
  });

  it('si un precio cambió, actualiza el carrito y muestra el nuevo total (VENTA-04.5)', async () => {
    const { d } = await abrirCobro({
      'POST /ventas': () =>
        error('PRECIO_CAMBIO', 'Algunos precios cambiaron. Revisa el nuevo total.', 409, {
          cambios: [{ producto_id: 'p1', nombre: 'Empanada', precio_actual: 4000 }],
        }),
    });
    await userEvent.click(d.getByRole('button', { name: 'Confirmar cobro' }));
    expect(await d.findByText(/Algunos precios cambiaron/)).toBeInTheDocument();
    await waitFor(() => expect(n(d.getByTestId('total-cobro').textContent)).toBe('$ 9.000'));
    expect(n(d.getByText(/Nuevo total/).textContent)).toContain('$ 9.000');
  });

  it('un producto inactivo muestra el mensaje con su nombre', async () => {
    const { d } = await abrirCobro({
      'POST /ventas': () => error('PRODUCTO_INACTIVO', '«Jugo» ya no está disponible. Quítalo del carrito.', 409, { producto_id: 'p2', nombre: 'Jugo' }),
    });
    await userEvent.click(d.getByRole('button', { name: 'Confirmar cobro' }));
    expect(await d.findByText('«Jugo» ya no está disponible. Quítalo del carrito.')).toBeInTheDocument();
  });
});

describe('CobrarModal con rebajas (VENTA-08.8)', () => {
  async function abrirConRebaja(rutas: RutasFalsas = {}) {
    const app = montarConSesion(
      <CarritoProvider usuarioId="u1" almacen={almacenMemoria()}>
        <VentaPage />
      </CarritoProvider>,
      { turno: turnoDePrueba(), rutas: { 'GET /productos': () => json(productos), 'POST /ventas': ventaOk, ...rutas } },
    );
    await userEvent.click(await screen.findByRole('button', { name: /^Agregar Empanada/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Rebaja para Jugo' }));
    await userEvent.type(screen.getByLabelText('Precio de rebaja'), '4000{Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'Cobrar' }));
    const dialogo = screen.getByRole('dialog', { name: 'Cobrar' });
    return { ...app, d: within(dialogo) };
  }

  it('muestra el total a precio establecido tachado y el valor rebajado', async () => {
    const { d } = await abrirConRebaja();
    expect(n(d.getByTestId('total-cobro').textContent)).toBe('$ 7.500');
    expect(n(d.getByRole('deletion').textContent)).toBe('antes $ 8.500');
    expect(n(d.getByTestId('rebajado-cobro').textContent)).toBe('Rebajas −$ 1.000');
  });

  it('sin rebajas no muestra esa línea', async () => {
    const { d } = await abrirCobro();
    expect(d.queryByTestId('rebajado-cobro')).not.toBeInTheDocument();
    expect(d.queryByRole('deletion')).not.toBeInTheDocument();
  });

  it('envía el precio establecido y la rebaja de cada línea', async () => {
    const { d, fetch } = await abrirConRebaja();
    await userEvent.click(d.getByRole('button', { name: 'Confirmar cobro' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const [venta] = llamadas(fetch, 'POST /ventas');
    expect((venta!.cuerpo as { items: unknown[] }).items).toEqual([
      { producto_id: 'p1', cantidad: 1, precio: 3500, subtotal: 3500 },
      { producto_id: 'p2', cantidad: 1, precio: 5000, rebaja: 4000, subtotal: 4000 },
    ]);
  });

  it('si el servidor rechaza la rebaja, cierra el cobro y muestra el motivo', async () => {
    const { d } = await abrirConRebaja({
      'POST /ventas': () => error('REBAJA_INVALIDA', 'El precio de rebaja debe ser menor que el precio y no puede rebajar más del 40 %.', 400, { producto_id: 'p2' }),
    });
    await userEvent.click(d.getByRole('button', { name: 'Confirmar cobro' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Cobrar' })).not.toBeInTheDocument());
    expect(await screen.findByText('El precio de rebaja debe ser menor que el precio y no puede rebajar más del 40 %.')).toBeInTheDocument();
  });

  it('cambiar una rebaja cambia la clave de idempotencia (VENTA-06)', async () => {
    const { d, fetch } = await abrirConRebaja({
      'POST /ventas': () => {
        throw new TypeError('Failed to fetch');
      },
    });
    await userEvent.click(d.getByRole('button', { name: 'Confirmar cobro' }));
    await d.findByText(/Sin conexión/);
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: /^Quitar Jugo \(rebaja/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Rebaja para Jugo' }));
    await userEvent.type(screen.getByLabelText('Precio de rebaja'), '3500{Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'Cobrar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar cobro' }));
    await waitFor(() => expect(llamadas(fetch, 'POST /ventas')).toHaveLength(2));
    const [a, b] = llamadas(fetch, 'POST /ventas').map((l) => (l.cuerpo as { clave: string }).clave);
    expect(a).not.toBe(b);
  });
});

