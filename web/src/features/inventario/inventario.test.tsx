import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Producto } from '@caja/shared/tipos';
import { esperarTitulo, llamadas, montarConSesion } from '../../pruebas/montar';
import { error, json, perfilDePrueba, type RutasFalsas } from '../../pruebas/servidorFalso';
import { InventarioPage } from './InventarioPage';

const activos: Producto[] = [
  { id: 'p1', nombre: 'Arepa con queso', categoria: 'Comida', precio: 5000, activo: true, foto_url: null, existencias: 15, promocion: null },
  { id: 'p2', nombre: 'Jugo de limón', categoria: 'Bebidas', precio: 4000, activo: true, foto_url: null, existencias: 0, promocion: null },
];
const inactivo: Producto = { id: 'p3', nombre: 'Café viejo', categoria: 'Bebidas', precio: 1500, activo: false, foto_url: null, existencias: 4, promocion: null };

function montar(rol: 'cajero' | 'admin', rutas: RutasFalsas = {}) {
  let lista = rol === 'admin' ? [...activos, inactivo] : activos;
  const app = montarConSesion(<InventarioPage />, {
    perfil: perfilDePrueba({ rol }),
    ruta: '/inventario',
    rutas: { 'GET /productos': () => json(lista), ...rutas },
  });
  return { ...app, cambiar: (l: Producto[]) => (lista = l) };
}

const filas = () => screen.getAllByRole('listitem').map((li) => li.getAttribute('aria-label'));
const fila = (nombre: string) => within(screen.getByRole('listitem', { name: nombre }));

describe('InventarioPage: el cajero solo consulta (INV-06.1, INV-06.2)', () => {
  it('lista los productos activos con sus existencias, sin acciones', async () => {
    const { fetch } = montar('cajero');
    await esperarTitulo('Inventario');
    await screen.findByText('Arepa con queso');
    expect(filas()).toEqual(['Arepa con queso', 'Jugo de limón']);
    expect(fila('Arepa con queso').getByTestId('existencias')).toHaveTextContent('15');
    expect(llamadas(fetch, 'GET /productos')[0]!.url.searchParams.get('todos')).toBeNull();
    expect(screen.queryByRole('button', { name: /Entrada|Ajuste|Historial/ })).not.toBeInTheDocument();
  });

  it('marca "Agotado" con texto', async () => {
    montar('cajero');
    await screen.findByText('Jugo de limón');
    expect(fila('Jugo de limón').getByText('Agotado')).toBeInTheDocument();
    expect(fila('Arepa con queso').queryByText('Agotado')).not.toBeInTheDocument();
  });

  it('busca sin tildes, filtra por categoría y por agotados', async () => {
    montar('cajero');
    await screen.findByText('Arepa con queso');
    await userEvent.type(screen.getByLabelText('Buscar'), 'limon');
    expect(filas()).toEqual(['Jugo de limón']);
    await userEvent.clear(screen.getByLabelText('Buscar'));
    await userEvent.selectOptions(screen.getByLabelText('Categoría'), 'Comida');
    expect(filas()).toEqual(['Arepa con queso']);
    await userEvent.selectOptions(screen.getByLabelText('Categoría'), '');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Solo agotados' }));
    expect(filas()).toEqual(['Jugo de limón']);
  });
});

