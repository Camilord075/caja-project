import { Hono } from 'hono';
import { z } from 'zod';
import { esquemaRango } from '@caja/shared/esquemas';
import type { ClienteDb, Entorno } from '../env';
import { ErrorApi, desdePostgrest } from '../lib/errores';
import { finDiaExclusivo, inicioDia } from '../lib/fechas';
import { fechaTexto } from '../lib/formatoExportar';
import { esFueraDeRango, rangoPagina, responderPagina } from '../lib/paginacion';
import { validar } from '../lib/validar';
import { autenticacion } from '../middleware/autenticacion';
import { requiereRol } from '../middleware/rol';

export const reportes = new Hono<Entorno>();
for (const ruta of ['/pendientes', '/pendientes/*', '/tablero', '/exportar/*', '/auditoria']) reportes.use(ruta, autenticacion);

// REP-01.1 (las funciones SQL exigen admin)
reportes.get('/pendientes', async (c) => {
  const { data, error } = await c.get('db').rpc('bandeja_pendientes');
  if (error) throw desdePostgrest(error);
  return c.json(data);
});

// REP-01.2
// NOTIF-02.2: el mismo polling trae las notificaciones sin leer, sin sumar peticiones.
reportes.get('/pendientes/contador', async (c) => {
  const db = c.get('db');
  const [pendientes, notificaciones] = await Promise.all([db.rpc('contar_pendientes'), db.rpc('contar_notificaciones')]);
  if (pendientes.error) throw desdePostgrest(pendientes.error);
  if (notificaciones.error) throw desdePostgrest(notificaciones.error);
  return c.json({ total: pendientes.data, notificaciones: notificaciones.data });
});

// REP-02
reportes.get('/tablero', requiereRol('admin'), async (c) => {
  const { desde, hasta } = validar(esquemaRango, { desde: c.req.query('desde'), hasta: c.req.query('hasta') });
  const { data, error } = await c.get('db').rpc('reporte_tablero', { p_desde: desde, p_hasta: hasta });
  if (error) throw desdePostgrest(error);
  return c.json(data);
});

// ---------- REP-04: exportación por tabla, filas planas listas para Excel ----------
const TAMANO_EXPORTAR = 1000;
type Fila = Record<string, unknown>;
type Uno<T> = T | T[] | null;
const uno = <T>(x: Uno<T>): T | null => (Array.isArray(x) ? (x[0] ?? null) : x);
const nombre = (x: Uno<{ nombre: string }>) => uno(x)?.nombre ?? '';

interface Consulta {
  desde: string;
  hasta: string;
  /** Fechas AAAA-MM-DD del rango, para las funciones SQL que lo reciben en días. */
  dia_desde: string;
  dia_hasta: string;
  inicio: number;
  fin: number;
}

