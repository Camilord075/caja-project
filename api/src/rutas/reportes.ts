import { Hono } from 'hono';
import type { Entorno } from '../env';
import { desdePostgrest } from '../lib/errores';
import { autenticacion } from '../middleware/autenticacion';

export const reportes = new Hono<Entorno>();
reportes.use('/pendientes', autenticacion);
reportes.use('/pendientes/*', autenticacion);

// REP-01.1 (las funciones SQL exigen admin)
reportes.get('/pendientes', async (c) => {
  const { data, error } = await c.get('db').rpc('bandeja_pendientes');
  if (error) throw desdePostgrest(error);
  return c.json(data);
});

// REP-01.2
reportes.get('/pendientes/contador', async (c) => {
  const { data, error } = await c.get('db').rpc('contar_pendientes');
  if (error) throw desdePostgrest(error);
  return c.json({ total: data });
});
