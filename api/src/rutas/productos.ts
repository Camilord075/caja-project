import { Hono } from 'hono';
import { z } from 'zod';
import { esquemaActualizarProducto, esquemaProducto, esquemaPromocion } from '@caja/shared/esquemas';
import type { FilaEscala, Promocion } from '@caja/shared/promociones';
import type { Producto } from '@caja/shared/tipos';
import type { Json } from '@caja/shared/database';
import type { Bindings, ClienteDb, Entorno } from '../env';
import { ErrorApi, desdePostgrest } from '../lib/errores';
import { desdeStorage, leerImagen } from '../lib/imagenes';
import { validar } from '../lib/validar';
import { autenticacion } from '../middleware/autenticacion';
import { requiereRol } from '../middleware/rol';

// La promoción viaja embebida (relación 1 a 1 por producto_id): objeto o null (PROMO-04, design.md §18.5).
export const COLUMNAS_PROMOCION = 'tipo, lleva, paga, escala, activa';
export const COLUMNAS_PRODUCTO = `id, nombre, categoria, precio, activo, foto_path, existencias, promocion:promociones(${COLUMNAS_PROMOCION})`;

interface FilaProducto {
  id: string;
  nombre: string;
  categoria: string;
  precio: number;
  activo: boolean;
  foto_path: string | null;
  existencias: number;
  promocion: FilaPromocion | FilaPromocion[] | null;
}

interface FilaPromocion {
  tipo: string;
  lleva: number | null;
  paga: number | null;
  escala: unknown;
  activa: boolean;
}

export function aPromocion(f: FilaPromocion | FilaPromocion[] | null | undefined): Promocion | null {
  const fila = Array.isArray(f) ? f[0] : f;
  if (!fila) return null;
  return {
    tipo: fila.tipo as Promocion['tipo'],
    lleva: fila.lleva,
    paga: fila.paga,
    escala: (fila.escala as FilaEscala[] | null) ?? null,
    activa: fila.activa,
  };
}

export function urlFoto(env: Bindings, ruta: string | null): string | null {
  return ruta ? `${env.SUPABASE_URL}/storage/v1/object/public/productos/${ruta}` : null;
}

export function aProducto(env: Bindings, f: FilaProducto): Producto {
  const { foto_path, promocion, ...resto } = f;
  return { ...resto, foto_url: urlFoto(env, foto_path), promocion: aPromocion(promocion) };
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
  // existencias_iniciales no es columna: se registra como entrada de inventario (INV-01.2). Si la entrada falla,
  // el producto queda creado con 0 y se responde el error; el admin lo carga desde Inventario (design.md §15.6).
  const { existencias_iniciales, ...datos } = validar(esquemaProducto, await c.req.json());
  const db = c.get('db');
  const { data, error } = await db.from('productos').insert(datos).select(COLUMNAS_PRODUCTO).single();
  if (error) throw desdePostgrest(error);
  if (existencias_iniciales) {
    const entrada = await db.rpc('registrar_entrada', { p_producto_id: data.id, p_cantidad: existencias_iniciales, p_nota: 'Existencias iniciales' });
    if (entrada.error) throw desdePostgrest(entrada.error);
    return c.json(aProducto(c.env, { ...data, existencias: existencias_iniciales }), 201);
  }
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

// PROMO-02: la función SQL exige admin, bloquea el producto, valida contra el precio y audita.
productos.put('/productos/:id/promocion', requiereRol('admin'), async (c) => {
  const id = idProducto(c.req.param('id'));
  const promo = validar(esquemaPromocion, await c.req.json());
  const { data, error } = await c.get('db').rpc('guardar_promocion', {
    p_producto_id: id,
    p_tipo: promo.tipo,
    // null en lleva/paga (escala) o en escala (lleva_paga): la función SQL los recibe como null.
    p_lleva: promo.lleva as number,
    p_paga: promo.paga as number,
    p_escala: promo.escala as unknown as Json,
    p_activa: promo.activa,
  });
  if (error) throw desdePostgrest(error);
  return c.json(aPromocion(data as FilaPromocion));
});

productos.delete('/productos/:id/promocion', requiereRol('admin'), async (c) => {
  const id = idProducto(c.req.param('id'));
  const { error } = await c.get('db').rpc('quitar_promocion', { p_producto_id: id });
  if (error) throw desdePostgrest(error);
  return c.body(null, 204);
});

// PROD-03: foto comprimida en el navegador; nombre único por subida para caché larga.
productos.put('/productos/:id/foto', requiereRol('admin'), async (c) => {
  const id = idProducto(c.req.param('id'));
  const db = c.get('db');
  const anterior = await leerProducto(db, id);
  const { bytes, tipo, extension } = await leerImagen(c.req.raw);

  const ruta = `${id}/${crypto.randomUUID()}.${extension}`;
  const bucket = db.storage.from('productos');
  const subida = await bucket.upload(ruta, bytes, { contentType: tipo, cacheControl: '31536000', upsert: false });
  if (subida.error) throw desdeStorage(subida.error);

  const { data, error } = await db.from('productos').update({ foto_path: ruta }).eq('id', id).select(COLUMNAS_PRODUCTO).single();
  if (error) {
    await bucket.remove([ruta]);
    throw desdePostgrest(error);
  }
  if (anterior.foto_path) await borrarSinFallar(db, anterior.foto_path);
  return c.json(aProducto(c.env, data));
});

productos.delete('/productos/:id/foto', requiereRol('admin'), async (c) => {
  const id = idProducto(c.req.param('id'));
  const db = c.get('db');
  const anterior = await leerProducto(db, id);
  const { data, error } = await db.from('productos').update({ foto_path: null }).eq('id', id).select(COLUMNAS_PRODUCTO).single();
  if (error) throw desdePostgrest(error);
  if (anterior.foto_path) await borrarSinFallar(db, anterior.foto_path);
  return c.json(aProducto(c.env, data));
});

/** Borra la foto anterior; si falla solo queda un archivo huérfano, no se interrumpe la operación. */
async function borrarSinFallar(db: ClienteDb, ruta: string) {
  const { error } = await db.storage.from('productos').remove([ruta]);
  if (error) console.error(JSON.stringify({ aviso: 'no se pudo borrar la foto anterior', ruta }));
}
