import { Hono } from 'hono';
import { z } from 'zod';
import { esquemaAjuste, esquemaEntrada } from '@caja/shared/esquemas';
import type { Entorno } from '../env';
import { desdePostgrest } from '../lib/errores';
import { esFueraDeRango, rangoPagina, responderPagina } from '../lib/paginacion';
import { validar } from '../lib/validar';
import { autenticacion } from '../middleware/autenticacion';
import { requiereRol } from '../middleware/rol';

/** Inventario (INV-02, INV-03.4). Las funciones SQL vuelven a exigir admin; requiereRol responde rápido al cajero. */
export const inventario = new Hono<Entorno>();
inventario.use('/inventario/*', autenticacion, requiereRol('admin'));

inventario.post('/inventario/entradas', async (c) => {
  const { producto_id, cantidad, nota } = validar(esquemaEntrada, await c.req.json());
  const { data, error } = await c.get('db').rpc('registrar_entrada', { p_producto_id: producto_id, p_cantidad: cantidad, p_nota: nota });
  if (error) throw desdePostgrest(error);
  return c.json(data);
});

inventario.post('/inventario/ajustes', async (c) => {
  const { producto_id, conteo, motivo } = validar(esquemaAjuste, await c.req.json());
  const { data, error } = await c.get('db').rpc('ajustar_existencias', { p_producto_id: producto_id, p_conteo: conteo, p_motivo: motivo });
  if (error) throw desdePostgrest(error);
  return c.json(data);
});

const esquemaHistorial = z.object({ producto_id: z.uuid({ error: 'DATOS_INVALIDOS' }) });
type Uno<T> = T | T[] | null;
const uno = <T>(x: Uno<T>): T | null => (Array.isArray(x) ? (x[0] ?? null) : x);

inventario.get('/inventario/movimientos', async (c) => {
  const { producto_id } = validar(esquemaHistorial, { producto_id: c.req.query('producto_id') });
  const { desde, hasta } = rangoPagina(c.req.query('pagina'));
  const { data, error, count } = await c
    .get('db')
    .from('inventario_movimientos')
    .select('id, tipo, cantidad, existencias_despues, nota, creado_en, usuario:perfiles(nombre), venta:ventas(numero)', { count: 'exact' })
    .eq('producto_id', producto_id)
    .order('creado_en', { ascending: false })
    .order('id', { ascending: false })
    .range(desde, hasta);
  if (error && esFueraDeRango(error)) return responderPagina(c, [], count);
  if (error) throw desdePostgrest(error);
  return responderPagina(
    c,
    data.map(({ usuario, venta, ...m }) => ({ ...m, usuario: uno(usuario)?.nombre ?? '', venta_numero: uno(venta)?.numero ?? null })),
    count,
  );
});