const EXPORTADORES: Record<string, (db: ClienteDb, q: Consulta) => Promise<{ filas: Fila[]; total: number | null }>> = {
  async ventas(db, q) {
    const { data, error, count } = await db
      .from('ventas')
      .select('numero, creada_en, total, estado, motivo_solicitud, motivo_anulacion, motivo_rechazo, anulada_en, turno_id, usuario:perfiles!ventas_usuario_id_fkey(nombre)', { count: 'exact' })
      .gte('creada_en', q.desde).lt('creada_en', q.hasta).order('creada_en').range(q.inicio, q.fin);
    if (error) {
      if (esFueraDeRango(error)) return { filas: [], total: null };
      throw desdePostgrest(error);
    }
    return {
      total: count,
      filas: data.map((v) => ({
        numero: v.numero, fecha: fechaTexto(v.creada_en), usuario: nombre(v.usuario), total: v.total, estado: v.estado,
        motivo_solicitud: v.motivo_solicitud ?? '', motivo_anulacion: v.motivo_anulacion ?? '', motivo_rechazo: v.motivo_rechazo ?? '',
        anulada_en: fechaTexto(v.anulada_en), turno_id: v.turno_id,
      })),
    };
  },
  async items(db, q) {
    const { data, error, count } = await db
      .from('venta_items')
      .select('nombre_producto, cantidad, precio_lista, precio_unitario, subtotal, promocion, venta:ventas!inner(numero, creada_en, estado)', { count: 'exact' })
      .gte('venta.creada_en', q.desde).lt('venta.creada_en', q.hasta).order('venta_id').range(q.inicio, q.fin);
    if (error) {
      if (esFueraDeRango(error)) return { filas: [], total: null };
      throw desdePostgrest(error);
    }
    return {
      total: count,
      filas: data.map((i) => {
        const v = uno(i.venta);
        return { venta_numero: v?.numero, fecha: fechaTexto(v?.creada_en), producto: i.nombre_producto, cantidad: i.cantidad,
                 precio_lista: i.precio_lista, precio_unitario: i.precio_unitario, subtotal: i.subtotal, promocion: i.promocion, estado_venta: v?.estado };
      }),
    };
  },
  async pagos(db, q) {
    const { data, error, count } = await db
      .from('pagos')
      .select('metodo, subtipo, monto, referencia, venta:ventas!inner(numero, creada_en, estado)', { count: 'exact' })
      .gte('venta.creada_en', q.desde).lt('venta.creada_en', q.hasta).order('venta_id').range(q.inicio, q.fin);
    if (error) {
      if (esFueraDeRango(error)) return { filas: [], total: null };
      throw desdePostgrest(error);
    }
    return {
      total: count,
      filas: data.map((p) => {
        const v = uno(p.venta);
        return { venta_numero: v?.numero, fecha: fechaTexto(v?.creada_en), metodo: p.metodo, subtipo: p.subtipo ?? '', monto: p.monto,
                 referencia: p.referencia ?? '', estado_venta: v?.estado };
      }),
    };
  },
  async movimientos(db, q) {
    const { data, error, count } = await db
      .from('movimientos')
      .select('creado_en, tipo, concepto, monto, metodo, estado, motivo_rechazo, revisado_en, turno_id, ' +
              'registrado:perfiles!movimientos_registrado_por_fkey(nombre), revisor:perfiles!movimientos_revisado_por_fkey(nombre), ' +
              'venta:ventas!movimientos_venta_devuelta_id_fkey(numero)', { count: 'exact' })
      .gte('creado_en', q.desde).lt('creado_en', q.hasta).order('creado_en').range(q.inicio, q.fin);
    if (error) {
      if (esFueraDeRango(error)) return { filas: [], total: null };
      throw desdePostgrest(error);
    }
    return {
      total: count,
      filas: (data as unknown as Fila[]).map((m) => ({
        fecha: fechaTexto(m.creado_en as string), tipo: m.tipo, concepto: m.concepto, monto: m.monto, metodo: m.metodo, estado: m.estado,
        registrado_por: nombre(m.registrado as Uno<{ nombre: string }>), revisado_por: nombre(m.revisor as Uno<{ nombre: string }>),
        revisado_en: fechaTexto(m.revisado_en as string | null), motivo_rechazo: (m.motivo_rechazo as string | null) ?? '',
        venta_devuelta: uno(m.venta as Uno<{ numero: number }>)?.numero ?? '', turno_id: m.turno_id,
      })),
    };
  },
  // REP-04.6: movimientos de inventario del rango (la función SQL exige admin).
  async inventario(db, q) {
    const { data, error, count } = await db
      .rpc('reporte_inventario_movimientos', { p_desde: q.dia_desde, p_hasta: q.dia_hasta }, { count: 'exact' })
      .range(q.inicio, q.fin);
    if (error) {
      if (esFueraDeRango(error)) return { filas: [], total: null };
      throw desdePostgrest(error);
    }
    return {
      total: count,
      filas: data.map((m) => ({
        fecha: fechaTexto(m.creado_en), producto: m.producto, tipo: m.tipo, cantidad: m.cantidad,
        existencias_despues: m.existencias_despues, usuario: m.usuario, nota: m.nota ?? '', venta_numero: m.venta_numero ?? '',
      })),
    };
  },
  // REP-04.6: existencias actuales; no depende del rango.
  async existencias(db, q) {
    const { data, error, count } = await db
      .from('productos')
      .select('nombre, categoria, activo, existencias', { count: 'exact' })
      .order('nombre').range(q.inicio, q.fin);
    if (error) {
      if (esFueraDeRango(error)) return { filas: [], total: null };
      throw desdePostgrest(error);
    }
    return {
      total: count,
      filas: data.map((p) => ({ producto: p.nombre, categoria: p.categoria, estado: p.activo ? 'Activo' : 'Inactivo', existencias: p.existencias })),
    };
  },
  async turnos(db, q) {
    const { data, error, count } = await db
      .from('turnos')
      .select('id, abierto_en, cerrado_en, base, efectivo_esperado, efectivo_contado, diferencia, estado, usuario:perfiles!turnos_usuario_id_fkey(nombre)', { count: 'exact' })
      .gte('abierto_en', q.desde).lt('abierto_en', q.hasta).order('abierto_en').range(q.inicio, q.fin);
    if (error) {
      if (esFueraDeRango(error)) return { filas: [], total: null };
      throw desdePostgrest(error);
    }
    return {
      total: count,
      filas: data.map((t) => ({
        turno_id: t.id, usuario: nombre(t.usuario), abierto_en: fechaTexto(t.abierto_en), cerrado_en: fechaTexto(t.cerrado_en),
        base: t.base, esperado: t.efectivo_esperado, contado: t.efectivo_contado, diferencia: t.diferencia, estado: t.estado,
      })),
    };
  },
};

