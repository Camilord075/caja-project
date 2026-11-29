import { Hono } from 'hono';
import { esquemaRegistrarVenta } from '@caja/shared/esquemas';
import { tieneRol } from '@caja/shared/tipos';
import type { Entorno } from '../env';
import { ErrorApi, desdePostgrest } from '../lib/errores';
import { subDelToken } from '../lib/jwt';
import { leerPerfil } from '../lib/perfiles';
import { validar } from '../lib/validar';
import { autenticacion } from '../middleware/autenticacion';
import { COLUMNAS_VENTA, idValido } from './turnos';

export const ventas = new Hono<Entorno>();
ventas.use('/ventas', autenticacion);
ventas.use('/ventas/*', autenticacion);

// VENTA-03..06: la función SQL valida y escribe todo en una transacción.
ventas.post('/ventas', async (c) => {
  const { clave, items, pagos } = validar(esquemaRegistrarVenta, await c.req.json());
  const { data, error } = await c.get('db').rpc('registrar_venta', { p_clave: clave, p_items: items, p_pagos: pagos });
  if (error) throw desdePostgrest(error);
  const r = data as { repetida: boolean };
  return c.json(data, r.repetida ? 200 : 201);
});

// Detalle de una venta: ítems para quien la ve; pagos solo para admin (TURNO-03.1, REP-01.4).
ventas.get('/ventas/:id', async (c) => {
  const id = idValido(c.req.param('id'));
  const db = c.get('db');
  const [venta, items, perfil] = await Promise.all([
    db.from('ventas').select(COLUMNAS_VENTA).eq('id', id).maybeSingle(),
    db.from('venta_items').select('id, producto_id, nombre_producto, cantidad, precio_unitario, subtotal').eq('venta_id', id).order('nombre_producto'),
    leerPerfil(db, subDelToken(c.get('token'))),
  ]);
  if (venta.error) throw desdePostgrest(venta.error);
  if (items.error) throw desdePostgrest(items.error);
  if (!venta.data) throw new ErrorApi('NO_ENCONTRADO');

  if (!tieneRol(perfil.rol, 'admin')) return c.json({ ...venta.data, items: items.data });
  const pagos = await db.from('pagos').select('id, metodo, subtipo, monto, referencia').eq('venta_id', id);
  if (pagos.error) throw desdePostgrest(pagos.error);
  return c.json({ ...venta.data, items: items.data, pagos: pagos.data });
});
