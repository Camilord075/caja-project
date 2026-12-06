import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Producto } from '@caja/shared/tipos';
import { esperarTitulo, llamadas, montarConSesion } from '../../pruebas/montar';
import { error, json, perfilDePrueba, type RutasFalsas } from '../../pruebas/servidorFalso';
import { ProductoFormPage } from './ProductoFormPage';
import { ProductosPage } from './ProductosPage';

vi.mock('../../lib/imagenes', () => ({
  comprimirImagen: vi.fn(async () => ({ blob: new Blob([new Uint8Array(100)], { type: 'image/webp' }), tipo: 'image/webp' })),
}));

const admin = perfilDePrueba({ rol: 'admin', usuario: 'admin1' });
const catalogo: Producto[] = [
  { id: 'p1', nombre: 'Empanada de carne', categoria: 'Comida', precio: 3500, activo: true, foto_url: 'http://x/productos/p1/a.webp', existencias: 100, promocion: null },
  { id: 'p2', nombre: 'Jugo de limón', categoria: 'Bebidas', precio: 4000, activo: true, foto_url: null, existencias: 100, promocion: null },
  { id: 'p3', nombre: 'Café viejo', categoria: 'Bebidas', precio: 1500, activo: false, foto_url: null, existencias: 100, promocion: null },
];

beforeEach(() => vi.clearAllMocks());

function montarLista(rutas: RutasFalsas = {}) {
  return montarConSesion(<ProductosPage />, {
    perfil: admin,
    ruta: '/admin/productos',
    rutas: { 'GET /productos': () => json(catalogo), ...rutas },
  });
}

const nombres = () => screen.getAllByRole('listitem').map((li) => within(li).getByRole('heading').textContent);

describe('ProductosPage (PROD-05)', () => {
  it('lista todos (activos e inactivos) pidiendo todos=1', async () => {
    const { fetch } = montarLista();
    await esperarTitulo('Productos');
    await screen.findByText('Empanada de carne');
    expect(nombres()).toEqual(['Empanada de carne', 'Jugo de limón', 'Café viejo']);
    expect(llamadas(fetch, 'GET /productos')[0]!.url.searchParams.get('todos')).toBe('1');
    expect(within(screen.getByRole('listitem', { name: 'Café viejo' })).getByText('Inactivo')).toBeInTheDocument();
  });

  it('busca sin importar tildes y filtra por categoría y estado', async () => {
    montarLista();
    await screen.findByText('Empanada de carne');
    await userEvent.type(screen.getByLabelText('Buscar'), 'LIMON');
    expect(nombres()).toEqual(['Jugo de limón']);
    await userEvent.clear(screen.getByLabelText('Buscar'));
    await userEvent.selectOptions(screen.getByLabelText('Categoría'), 'Bebidas');
    expect(nombres()).toEqual(['Jugo de limón', 'Café viejo']);
    await userEvent.selectOptions(screen.getByLabelText('Estado'), 'inactivos');
    expect(nombres()).toEqual(['Café viejo']);
  });

  it('muestra la inicial cuando no hay foto (PROD-03.5)', async () => {
    montarLista();
    const jugo = await screen.findByRole('listitem', { name: 'Jugo de limón' });
    expect(within(jugo).getByText('J')).toBeInTheDocument();
    const empanada = screen.getByRole('listitem', { name: 'Empanada de carne' });
    expect(within(empanada).getByRole('img', { hidden: true })).toHaveAttribute('src', 'http://x/productos/p1/a.webp');
  });

  it('desactiva un producto (PROD-02)', async () => {
    const { fetch } = montarLista({ 'PATCH /productos/p2': () => json({ ...catalogo[1], activo: false }) });
    const jugo = await screen.findByRole('listitem', { name: 'Jugo de limón' });
    await userEvent.click(within(jugo).getByRole('button', { name: 'Desactivar' }));
    await waitFor(() => expect(llamadas(fetch, 'PATCH /productos/p2')[0]!.cuerpo).toEqual({ activo: false }));
  });
});