describe('InventarioPage: el admin maneja el inventario (INV-06.3, INV-02)', () => {
  it('ve los inactivos marcados y las acciones de cada producto', async () => {
    const { fetch } = montar('admin');
    await screen.findByText('Café viejo');
    expect(llamadas(fetch, 'GET /productos')[0]!.url.searchParams.get('todos')).toBe('1');
    expect(fila('Café viejo').getByText('Inactivo')).toBeInTheDocument();
    for (const accion of ['Entrada', 'Ajuste', 'Historial']) {
      const b = fila('Arepa con queso').getByRole('button', { name: `${accion} de Arepa con queso` });
      expect(b.className).toMatch(/min-h-11/);
    }
  });

  it('la entrada muestra la vista previa, envía cantidad y nota, y actualiza la lista', async () => {
    const app = montar('admin', { 'POST /inventario/entradas': () => json({ producto_id: 'p1', existencias: 25 }) });
    await userEvent.click(await screen.findByRole('button', { name: 'Entrada de Arepa con queso' }));
    const d = within(screen.getByRole('dialog', { name: 'Entrada de inventario' }));
    expect(d.getByRole('button', { name: 'Guardar' })).toBeDisabled();
    await userEvent.type(d.getByLabelText('Unidades que entran'), '10');
    expect(d.getByTestId('vista-previa')).toHaveTextContent('15 → 25');
    await userEvent.type(d.getByLabelText('Nota (opcional)'), 'Compra del lunes');
    app.cambiar([{ ...activos[0]!, existencias: 25 }, activos[1]!, inactivo]);
    await userEvent.click(d.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(llamadas(app.fetch, 'POST /inventario/entradas')[0]!.cuerpo).toEqual({ producto_id: 'p1', cantidad: 10, nota: 'Compra del lunes' });
    expect(await screen.findByText('Entrada registrada: «Arepa con queso» quedó en 25.')).toBeInTheDocument();
    await waitFor(() => expect(fila('Arepa con queso').getByTestId('existencias')).toHaveTextContent('25'));
  });

  it('el ajuste muestra la diferencia con signo, exige motivo y no deja guardar sin cambio', async () => {
    const app = montar('admin', { 'POST /inventario/ajustes': () => json({ producto_id: 'p1', existencias: 12 }) });
    await userEvent.click(await screen.findByRole('button', { name: 'Ajuste de Arepa con queso' }));
    const d = within(screen.getByRole('dialog', { name: 'Ajuste de inventario' }));
    expect(d.getByText(/Existencias actuales/)).toHaveTextContent('15');
    const conteo = d.getByLabelText('Conteo físico');
    await userEvent.type(conteo, '15');
    expect(d.getByTestId('diferencia')).toHaveTextContent('Sin cambio');
    expect(d.getByRole('button', { name: 'Guardar' })).toBeDisabled();
    await userEvent.clear(conteo);
    await userEvent.type(conteo, '12');
    expect(d.getByTestId('diferencia')).toHaveTextContent('Faltan 3 (−3)');
    expect(d.getByRole('button', { name: 'Guardar' })).toBeDisabled();
    await userEvent.type(d.getByLabelText('Motivo'), 'Conteo del cierre');
    await userEvent.click(d.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(llamadas(app.fetch, 'POST /inventario/ajustes')[0]!.cuerpo).toEqual({ producto_id: 'p1', conteo: 12, motivo: 'Conteo del cierre' });
  });

  it('un conteo mayor se muestra como sobrante', async () => {
    montar('admin');
    await userEvent.click(await screen.findByRole('button', { name: 'Ajuste de Arepa con queso' }));
    const d = within(screen.getByRole('dialog', { name: 'Ajuste de inventario' }));
    await userEvent.type(d.getByLabelText('Conteo físico'), '17');
    expect(d.getByTestId('diferencia')).toHaveTextContent('Sobran 2 (+2)');
  });

  it('muestra el error del servidor (AJUSTE_SIN_CAMBIO) sin cerrar el diálogo', async () => {
    montar('admin', { 'POST /inventario/ajustes': () => error('AJUSTE_SIN_CAMBIO', 'El conteo es igual a las existencias actuales.', 409) });
    await userEvent.click(await screen.findByRole('button', { name: 'Ajuste de Arepa con queso' }));
    const d = within(screen.getByRole('dialog', { name: 'Ajuste de inventario' }));
    await userEvent.type(d.getByLabelText('Conteo físico'), '9');
    await userEvent.type(d.getByLabelText('Motivo'), 'Conteo');
    await userEvent.click(d.getByRole('button', { name: 'Guardar' }));
    expect(await d.findByText('El conteo es igual a las existencias actuales.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Ajuste de inventario' })).toBeInTheDocument();
  });

  it('el historial lista entradas, ajustes, ventas y anulaciones con signo', async () => {
    const movs = [
      { id: 4, tipo: 'anulacion', cantidad: 2, existencias_despues: 15, nota: null, creado_en: '2026-11-29T20:00:00Z', usuario: 'Admin', venta_numero: 152 },
      { id: 3, tipo: 'venta', cantidad: -2, existencias_despues: 13, nota: null, creado_en: '2026-11-29T19:00:00Z', usuario: 'Caja', venta_numero: 152 },
      { id: 2, tipo: 'ajuste', cantidad: -3, existencias_despues: 15, nota: 'Conteo', creado_en: '2026-11-29T18:00:00Z', usuario: 'Admin', venta_numero: null },
      { id: 1, tipo: 'entrada', cantidad: 18, existencias_despues: 18, nota: 'Compra', creado_en: '2026-11-29T17:00:00Z', usuario: 'Admin', venta_numero: null },
    ];
    const app = montar('admin', { 'GET /inventario/movimientos': () => json(movs, 200, { 'X-Total-Count': '4' }) });
    await userEvent.click(await screen.findByRole('button', { name: 'Historial de Arepa con queso' }));
    const d = within(screen.getByRole('dialog', { name: 'Historial · Arepa con queso' }));
    const items = await d.findAllByRole('listitem');
    expect(items.map((li) => within(li).getByTestId('tipo').textContent)).toEqual(['Anulación venta #152', 'Venta #152', 'Ajuste', 'Entrada']);
    expect(items.map((li) => within(li).getByTestId('cantidad').textContent?.replace(/−/g, '-'))).toEqual(['+2', '-2', '-3', '+18']);
    expect(within(items[2]!).getByText(/Conteo/)).toBeInTheDocument();
    expect(within(items[2]!).getByText(/quedan 15/)).toBeInTheDocument();
    expect(llamadas(app.fetch, 'GET /inventario/movimientos')[0]!.url.searchParams.get('producto_id')).toBe('p1');
  });
});
