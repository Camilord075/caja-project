import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Producto, Venta } from '@caja/shared/tipos';
import { llamadas, montarConSesion, turnoDePrueba } from '../../pruebas/montar';
import { almacenMemoria, error, json, type RutasFalsas } from '../../pruebas/servidorFalso';
import {
  aumentadoCarrito,
  carritoInicial,
  etiquetaLinea,
  lineaInvalida,
  rebajadoCarrito,
  reducirCarrito,
  subtotalLinea,
  type ItemCarrito,
  type ProductoParaCarrito,
} from './carrito';
import { useAjustes } from '../ajustes/api';
import { CarritoProvider } from './CarritoProvider';
import { DetalleVenta } from './DetalleVenta';
import { DialogoRebaja } from './DialogoRebaja';
import { VentaPage } from './VentaPage';

// VENTA-09, design.md §20.5.
const n = (t: string | null | undefined) => (t ?? '').replace(/\u00a0/g, ' ');
const pulsera = { id: 'p1', nombre: 'Pulsera', precio: 18000 };
const agregar = (items: ItemCarrito[], p: ProductoParaCarrito, rebaja?: number | null) => reducirCarrito(items, { tipo: 'agregar', producto: p, rebaja });

describe('carrito con aumento (VENTA-09.6)', () => {
  it('una unidad a precio mayor va en su propia línea, sin promoción', () => {
    const conPromo = { ...pulsera, promocion: { tipo: 'lleva_paga' as const, lleva: 2, paga: 1, escala: null, activa: true } };
    const c = agregar(agregar(carritoInicial, conPromo), conPromo, 20000);
    expect(c).toHaveLength(2);
    expect(c[1]).toMatchObject({ rebaja: 20000, cantidad: 1 });
    expect(c[1]!.promocion).toBeUndefined();
    expect(subtotalLinea(c[1]!)).toBe(20000);
  });

  it('acepta hasta el doble y nada más', () => {
    expect(agregar(carritoInicial, pulsera, 36000)).toHaveLength(1);
    expect(agregar(carritoInicial, pulsera, 36001)).toHaveLength(0);
  });

  it('etiqueta "(precio $X)" para los aumentos y "(rebaja $X)" para las rebajas', () => {
    const c = agregar(agregar(carritoInicial, pulsera, 20000), pulsera, 15000);
    expect(c.map(etiquetaLinea)).toEqual(['Pulsera (precio $\u00a020.000)', 'Pulsera (rebaja $\u00a015.000)']);
  });

  it('separa el valor aumentado del rebajado', () => {
    const c = agregar(agregar(agregar(carritoInicial, pulsera, 20000), pulsera, 20000), pulsera, 15000);
    expect(aumentadoCarrito(c)).toBe(4000);
    expect(rebajadoCarrito(c)).toBe(3000);
  });

  it('una línea con aumento es inválida si el ajuste está apagado', () => {
    const [i] = agregar(carritoInicial, pulsera, 20000);
    expect(lineaInvalida(i!, true)).toBe(false);
    expect(lineaInvalida(i!, false)).toBe(true);
    const [r] = agregar(carritoInicial, pulsera, 15000);
    expect(lineaInvalida(r!, false)).toBe(false);
  });
});