reportes.get('/exportar/:tabla', requiereRol('admin'), async (c) => {
  const exportador = EXPORTADORES[c.req.param('tabla')];
  if (!exportador) throw new ErrorApi('DATOS_INVALIDOS');
  const { desde, hasta } = validar(esquemaRango, { desde: c.req.query('desde'), hasta: c.req.query('hasta') });
  const { desde: inicio, hasta: fin } = rangoPagina(c.req.query('pagina'), TAMANO_EXPORTAR);
  const { filas, total } = await exportador(c.get('db'), { desde: inicioDia(desde), hasta: finDiaExclusivo(hasta), dia_desde: desde, dia_hasta: hasta, inicio, fin });
  return responderPagina(c, filas, total);
});

// ---------- AUD-03 ----------
const esquemaFiltrosAuditoria = z.object({
  usuario_id: z.uuid().optional().catch(undefined),
  accion: z.string().regex(/^[a-z_]{3,40}$/).optional().catch(undefined),
});

reportes.get('/auditoria', requiereRol('admin'), async (c) => {
  const q = c.req.query();
  const { usuario_id, accion } = esquemaFiltrosAuditoria.parse(q);
  const rango = q.desde || q.hasta ? validar(esquemaRango, { desde: q.desde, hasta: q.hasta }) : null;
  const { desde, hasta } = rangoPagina(q.pagina);
  let consulta = c.get('db').from('auditoria').select('id, accion, entidad, entidad_id, detalle, creado_en, usuario:perfiles(id, nombre)', { count: 'exact' });
  if (usuario_id) consulta = consulta.eq('usuario_id', usuario_id);
  if (accion) consulta = consulta.eq('accion', accion);
  if (rango) consulta = consulta.gte('creado_en', inicioDia(rango.desde)).lt('creado_en', finDiaExclusivo(rango.hasta));
  const { data, error, count } = await consulta.order('creado_en', { ascending: false }).order('id').range(desde, hasta);
  if (error && esFueraDeRango(error)) return responderPagina(c, [], count);
  if (error) throw desdePostgrest(error);
  return responderPagina(c, data, count);
});
