import { Hono } from 'hono';
import { esquemaMotivo, esquemaRegistrarVenta, esquemaResolverAnulacion } from '@caja/shared/esquemas';
import { tieneRol } from '@caja/shared/tipos';
import type { Entorno } from '../env';
import { ErrorApi, desdePostgrest } from '../lib/errores';
import { alFondo, enviarPendientes } from '../lib/notificar';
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

// ANUL-03.2: buscar una venta por número para registrar su devolución (RLS: el cajero solo ve las suyas).
ventas.get('/ventas', async (c) => {
  const numero = Number(c.req.query('numero'));
  if (!Number.isSafeInteger(numero) || numero <= 0) throw new ErrorApi('DATOS_INVALIDOS');
  const { data, error } = await c.get('db').from('ventas').select(COLUMNAS_VENTA).eq('numero', numero).maybeSingle();
  if (error) throw desdePostgrest(error);
  if (!data) throw new ErrorApi('NO_ENCONTRADO');
  const { data: turno } = await c.get('db').from('turnos').select('estado').eq('id', data.turno_id).maybeSingle();
  return c.json({ ...data, turno_estado: turno?.estado ?? null });
});

// Detalle de una venta: ítems para quien la ve; pagos solo para admin (TURNO-03.1, REP-01.4).
ventas.get('/ventas/:id', async (c) => {
  const id = idValido(c.req.param('id'));
  const db = c.get('db');
  const [venta, items, perfil] = await Promise.all([
    db.from('ventas').select(COLUMNAS_VENTA).eq('id', id).maybeSingle(),
    db.from('venta_items').select('id, producto_id, nombre_producto, cantidad, precio_lista, precio_unitario, subtotal, promocion').eq('venta_id', id).order('nombre_producto'),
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

// ANUL-02.1: cualquier rol solicita (el cajero, solo sobre sus ventas).
ventas.post('/ventas/:id/solicitar-anulacion', async (c) => {
  const id = idValido(c.req.param('id'));
  const { motivo } = validar(esquemaMotivo, await c.req.json());
  const { data, error } = await c.get('db').rpc('solicitar_anulacion', { p_venta_id: id, p_motivo: motivo });
  if (error) throw desdePostgrest(error);
  await alFondo(c, () => enviarPendientes(c.env, { venta_id: id })); // NOTIF-01.2, NOTIF-03.3
  return c.json(data);
});

// ANUL-02.3, ANUL-02.4 (la función exige admin)
ventas.post('/ventas/:id/resolver-anulacion', async (c) => {
  const id = idValido(c.req.param('id'));
  const { aprobar, motivo_rechazo } = validar(esquemaResolverAnulacion, await c.req.json());
  const { data, error } = await c.get('db').rpc('resolver_anulacion', { p_venta_id: id, p_aprobar: aprobar, p_motivo_rechazo: motivo_rechazo ?? undefined });
  if (error) throw desdePostgrest(error);
  return c.json(data);
});

ventas.post('/ventas/:id/anular', async (c) => {
  const id = idValido(c.req.param('id'));
  const { motivo } = validar(esquemaMotivo, await c.req.json());
  const { data, error } = await c.get('db').rpc('anular_venta', { p_venta_id: id, p_motivo: motivo });
  if (error) throw desdePostgrest(error);
  return c.json(data);
});
