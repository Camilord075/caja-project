import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { PROMOS_DE_PRUEBA, type Promocion } from '@caja/shared/promociones';
import type { Producto } from '@caja/shared/tipos';
import { llamadas, montarConSesion } from '../../pruebas/montar';
import { error, json, perfilDePrueba, type RutasFalsas } from '../../pruebas/servidorFalso';
import { ProductoFormPage } from './ProductoFormPage';
import { ProductosPage } from './ProductosPage';

// PROMO-01, PROMO-02 (design.md §18.6).
const admin = perfilDePrueba({ rol: 'admin', usuario: 'admin1' });
const n = (s: string | null | undefined) => (s ?? '').replace(/\u00a0/g, ' ');
const pulsera = (promocion: Promocion | null = null): Producto => ({
  id: 'p1', nombre: 'Pulsera', categoria: 'Accesorios', precio: 15000, activo: true, foto_url: null, existencias: 10, promocion,
});

function montar(producto: Producto | null, rutas: RutasFalsas = {}, url = producto ? `/admin/productos/${producto.id}?pestana=promocion` : '/admin/productos/nuevo') {
  return montarConSesion(<ProductoFormPage />, {
    perfil: admin,
    ruta: producto ? '/admin/productos/:id' : '/admin/productos/nuevo',
    url,
    otras: { '/admin/productos': <h1>Lista de productos</h1> },
    rutas: {
      'GET /productos': () => json(producto ? [producto] : []),
      'GET /productos/categorias': () => json(['Accesorios']),
      ...(producto ? { [`GET /productos/${producto.id}`]: () => json(producto) } : {}),
      ...rutas,
    },
  });
}

