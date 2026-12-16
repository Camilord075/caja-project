import { Hono } from 'hono';
import { esquemaAjustes } from '@caja/shared/esquemas';
import type { Ajustes } from '@caja/shared/tipos';
import type { Entorno } from '../env';
import { desdePostgrest } from '../lib/errores';
import { validar } from '../lib/validar';
import { autenticacion } from '../middleware/autenticacion';
import { requiereRol } from '../middleware/rol';

/** Ajustes globales (VENTA-09, design.md §20.4). La base vuelve a exigir superadmin al cambiarlos. */
export const ajustes = new Hono<Entorno>();
ajustes.use('/ajustes', autenticacion);

// VENTA-09.4: la pantalla de venta lo lee con cualquier rol.
ajustes.get('/ajustes', async (c) => {
  const { data, error } = await c.get('db').rpc('ajustes_vigentes');
  if (error) throw desdePostgrest(error);
  return c.json(data as unknown as Ajustes);
});

// VENTA-09.2
ajustes.put('/ajustes', requiereRol('superadmin'), async (c) => {
  const { permitir_aumento } = validar(esquemaAjustes, await c.req.json());
  const { data, error } = await c.get('db').rpc('cambiar_ajustes', { p_permitir_aumento: permitir_aumento });
  if (error) throw desdePostgrest(error);
  return c.json(data as unknown as Ajustes);
});