describe('DialogoRebaja con el aumento prendido (VENTA-09.4)', () => {
  function montar() {
    const alAgregar = vi.fn();
    render(<DialogoRebaja producto={pulsera} permitirAumento alAgregar={alAgregar} alCerrar={() => {}} />);
    return { alAgregar, d: within(screen.getByRole('dialog', { name: 'Cambiar precio' })) };
  }

  it('se titula "Cambiar precio" y muestra el rango completo', () => {
    const { d } = montar();
    expect(d.getByLabelText('Precio a cobrar')).toHaveFocus();
    expect(n(d.getByText(/Entre/).textContent)).toBe('Entre $ 10.800 y $ 36.000 · rebaja máxima 40 % · aumento máximo 100 %');
  });

  it('muestra el aumento en vivo y lo agrega', async () => {
    const { d, alAgregar } = montar();
    await userEvent.type(d.getByLabelText('Precio a cobrar'), '20000');
    expect(n(d.getByTestId('rebaja-calculada').textContent)).toBe('Aumento de $ 2.000 (11,1 %)');
    await userEvent.keyboard('{Enter}');
    expect(alAgregar).toHaveBeenCalledWith(20000);
  });

  it('también sirve para rebajar', async () => {
    const { d } = montar();
    await userEvent.type(d.getByLabelText('Precio a cobrar'), '15000');
    expect(n(d.getByTestId('rebaja-calculada').textContent)).toBe('Rebaja de $ 3.000 (16,7 %)');
  });

  it('más del doble o el mismo precio no se pueden agregar', async () => {
    const { d, alAgregar } = montar();
    await userEvent.type(d.getByLabelText('Precio a cobrar'), '36001');
    expect(d.getByText('Fuera del rango permitido.')).toBeInTheDocument();
    expect(d.getByRole('button', { name: 'Agregar' })).toBeDisabled();
    await userEvent.clear(d.getByLabelText('Precio a cobrar'));
    await userEvent.type(d.getByLabelText('Precio a cobrar'), '18000{Enter}');
    expect(alAgregar).not.toHaveBeenCalled();
  });

  it('apagado sigue siendo "Rebaja" y no acepta precios mayores', async () => {
    const alAgregar = vi.fn();
    render(<DialogoRebaja producto={pulsera} alAgregar={alAgregar} alCerrar={() => {}} />);
    const d = within(screen.getByRole('dialog', { name: 'Rebaja' }));
    await userEvent.type(d.getByLabelText('Precio de rebaja'), '20000{Enter}');
    expect(alAgregar).not.toHaveBeenCalled();
  });
});

const productos: Producto[] = [
  { id: 'p1', nombre: 'Pulsera', categoria: 'Accesorios', precio: 18000, activo: true, foto_url: null, existencias: 99, promocion: null },
  { id: 'p2', nombre: 'Tinto', categoria: 'Bebidas', precio: 1500, activo: true, foto_url: null, existencias: 99, promocion: null },
];
const ventaOk = (cuerpo: unknown) => json({ venta_id: 'v1', numero: 9, total: (cuerpo as { pagos: { monto: number }[] }).pagos.reduce((s, p) => s + p.monto, 0), repetida: false }, 201);

/**
 * La venta con el ajuste prendido; el botón "apagar ajuste" simula que el superadmin lo apaga.
 * useAjustes() queda montado, como en RequiereTurno, para ver que el cobro lo vuelve a pedir.
 */
function montarVenta(rutas: RutasFalsas = {}) {
  function ConAjuste() {
    const [permitir, setPermitir] = useState(true);
    useAjustes();
    return (
      <>
        <button type="button" onClick={() => setPermitir(false)}>
          apagar ajuste
        </button>
        <CarritoProvider usuarioId="u1" almacen={almacenMemoria()} permitirAumento={permitir}>
          <VentaPage />
        </CarritoProvider>
      </>
    );
  }
  return montarConSesion(<ConAjuste />, {
    turno: turnoDePrueba(),
    rutas: { 'GET /productos': () => json(productos), 'GET /ajustes': () => json({ permitir_aumento: true }), 'POST /ventas': ventaOk, ...rutas },
  });
}

async function agregarAumento() {
  await userEvent.click(await screen.findByRole('button', { name: 'Cambiar precio de Pulsera' }));
  await userEvent.type(within(screen.getByRole('dialog', { name: 'Cambiar precio' })).getByLabelText('Precio a cobrar'), '20000{Enter}');
}

