import { Hono } from 'hono';
import { esquemaMovimiento, esquemaRevisarMovimiento } from '@caja/shared/esquemas';
import type { Entorno } from '../env';
import { ErrorApi, desdePostgrest } from '../lib/errores';
import { alFondo, enviarPendientes } from '../lib/notificar';
import { desdeStorage, leerImagen } from '../lib/imagenes';
import { subDelToken } from '../lib/jwt';
import { validar } from '../lib/validar';
import { autenticacion } from '../middleware/autenticacion';
import { COLUMNAS_MOVIMIENTO, COLUMNAS_VENTA, idValido } from './turnos';

export const movimientos = new Hono<Entorno>();
for (const ruta of ['/recibos', '/movimientos', '/movimientos/*', '/mis-solicitudes']) movimientos.use(ruta, autenticacion);

// MOV-01.3: recibo en el bucket privado, en la carpeta del usuario (la RLS de Storage lo exige).
movimientos.post('/recibos', async (c) => {
  const { bytes, tipo, extension } = await leerImagen(c.req.raw);
  const ruta = `${subDelToken(c.get('token'))}/${crypto.randomUUID()}.${extension}`;
  const { error } = await c.get('db').storage.from('recibos').upload(ruta, bytes, { contentType: tipo, upsert: false });
  if (error) throw desdeStorage(error);
  return c.json({ soporte_path: ruta }, 201);
});

// MOV-01, MOV-02, MOV-04, ANUL-03.2
movimientos.post('/movimientos', async (c) => {
  const d = validar(esquemaMovimiento, await c.req.json());
  const { data, error } = await c.get('db').rpc('registrar_movimiento', {
    p_tipo: d.tipo,
    p_concepto: d.concepto,
    p_monto: d.monto,
    p_metodo: d.metodo,
    p_soporte_path: d.soporte_path ?? undefined,
    p_venta_devuelta_id: d.venta_devuelta_id ?? undefined,
  });
  if (error) throw desdePostgrest(error);
  // NOTIF-01.1, NOTIF-03.3: solo el egreso que queda esperando revisión.
  if (data.tipo === 'egreso' && data.estado === 'pendiente') await alFondo(c, () => enviarPendientes(c.env, { movimiento_id: data.id }));
  return c.json(data, 201);
});

// MOV-03 (la función exige admin)
movimientos.post('/movimientos/:id/revisar', async (c) => {
  const id = idValido(c.req.param('id'));
  const { aprobar, motivo } = validar(esquemaRevisarMovimiento, await c.req.json());
  const { data, error } = await c.get('db').rpc('revisar_movimiento', { p_movimiento_id: id, p_aprobar: aprobar, p_motivo: motivo ?? undefined });
  if (error) throw desdePostgrest(error);
  return c.json(data);
});

// MOV-05: URL firmada de 10 minutos; RLS de movimientos y de Storage deciden quién la obtiene.
movimientos.get('/movimientos/:id/recibo', async (c) => {
  const id = idValido(c.req.param('id'));
  const db = c.get('db');
  const { data, error } = await db.from('movimientos').select('soporte_path').eq('id', id).maybeSingle();
  if (error) throw desdePostgrest(error);
  if (!data?.soporte_path) throw new ErrorApi('NO_ENCONTRADO');
  const firmada = await db.storage.from('recibos').createSignedUrl(data.soporte_path, 600);
  if (firmada.error || !firmada.data) throw new ErrorApi('NO_ENCONTRADO');
  return c.json({ url: firmada.data.signedUrl });
});

// REP-05.2: mis egresos y mis solicitudes de anulación de los últimos 30 días.
movimientos.get('/mis-solicitudes', async (c) => {
  const yo = subDelToken(c.get('token'));
  const desde = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
  const db = c.get('db');
  const [egresos, anulaciones] = await Promise.all([
    db.from('movimientos').select(COLUMNAS_MOVIMIENTO).eq('registrado_por', yo).eq('tipo', 'egreso').gte('creado_en', desde)
      .order('creado_en', { ascending: false }).limit(100),
    db.from('ventas').select(COLUMNAS_VENTA).eq('solicitada_por', yo).gte('solicitada_en', desde)
      .order('solicitada_en', { ascending: false }).limit(100),
  ]);
  if (egresos.error) throw desdePostgrest(egresos.error);
  if (anulaciones.error) throw desdePostgrest(anulaciones.error);
  return c.json({ egresos: egresos.data, anulaciones: anulaciones.data });
});
