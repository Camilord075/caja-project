import { Hono } from 'hono';
import { z } from 'zod';
import { esquemaAbrirTurno, esquemaCerrarTurno, esquemaRango } from '@caja/shared/esquemas';
import type { Entorno } from '../env';
import { desdePostgrest } from '../lib/errores';
import { finDiaExclusivo, inicioDia } from '../lib/fechas';
import { esFueraDeRango, rangoPagina, responderPagina } from '../lib/paginacion';
import { validar } from '../lib/validar';
import { autenticacion } from '../middleware/autenticacion';
import { requiereRol } from '../middleware/rol';

export const COLUMNAS_TURNO = 'id, usuario_id, abierto_en, base, cerrado_en, efectivo_contado, efectivo_esperado, diferencia, estado';
export const COLUMNAS_VENTA = 'id, numero, turno_id, usuario_id, creada_en, total, estado, motivo_solicitud, solicitada_en, motivo_anulacion, motivo_rechazo';
export const COLUMNAS_MOVIMIENTO =
  'id, turno_id, tipo, concepto, monto, metodo, soporte_path, estado, registrado_por, revisado_por, revisado_en, motivo_rechazo, venta_devuelta_id, creado_en';

export const idValido = (id: string) => validar(z.object({ id: z.uuid({ error: 'DATOS_INVALIDOS' }) }), { id }).id;

const esquemaFiltros = z.object({
  usuario_id: z.uuid().optional().catch(undefined),
  estado: z.enum(['abierto', 'cerrado_pendiente', 'cerrado']).optional().catch(undefined),
});

export const turnos = new Hono<Entorno>();
turnos.use('/turnos', autenticacion);
turnos.use('/turnos/*', autenticacion);

// TURNO-01, TURNO-02
turnos.post('/turnos', async (c) => {
  const { base } = validar(esquemaAbrirTurno, await c.req.json());
  const { data, error } = await c.get('db').rpc('abrir_turno', { p_base: base });
  if (error) throw desdePostgrest(error);
  return c.json(data, 201);
});

// TURNO-03..05, TURNO-08: cierre ciego, la respuesta es el resumen completo.
turnos.post('/turnos/:id/cerrar', async (c) => {
  const id = idValido(c.req.param('id'));
  const { contado } = validar(esquemaCerrarTurno, await c.req.json());
  const { data, error } = await c.get('db').rpc('cerrar_turno', { p_turno_id: id, p_contado: contado });
  if (error) throw desdePostgrest(error);
  return c.json(data);
});

// TURNO-03.1, TURNO-06: vista limitada o completa según el rol y el estado.
turnos.get('/turnos/:id/resumen', async (c) => {
  const id = idValido(c.req.param('id'));
  const { data, error } = await c.get('db').rpc('resumen_turno', { p_turno_id: id });
  if (error) throw desdePostgrest(error);
  return c.json(data);
});

// REP-05.1: listas del turno (RLS: el dueño o un admin)
turnos.get('/turnos/:id/ventas', async (c) => {
  const id = idValido(c.req.param('id'));
  const { desde, hasta } = rangoPagina(c.req.query('pagina'));
  const { data, error, count } = await c.get('db').from('ventas').select(COLUMNAS_VENTA, { count: 'exact' })
    .eq('turno_id', id).order('creada_en', { ascending: false }).range(desde, hasta);
  if (error && esFueraDeRango(error)) return responderPagina(c, [], count);
  if (error) throw desdePostgrest(error);
  return responderPagina(c, data, count);
});

turnos.get('/turnos/:id/movimientos', async (c) => {
  const id = idValido(c.req.param('id'));
  const { desde, hasta } = rangoPagina(c.req.query('pagina'));
  const { data, error, count } = await c.get('db').from('movimientos').select(COLUMNAS_MOVIMIENTO, { count: 'exact' })
    .eq('turno_id', id).order('creado_en', { ascending: false }).range(desde, hasta);
  if (error && esFueraDeRango(error)) return responderPagina(c, [], count);
  if (error) throw desdePostgrest(error);
  return responderPagina(c, data, count);
});

// REP-03, TURNO-07.2: historial para el admin
turnos.get('/turnos', requiereRol('admin'), async (c) => {
  const q = c.req.query();
  const { usuario_id, estado } = esquemaFiltros.parse(q);
  const rango = q.desde || q.hasta ? validar(esquemaRango, { desde: q.desde, hasta: q.hasta }) : null;
  const { desde, hasta } = rangoPagina(q.pagina);
  let consulta = c.get('db').from('turnos').select(`${COLUMNAS_TURNO}, usuario:perfiles!turnos_usuario_id_fkey(id, nombre)`, { count: 'exact' });
  if (usuario_id) consulta = consulta.eq('usuario_id', usuario_id);
  if (estado) consulta = consulta.eq('estado', estado);
  if (rango) consulta = consulta.gte('abierto_en', inicioDia(rango.desde)).lt('abierto_en', finDiaExclusivo(rango.hasta));
  const { data, error, count } = await consulta.order('abierto_en', { ascending: false }).range(desde, hasta);
  if (error && esFueraDeRango(error)) return responderPagina(c, [], count);
  if (error) throw desdePostgrest(error);
  return responderPagina(c, data, count);
});
