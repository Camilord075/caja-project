import { Hono } from 'hono';
import { z } from 'zod';
import { esquemaActualizarProducto, esquemaProducto } from '@caja/shared/esquemas';
import type { Producto } from '@caja/shared/tipos';
import type { Bindings, ClienteDb, Entorno } from '../env';
import { ErrorApi, desdePostgrest } from '../lib/errores';
import { validar } from '../lib/validar';
import { autenticacion } from '../middleware/autenticacion';
import { requiereRol } from '../middleware/rol';

export const COLUMNAS_PRODUCTO = 'id, nombre, categoria, precio, activo, foto_path';

interface FilaProducto {
  id: string;
  nombre: string;
  categoria: string;
  precio: number;
  activo: boolean;
  foto_path: string | null;
}

export function urlFoto(env: Bindings, ruta: string | null): string | null {
  return ruta ? `${env.SUPABASE_URL}/storage/v1/object/public/productos/${ruta}` : null;
}

export function aProducto(env: Bindings, f: FilaProducto): Producto {
  const { foto_path, ...resto } = f;
  return { ...resto, foto_url: urlFoto(env, foto_path) };
}

export async function leerProducto(db: ClienteDb, id: string): Promise<FilaProducto> {
  const { data, error } = await db.from('productos').select(COLUMNAS_PRODUCTO).eq('id', id).maybeSingle();
  if (error) throw desdePostgrest(error);
  if (!data) throw new ErrorApi('NO_ENCONTRADO');
  return data;
}

export const idProducto = (id: string) => validar(z.object({ id: z.uuid({ error: 'DATOS_INVALIDOS' }) }), { id }).id;

const esquemaFiltros = z.object({
  todos: z.literal('1').optional().catch(undefined),
  q: z.string().trim().max(80).optional().catch(undefined),
  categoria: z.string().trim().max(40).optional().catch(undefined),
});

export const productos = new Hono<Entorno>();
productos.use('/productos', autenticacion);
productos.use('/productos/*', autenticacion);

// VENTA-01.1, PROD-05. RLS: el cajero nunca ve inactivos (PROD-02.2), aunque pida todos=1.
productos.get('/productos', async (c) => {
  const { todos, q, categoria } = esquemaFiltros.parse(c.req.query());
  let consulta = c.get('db').from('productos').select(COLUMNAS_PRODUCTO).order('categoria').order('nombre');
  if (!todos) consulta = consulta.eq('activo', true);
  if (categoria) consulta = consulta.eq('categoria', categoria);
  if (q) consulta = consulta.ilike('nombre', `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`);
  const { data, error } = await consulta;
  if (error) throw desdePostgrest(error);
  return c.json(data.map((f) => aProducto(c.env, f)));
});

// PROD-04: sugerencias de categoría
productos.get('/productos/categorias', async (c) => {
  const { data, error } = await c.get('db').from('productos').select('categoria');
  if (error) throw desdePostgrest(error);
  const unicas = [...new Set(data.map((f) => f.categoria))].sort((a, b) => a.localeCompare(b, 'es'));
  return c.json(unicas);
});

productos.get('/productos/:id', async (c) => {
  return c.json(aProducto(c.env, await leerProducto(c.get('db'), idProducto(c.req.param('id')))));
});

// PROD-01: escritura directa con RLS de admin; los triggers auditan y fijan actualizado_en.
productos.post('/productos', requiereRol('admin'), async (c) => {
  const datos = validar(esquemaProducto, await c.req.json());
  const { data, error } = await c.get('db').from('productos').insert(datos).select(COLUMNAS_PRODUCTO).single();
  if (error) throw desdePostgrest(error);
  return c.json(aProducto(c.env, data), 201);
});

productos.patch('/productos/:id', requiereRol('admin'), async (c) => {
  const id = idProducto(c.req.param('id'));
  const cambios = validar(esquemaActualizarProducto, await c.req.json());
  const { data, error } = await c.get('db').from('productos').update(cambios).eq('id', id).select(COLUMNAS_PRODUCTO).maybeSingle();
  if (error) throw desdePostgrest(error);
  if (!data) throw new ErrorApi('NO_ENCONTRADO');
  return c.json(aProducto(c.env, data));
});
