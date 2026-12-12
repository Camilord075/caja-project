import type { Context, ExecutionContext } from 'hono';
import type { ContenidoPush } from '@caja/shared/tipos';
import type { Bindings, Entorno } from '../env';
import { clienteServicio } from './supabase';
import { peticionPush, topicoPush, type LlavesVapid } from './webpush';

/** Tiempo máximo de cada envío al servicio push del navegador. */
const LIMITE_ENVIO_MS = 5000;

export type Solicitud = { movimiento_id: string } | { venta_id: string };

function llavesVapid(env: Bindings): LlavesVapid | null {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return null;
  return { publica: env.VAPID_PUBLIC_KEY, privada: env.VAPID_PRIVATE_KEY, sujeto: env.VAPID_SUBJECT ?? 'https://caja-project.pages.dev' };
}

/** Host del endpoint, lo único que se registra de él (NOTIF-05.4). */
function host(endpoint: string): string {
  try {
    return new URL(endpoint).host;
  } catch {
    return 'desconocido';
  }
}

/**
 * Envía por Web Push las notificaciones aún no enviadas de una solicitud recién creada (design.md §19.4).
 * Usa service_role solo para leer las suscripciones de los destinatarios (NFR-11.4 [CAMBIO: NOTIF]),
 * y solo con el id que acaba de devolver la RPC del usuario, nunca con datos del cliente.
 */
export async function enviarPendientes(env: Bindings, solicitud: Solicitud): Promise<void> {
  const vapid = llavesVapid(env);
  if (!vapid) return;
  const db = clienteServicio(env);
  const [columna, idSolicitud] = 'movimiento_id' in solicitud ? (['movimiento_id', solicitud.movimiento_id] as const) : (['venta_id', solicitud.venta_id] as const);

  // Se marcan antes de enviar: así dos llamadas simultáneas no mandan el mismo aviso dos veces.
  const { data: notificaciones, error } = await db
    .from('notificaciones')
    .update({ push_enviado_en: new Date().toISOString() })
    .eq(columna, idSolicitud)
    .is('push_enviado_en', null)
    .is('resuelta_en', null)
    .select('id, destinatario_id, tipo, titulo, cuerpo');
  if (error) throw new Error(`notificaciones: ${error.code}`);
  if (!notificaciones?.length) return;

  const { data: suscripciones, error: e2 } = await db
    .from('suscripciones_push')
    .select('endpoint, p256dh, auth, usuario_id')
    .in('usuario_id', [...new Set(notificaciones.map((n) => n.destinatario_id))]);
  if (e2) throw new Error(`suscripciones_push: ${e2.code}`);
  if (!suscripciones?.length) return;

  const porUsuario = new Map(notificaciones.map((n) => [n.destinatario_id, n]));
  await Promise.allSettled(
    suscripciones.map(async (s) => {
      const n = porUsuario.get(s.usuario_id)!;
      const contenido: ContenidoPush = {
        titulo: n.titulo,
        cuerpo: n.cuerpo,
        url: `/admin/pendientes?notificacion=${n.id}`,
        tag: `${n.tipo}-${idSolicitud}`,
        notificacion_id: n.id,
      };
      try {
        const peticion = await peticionPush(s, JSON.stringify(contenido), vapid, { topico: topicoPush(idSolicitud) });
        const r = await fetch(peticion, { signal: AbortSignal.timeout(LIMITE_ENVIO_MS) });
        if (r.status === 404 || r.status === 410) {
          // NOTIF-03.6: el navegador ya no la reconoce (permiso revocado o vencida).
          await db.from('suscripciones_push').delete().eq('endpoint', s.endpoint);
        } else if (!r.ok) {
          console.warn(JSON.stringify({ evento: 'push_fallido', estado: r.status, host: host(s.endpoint) }));
        }
      } catch (e) {
        console.warn(JSON.stringify({ evento: 'push_fallido', error: e instanceof Error ? e.name : 'desconocido', host: host(s.endpoint) }));
      }
    }),
  );
}

/**
 * Deja un trabajo en segundo plano: en el Worker con waitUntil (la respuesta sale sin esperarlo);
 * sin contexto de ejecución (pruebas en Node), lo espera. Nunca hace fallar la petición (NOTIF-03.5).
 */
export async function alFondo(c: Context<Entorno>, trabajo: () => Promise<void>): Promise<void> {
  const seguro = trabajo().catch((e: unknown) => {
    console.warn(JSON.stringify({ evento: 'push_error', error: e instanceof Error ? e.message : 'desconocido' }));
  });
  let ctx: ExecutionContext | undefined;
  try {
    ctx = c.executionCtx;
  } catch {
    ctx = undefined;
  }
  if (ctx) ctx.waitUntil(seguro);
  else await seguro;
}