describe('pestañas del producto (PROMO-02.1)', () => {
  it('Datos y Promoción; la pestaña va en la URL y se cambia con flechas', async () => {
    montar(pulsera(), {}, '/admin/productos/p1');
    const datos = await screen.findByRole('tab', { name: 'Datos' });
    const promo = screen.getByRole('tab', { name: 'Promoción' });
    expect(datos).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText('Nombre')).toBeInTheDocument();
    datos.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(promo).toHaveAttribute('aria-selected', 'true');
    expect(promo).toHaveFocus();
    expect(screen.getByRole('tabpanel', { name: 'Promoción' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Nombre')).not.toBeInTheDocument();
  });

  it('en un producto nuevo la pestaña Promoción está deshabilitada con la pista', async () => {
    montar(null);
    expect(await screen.findByRole('tab', { name: 'Promoción' })).toBeDisabled();
    expect(screen.getByText('Guarda el producto para agregar una promoción.')).toBeInTheDocument();
  });
});

describe('pestaña Promoción (PROMO-01, PROMO-02)', () => {
  it('sin promoción ofrece los dos tipos', async () => {
    montar(pulsera());
    const panel = within(await screen.findByRole('tabpanel', { name: 'Promoción' }));
    expect(panel.getByText('Este producto no tiene promoción.')).toBeInTheDocument();
    expect(panel.getByRole('button', { name: 'Lleva N, paga M' })).toBeInTheDocument();
    expect(panel.getByRole('button', { name: 'Precio por cantidad' })).toBeInTheDocument();
  });

  it('2x1 con el atajo: vista previa y guardar', async () => {
    const { fetch } = montar(pulsera(), { 'PUT /productos/p1/promocion': (c) => json(c) });
    const panel = within(await screen.findByRole('tabpanel', { name: 'Promoción' }));
    await userEvent.click(panel.getByRole('button', { name: 'Lleva N, paga M' }));
    await userEvent.click(panel.getByRole('button', { name: '3x2' }));
    expect(panel.getByLabelText('Lleva')).toHaveValue('3');
    expect(panel.getByLabelText('Paga')).toHaveValue('2');
    await userEvent.click(panel.getByRole('button', { name: '2x1' }));
    const filas = within(panel.getByRole('table', { name: 'Vista previa' })).getAllByRole('row').slice(1).map((f) => n(f.textContent));
    expect(filas[1]).toBe('2$ 15.000Ahorra $ 15.0002x1');
    expect(filas).toHaveLength(6);
    await userEvent.click(panel.getByRole('button', { name: 'Guardar promoción' }));
    await waitFor(() => expect(llamadas(fetch, 'PUT /productos/p1/promocion')).toHaveLength(1));
    expect(llamadas(fetch, 'PUT /productos/p1/promocion')[0]!.cuerpo).toEqual({ tipo: 'lleva_paga', lleva: 2, paga: 1, activa: true });
    expect(await screen.findByText('Promoción guardada.')).toBeInTheDocument();
    // Al guardar se vuelve a la lista de productos.
    expect(await screen.findByRole('heading', { name: 'Lista de productos' })).toBeInTheDocument();
  });

  it('escala: filas, precio por unidad, errores y guardar', async () => {
    const { fetch } = montar(pulsera(), { 'PUT /productos/p1/promocion': (c) => json(c) });
    const panel = within(await screen.findByRole('tabpanel', { name: 'Promoción' }));
    await userEvent.click(panel.getByRole('button', { name: 'Precio por cantidad' }));
    expect(n(panel.getByText(/^1 unidad/).textContent)).toBe('1 unidad · $ 15.000 (precio del producto)');
    await userEvent.type(panel.getByLabelText('Cantidad de la fila 1'), '2');
    await userEvent.type(panel.getByLabelText('Precio total de la fila 1'), '30000');
    expect(n(panel.getByText(/Debe costar menos/).textContent)).toBe('Debe costar menos de $ 30.000: máximo $ 29.999.');
    expect(panel.getByRole('button', { name: 'Guardar promoción' })).toBeDisabled();
    await userEvent.clear(panel.getByLabelText('Precio total de la fila 1'));
    await userEvent.type(panel.getByLabelText('Precio total de la fila 1'), '28000');
    expect(n(panel.getByTestId('por-unidad-1').textContent)).toBe('$ 14.000 c/u');
    await userEvent.click(panel.getByRole('button', { name: 'Agregar fila' }));
    await userEvent.type(panel.getByLabelText('Cantidad de la fila 2'), '2');
    expect(panel.getByText('Esa cantidad ya está en otra fila.')).toBeInTheDocument();
    await userEvent.clear(panel.getByLabelText('Cantidad de la fila 2'));
    await userEvent.type(panel.getByLabelText('Cantidad de la fila 2'), '3');
    await userEvent.type(panel.getByLabelText('Precio total de la fila 2'), '38000');
    const filas = within(panel.getByRole('table', { name: 'Vista previa' })).getAllByRole('row').slice(1).map((f) => n(f.textContent));
    expect(filas[3]).toBe('4$ 53.000Ahorra $ 7.0003 por $ 38.000 + 1 × $ 15.000');
    await userEvent.click(panel.getByRole('button', { name: 'Guardar promoción' }));
    await waitFor(() => expect(llamadas(fetch, 'PUT /productos/p1/promocion')).toHaveLength(1));
    expect(llamadas(fetch, 'PUT /productos/p1/promocion')[0]!.cuerpo).toEqual({
      tipo: 'escala', escala: [{ cantidad: 2, precio: 28000 }, { cantidad: 3, precio: 38000 }], activa: true,
    });
  });

  it('la escala tiene un solo encabezado visible y cada campo conserva su nombre completo', async () => {
    montar(pulsera());
    const panel = within(await screen.findByRole('tabpanel', { name: 'Promoción' }));
    await userEvent.click(panel.getByRole('button', { name: 'Precio por cantidad' }));
    await userEvent.click(panel.getByRole('button', { name: 'Agregar fila' }));
    const encabezado = panel.getByTestId('encabezado-escala');
    expect(encabezado.textContent).toBe('CantidadPrecio total');
    // Las etiquetas por fila quedan solo para lectores de pantalla: no se parten en dos líneas.
    for (const nombre of ['Cantidad de la fila 1', 'Precio total de la fila 1', 'Cantidad de la fila 2']) {
      expect(panel.getByText(nombre)).toHaveClass('sr-only');
      expect(panel.getByLabelText(nombre)).toBeInTheDocument();
    }
  });

    it('máximo 10 filas y se pueden quitar', async () => {
    montar(pulsera());
    const panel = within(await screen.findByRole('tabpanel', { name: 'Promoción' }));
    await userEvent.click(panel.getByRole('button', { name: 'Precio por cantidad' }));
    for (let k = 1; k < 10; k++) await userEvent.click(panel.getByRole('button', { name: 'Agregar fila' }));
    expect(panel.getByRole('button', { name: 'Agregar fila' })).toBeDisabled();
    await userEvent.click(panel.getByRole('button', { name: 'Quitar fila 10' }));
    expect(panel.queryByLabelText('Cantidad de la fila 10')).not.toBeInTheDocument();
    expect(panel.getByRole('button', { name: 'Agregar fila' })).toBeEnabled();
  });

  it('carga la promoción existente y el interruptor la desactiva', async () => {
    const { fetch } = montar(pulsera(PROMOS_DE_PRUEBA.pulseras), { 'PUT /productos/p1/promocion': (c) => json(c) });
    const panel = within(await screen.findByRole('tabpanel', { name: 'Promoción' }));
    expect(panel.getByLabelText('Precio total de la fila 2')).toHaveValue('38.000');
    const interruptor = panel.getByRole('switch', { name: 'Promoción activa' });
    expect(interruptor).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(interruptor);
    expect(interruptor).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(panel.getByRole('button', { name: 'Guardar promoción' }));
    await waitFor(() => expect(llamadas(fetch, 'PUT /productos/p1/promocion')[0]!.cuerpo).toMatchObject({ activa: false }));
    expect(await screen.findByRole('heading', { name: 'Lista de productos' })).toBeInTheDocument();
  });

  it('se quita con confirmación y vuelve a la lista', async () => {
    const { fetch } = montar(pulsera(PROMOS_DE_PRUEBA.pulseras), { 'DELETE /productos/p1/promocion': () => new Response(null, { status: 204 }) });
    const panel = within(await screen.findByRole('tabpanel', { name: 'Promoción' }));
    await userEvent.click(panel.getByRole('button', { name: 'Quitar promoción' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Quitar promoción' })).getByRole('button', { name: 'Quitar' }));
    await waitFor(() => expect(llamadas(fetch, 'DELETE /productos/p1/promocion')).toHaveLength(1));
    expect(await screen.findByText('Promoción quitada.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Lista de productos' })).toBeInTheDocument();
  });

  it('el error del servidor se muestra', async () => {
    montar(pulsera(), {
      'PUT /productos/p1/promocion': () => error('PROMOCION_INVALIDA', 'Cada paquete de la promoción debe costar menos que sus unidades a precio normal.', 400),
    });
    const panel = within(await screen.findByRole('tabpanel', { name: 'Promoción' }));
    await userEvent.click(panel.getByRole('button', { name: 'Lleva N, paga M' }));
    await userEvent.click(panel.getByRole('button', { name: 'Guardar promoción' }));
    expect(await panel.findByText(/Cada paquete de la promoción/)).toBeInTheDocument();
  });
});

describe('Datos: precio que choca con la escala (PROMO-01.3)', () => {
  it('muestra el aviso con enlace a la pestaña Promoción', async () => {
    montar(pulsera(PROMOS_DE_PRUEBA.pulseras), {
      'PATCH /productos/p1': () => error('PROMOCION_INVALIDA', 'Cada paquete de la promoción debe costar menos que sus unidades a precio normal.', 400),
    }, '/admin/productos/p1');
    const precio = await screen.findByLabelText('Precio');
    await userEvent.clear(precio);
    await userEvent.type(precio, '14000');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar producto' }));
    expect(await screen.findByText('La promoción tiene filas que quedarían más caras que el precio nuevo: ajústalas primero.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ir a Promoción' }));
    expect(screen.getByRole('tab', { name: 'Promoción' })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('lista de productos (PROMO-02.5)', () => {
  it('marca los que tienen promoción activa con texto', async () => {
    const lista: Producto[] = [
      { ...pulsera(PROMOS_DE_PRUEBA.pulseras), id: 'a', nombre: 'Pulsera' },
      { ...pulsera(PROMOS_DE_PRUEBA.dosPorUno), id: 'b', nombre: 'Gorra' },
      { ...pulsera(PROMOS_DE_PRUEBA.inactiva), id: 'c', nombre: 'Anillo' },
    ];
    montarConSesion(<ProductosPage />, { perfil: admin, ruta: '/admin/productos', rutas: { 'GET /productos': () => json(lista) } });
    expect(within(await screen.findByRole('listitem', { name: 'Pulsera' })).getByText('Promo')).toBeInTheDocument();
    expect(within(screen.getByRole('listitem', { name: 'Gorra' })).getByText('2x1')).toBeInTheDocument();
    const anillo = within(screen.getByRole('listitem', { name: 'Anillo' }));
    expect(anillo.queryByText('Promo')).not.toBeInTheDocument();
  });
});