describe('VentaPage con el aumento prendido (VENTA-09.4..8)', () => {
  it('el botón de cada tarjeta dice "Precio"', async () => {
    montarVenta();
    const boton = await screen.findByRole('button', { name: 'Cambiar precio de Pulsera' });
    expect(boton).toHaveAttribute('title', 'Precio');
    expect(screen.queryByRole('button', { name: /^Rebaja para / })).not.toBeInTheDocument();
  });

  it('la línea aumentada lleva la insignia "Aumento" y el precio establecido tachado', async () => {
    montarVenta();
    await agregarAumento();
    const carrito = screen.getByRole('region', { name: 'Carrito' });
    const linea = within(carrito).getByLabelText('Cantidad de Pulsera (precio $ 20.000)').closest('li')!;
    expect(within(linea).getByText('Aumento')).toBeInTheDocument();
    expect(n(within(linea).getByRole('deletion').textContent)).toBe('antes $ 18.000');
    expect(n(screen.getByTestId('total-venta').textContent)).toMatch('20.000');
  });

  it('el cobro muestra "Aumentos +$X" y envía el precio en `rebaja`', async () => {
    const { fetch } = montarVenta();
    await agregarAumento();
    await userEvent.click(screen.getByRole('button', { name: /^Agregar Tinto/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Cobrar' }));
    const d = within(screen.getByRole('dialog', { name: 'Cobrar' }));
    expect(n(d.getByTestId('total-cobro').textContent)).toBe('$ 21.500');
    expect(n(d.getByTestId('aumentado-cobro').textContent)).toBe('Aumentos +$ 2.000');
    expect(n(d.getByRole('deletion').textContent)).toBe('antes $ 19.500');
    await userEvent.click(d.getByRole('button', { name: 'Confirmar cobro' }));
    await waitFor(() => expect(llamadas(fetch, 'POST /ventas')).toHaveLength(1));
    expect((llamadas(fetch, 'POST /ventas')[0]!.cuerpo as { items: unknown[] }).items).toContainEqual({
      producto_id: 'p1',
      cantidad: 1,
      precio: 18000,
      rebaja: 20000,
      subtotal: 20000,
    });
  });

  it('si se apaga el ajuste, la línea queda marcada y "Cobrar" se deshabilita (VENTA-09.8)', async () => {
    montarVenta();
    await agregarAumento();
    await userEvent.click(screen.getByRole('button', { name: 'apagar ajuste' }));
    expect(await screen.findByText('Ya no se permite cobrar por encima del precio establecido. Quítala.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cobrar' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Rebaja para Pulsera' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Quitar Pulsera \(precio/ }));
    expect(screen.queryByText(/Ya no se permite/)).not.toBeInTheDocument();
  });

  it('si el servidor lo rechaza, cierra el cobro y vuelve a pedir el ajuste', async () => {
    const { fetch } = montarVenta({
      'POST /ventas': () => error('REBAJA_INVALIDA', 'El precio a cobrar está fuera del rango permitido.', 400),
      'GET /ajustes': () => json({ permitir_aumento: false }),
    });
    await agregarAumento();
    await waitFor(() => expect(llamadas(fetch, 'GET /ajustes').length).toBeGreaterThan(0));
    await userEvent.click(screen.getByRole('button', { name: 'Cobrar' }));
    const antes = llamadas(fetch, 'GET /ajustes').length;
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar cobro' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Cobrar' })).not.toBeInTheDocument());
    expect(await screen.findByText('El precio a cobrar está fuera del rango permitido.')).toBeInTheDocument();
    await waitFor(() => expect(llamadas(fetch, 'GET /ajustes').length).toBeGreaterThan(antes));
  });
});

describe('DetalleVenta con aumento (VENTA-09.7)', () => {
  it('marca la línea con "Aumento" y el precio establecido tachado', async () => {
    const venta: Venta = {
      id: 'v8', numero: 8, turno_id: 't1', usuario_id: 'u1', creada_en: '2026-12-16T15:00:00Z', total: 20000, estado: 'activa',
      motivo_solicitud: null, solicitada_en: null, motivo_anulacion: null, motivo_rechazo: null,
    };
    montarConSesion(<DetalleVenta ventaId="v8" numero={8} alCerrar={() => {}} />, {
      rutas: {
        'GET /ventas/v8': () =>
          json({ ...venta, items: [{ id: 'i1', producto_id: 'p1', nombre_producto: 'Pulsera', cantidad: 1, precio_lista: 18000, precio_unitario: 20000, subtotal: 20000, promocion: null }] }),
      },
    });
    const [linea] = within(await screen.findByRole('list', { name: 'Productos de la venta' })).getAllByRole('listitem');
    expect(within(linea!).getByText('Aumento')).toBeInTheDocument();
    expect(within(linea!).queryByText('Rebaja')).not.toBeInTheDocument();
    expect(n(within(linea!).getByRole('deletion').textContent)).toBe('antes $ 18.000');
  });
});
