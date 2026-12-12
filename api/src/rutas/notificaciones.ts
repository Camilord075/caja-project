import { Hono } from 'hono';
import { esquemaMarcarLeidas, esquemaQuitarSuscripcion, esquemaSuscripcionPush } from '@caja/shared/esquemas';
import type { Entorno } from '../env';
import { desdePostgrest } from '../lib/errores';
import { validar } from '../lib/validar';
import { autenticacion } from '../middleware/autenticacion';
import { idValido } from './turnos';

/** Notificaciones a los admins y suscripciones push (NOTIF, design.md §19.5). Las funciones SQL exigen admin. */
export const notificaciones = new Hono<Entorno>();
for (const ruta of ['/notificaciones', '/notificaciones/*', '/push/*']) notificaciones.use(ruta, autenticacion);

// NOTIF-02.3
notificaciones.get('/notificaciones', async (c) => {
  const { data, error } = await c.get('db').rpc('mis_notificaciones', { p_limite: 30 });
  if (error) throw desdePostgrest(error);
  return c.json(data);
});

// NOTIF-02.4..5 (antes que /:id para que no la capture)
notificaciones.post('/notificaciones/leidas', async (c) => {
  const { ids } = validar(esquemaMarcarLeidas, await c.req.json());
  const { data, error } = await c.get('db').rpc('marcar_notificaciones_leidas', ids ? { p_ids: ids } : {});
  if (error) throw desdePostgrest(error);
  return c.json({ cambiadas: data });
});

// NOTIF-04: Pendientes la consulta al llegar desde un toque.
notificaciones.get('/notificaciones/:id', async (c) => {
  const id = idValido(c.req.param('id'));
  const { data, error } = await c.get('db').rpc('notificacion', { p_id: id });
  if (error) throw desdePostgrest(error);
  return c.json(data);
});

// NOTIF-05.3: el frontend obtiene la llave pública aquí, sin variables de entorno nuevas.
notificaciones.get('/push/llave', (c) => c.json({ llave_publica: c.env.VAPID_PUBLIC_KEY || null }));

// NOTIF-03.1
notificaciones.put('/push/suscripcion', async (c) => {
  const { endpoint, keys } = validar(esquemaSuscripcionPush, await c.req.json());
  const { error } = await c.get('db').rpc('guardar_suscripcion_push', { p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth });
  if (error) throw desdePostgrest(error);
  return c.body(null, 204);
});

// NOTIF-03.8: cualquier usuario autenticado (lo llama el cerrar sesión).
notificaciones.delete('/push/suscripcion', async (c) => {
  const { endpoint } = validar(esquemaQuitarSuscripcion, await c.req.json());
  const { error } = await c.get('db').rpc('borrar_suscripcion_push', { p_endpoint: endpoint });
  if (error) throw desdePostgrest(error);
  return c.body(null, 204);
});