function montarFormulario(url: string, rutas: RutasFalsas = {}) {
  return montarConSesion(<ProductoFormPage />, {
    perfil: admin,
    ruta: url === '/admin/productos/nuevo' ? '/admin/productos/nuevo' : '/admin/productos/:id',
    url,
    otras: { '/admin/productos': <h1>Lista de productos</h1> },
    rutas: {
      'GET /productos': () => json(catalogo),
      'GET /productos/categorias': () => json(['Bebidas', 'Comida']),
      ...rutas,
    },
  });
}

describe('ProductoFormPage: crear (PROD-01)', () => {
  it('valida con las reglas compartidas', async () => {
    const { fetch } = montarFormulario('/admin/productos/nuevo');
    await esperarTitulo('Nuevo producto');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar producto' }));
    expect(await screen.findByText('Escribe un nombre de 1 a 80 caracteres.')).toBeInTheDocument();
    expect(screen.getByText('El precio debe ser un número entero mayor que cero.')).toBeInTheDocument();
    expect(llamadas(fetch, 'POST /productos')).toHaveLength(0);
  });

  it('sugiere las categorías existentes (PROD-04)', async () => {
    montarFormulario('/admin/productos/nuevo');
    await esperarTitulo('Nuevo producto');
    const campo = screen.getByLabelText('Categoría');
    const lista = document.getElementById(campo.getAttribute('list')!)!;
    await waitFor(() => expect([...lista.querySelectorAll('option')].map((o) => o.value)).toEqual(['Bebidas', 'Comida']));
  });

  it('crea el producto con id del cliente, sube la foto y vuelve a la lista', async () => {
    const { fetch } = montarFormulario('/admin/productos/nuevo', {
      'POST /productos': (cuerpo) => json({ ...(cuerpo as object), foto_url: null }, 201),
      'PUT /productos/:id/foto': () => json({ ...catalogo[0] }),
    });
    await esperarTitulo('Nuevo producto');
    await userEvent.type(screen.getByLabelText('Nombre'), 'Arepa de choclo');
    await userEvent.type(screen.getByLabelText('Categoría'), 'Comida');
    await userEvent.type(screen.getByLabelText('Precio'), '6000');
    await userEvent.upload(screen.getByLabelText('Foto'), new File(['x'], 'arepa.jpg', { type: 'image/jpeg' }));
    expect(await screen.findByText('Foto lista para subir.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Guardar producto' }));

    await esperarTitulo('Lista de productos');
    const [creado] = llamadas(fetch, 'POST /productos');
    expect(creado!.cuerpo).toEqual({ id: expect.stringMatching(/^[0-9a-f-]{36}$/), nombre: 'Arepa de choclo', categoria: 'Comida', precio: 6000, activo: true });
    const subida = fetch.mock.calls.find(([u, i]) => String(u).endsWith(`/productos/${creado!.cuerpo.id}/foto`) && i?.method === 'PUT')!;
    expect((subida[1]!.body as Blob).type).toBe('image/webp');
    expect(new Headers(subida[1]!.headers).get('Content-Type')).toBe('image/webp');
  });

  it('envía las existencias iniciales si se indican (INV-01.2)', async () => {
    const { fetch } = montarFormulario('/admin/productos/nuevo', {
      'POST /productos': (cuerpo) => json({ ...(cuerpo as object), foto_url: null, existencias: 12, promocion: null }, 201),
    });
    await esperarTitulo('Nuevo producto');
    await userEvent.type(screen.getByLabelText('Nombre'), 'Pandebono');
    await userEvent.type(screen.getByLabelText('Categoría'), 'Comida');
    await userEvent.type(screen.getByLabelText('Precio'), '2500');
    await userEvent.type(screen.getByLabelText('Existencias iniciales'), '12');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar producto' }));
    await esperarTitulo('Lista de productos');
    expect(llamadas(fetch, 'POST /productos')[0]!.cuerpo).toMatchObject({ nombre: 'Pandebono', existencias_iniciales: 12 });
  });

  it('advierte si ya existe un producto activo con el mismo nombre (PROD-01.6)', async () => {
    const { fetch } = montarFormulario('/admin/productos/nuevo', {
      'POST /productos': (cuerpo) => json({ ...(cuerpo as object), foto_url: null }, 201),
    });
    await esperarTitulo('Nuevo producto');
    await userEvent.type(screen.getByLabelText('Nombre'), 'EMPANADA DE CARNE');
    await userEvent.type(screen.getByLabelText('Categoría'), 'Comida');
    await userEvent.type(screen.getByLabelText('Precio'), '3500');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar producto' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Nombre repetido' });
    expect(dialogo).toHaveTextContent('Ya existe un producto activo llamado «Empanada de carne»');
    expect(llamadas(fetch, 'POST /productos')).toHaveLength(0);
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Guardar de todos modos' }));
    await esperarTitulo('Lista de productos');
    expect(llamadas(fetch, 'POST /productos')).toHaveLength(1);
  });

  it('si la foto falla, el producto queda guardado y se avisa', async () => {
    montarFormulario('/admin/productos/nuevo', {
      'POST /productos': (cuerpo) => json({ ...(cuerpo as object), foto_url: null }, 201),
    });
    await esperarTitulo('Nuevo producto');
    await userEvent.type(screen.getByLabelText('Nombre'), 'Pandebono');
    await userEvent.type(screen.getByLabelText('Categoría'), 'Comida');
    await userEvent.type(screen.getByLabelText('Precio'), '2000');
    await userEvent.upload(screen.getByLabelText('Foto'), new File(['x'], 'p.jpg', { type: 'image/jpeg' }));
    // La ruta PUT no está simulada → 404
    await userEvent.click(screen.getByRole('button', { name: 'Guardar producto' }));
    expect(await screen.findByText(/El producto quedó guardado, pero la foto no se pudo subir/)).toBeInTheDocument();
  });
});

describe('ProductoFormPage: editar', () => {
  it('carga el producto y envía solo lo que cambió', async () => {
    const { fetch } = montarFormulario('/admin/productos/p2', {
      'GET /productos/p2': () => json(catalogo[1]),
      'PATCH /productos/p2': (cuerpo) => json({ ...catalogo[1], ...(cuerpo as object) }),
    });
    await esperarTitulo('Editar producto');
    const precio = await screen.findByDisplayValue('4.000');
    await userEvent.clear(precio);
    await userEvent.type(precio, '4500');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar producto' }));
    await esperarTitulo('Lista de productos');
    expect(llamadas(fetch, 'PATCH /productos/p2')[0]!.cuerpo).toEqual({ precio: 4500 });
  });

  it('muestra las existencias en solo lectura, con enlace a Inventario (INV-01.3)', async () => {
    const { fetch } = montarFormulario('/admin/productos/p2', { 'GET /productos/p2': () => json(catalogo[1]) });
    await esperarTitulo('Editar producto');
    expect(await screen.findByTestId('existencias-producto')).toHaveTextContent('Existencias: 100');
    expect(screen.queryByLabelText('Existencias iniciales')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Gestionar en Inventario' })).toHaveAttribute('href', '/inventario');
    expect(llamadas(fetch, 'PATCH /productos/p2')).toHaveLength(0);
  });

  it('quita la foto existente', async () => {
    const { fetch } = montarFormulario('/admin/productos/p1', {
      'GET /productos/p1': () => json(catalogo[0]),
      'DELETE /productos/p1/foto': () => json({ ...catalogo[0], foto_url: null }),
    });
    await esperarTitulo('Editar producto');
    await userEvent.click(await screen.findByRole('button', { name: 'Quitar foto' }));
    await userEvent.click(screen.getByRole('button', { name: 'Guardar producto' }));
    await esperarTitulo('Lista de productos');
    expect(llamadas(fetch, 'DELETE /productos/p1/foto')).toHaveLength(1);
    expect(llamadas(fetch, 'PATCH /productos/p1')).toHaveLength(0);
  });

  it('un producto inexistente muestra el error', async () => {
    montarFormulario('/admin/productos/zz', { 'GET /productos/zz': () => error('NO_ENCONTRADO', 'No se encontró el registro.', 404) });
    expect(await screen.findByText('No se encontró el registro.')).toBeInTheDocument();
  });
});
