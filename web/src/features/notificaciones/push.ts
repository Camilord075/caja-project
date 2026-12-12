import type { ClienteApi } from '../../lib/api';
import { apiNotificaciones } from './api';

/** Estado de las notificaciones push en este dispositivo (NOTIF-03.7). */
export type EstadoPush = 'no-soportado' | 'ios-sin-instalar' | 'bloqueado' | 'inactivo' | 'activo';

/** Lo que se usa del navegador; las pruebas pasan uno falso. */
export interface EntornoPush {
  navigator: Pick<Navigator, 'userAgent' | 'maxTouchPoints'> & {
    platform?: string;
    standalone?: boolean;
    serviceWorker?: Pick<ServiceWorkerContainer, 'getRegistration' | 'ready'>;
  };
  Notification?: { permission: NotificationPermission; requestPermission(): Promise<NotificationPermission> };
  PushManager?: unknown;
  matchMedia?: (consulta: string) => { matches: boolean };
}

export function entornoNavegador(): EntornoPush {
  const w = window as unknown as Partial<EntornoPush> & Window;
  return {
    navigator: navigator as EntornoPush['navigator'],
    Notification: 'Notification' in window ? w.Notification : undefined,
    PushManager: 'PushManager' in window ? w.PushManager : undefined,
    matchMedia: typeof window.matchMedia === 'function' ? (q) => window.matchMedia(q) : undefined,
  };
}

function esIOS(e: EntornoPush): boolean {
  const n = e.navigator;
  return /iPad|iPhone|iPod/.test(n.userAgent) || (n.platform === 'MacIntel' && n.maxTouchPoints > 1);
}

function instalada(e: EntornoPush): boolean {
  return e.navigator.standalone === true || e.matchMedia?.('(display-mode: standalone)').matches === true;
}

async function suscripcionActual(e: EntornoPush): Promise<PushSubscription | null> {
  const registro = await e.navigator.serviceWorker?.getRegistration();
  return (await registro?.pushManager.getSubscription()) ?? null;
}

export async function estadoPush(e: EntornoPush = entornoNavegador()): Promise<EstadoPush> {
  // Safari en iPhone/iPad solo permite push a la app instalada en la pantalla de inicio (iOS 16.4+).
  if (esIOS(e) && !instalada(e)) return 'ios-sin-instalar';
  if (!e.navigator.serviceWorker || !e.PushManager || !e.Notification) return 'no-soportado';
  if (e.Notification.permission === 'denied') return 'bloqueado';
  if (e.Notification.permission !== 'granted') return 'inactivo';
  return (await suscripcionActual(e)) ? 'activo' : 'inactivo';
}

function desdeB64u(s: string): Uint8Array<ArrayBuffer> {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

export class ErrorPush extends Error {
  constructor(public readonly motivo: 'sin-llave' | 'rechazado') {
    super(motivo);
  }
}

/**
 * Activa el push en este dispositivo. Se llama SOLO desde el toque del admin (NOTIF-03.2):
 * el permiso se pide primero, antes de cualquier espera, para que el navegador lo asocie al toque.
 */
export async function activarPush(cliente: ClienteApi, e: EntornoPush = entornoNavegador()): Promise<EstadoPush> {
  if (!e.Notification || !e.navigator.serviceWorker || !e.PushManager) return 'no-soportado';
  const permiso = await e.Notification.requestPermission();
  if (permiso === 'denied') return 'bloqueado';
  if (permiso !== 'granted') return 'inactivo';
  const { llave_publica } = await apiNotificaciones.llave(cliente);
  if (!llave_publica) throw new ErrorPush('sin-llave');
  const registro = await e.navigator.serviceWorker.ready;
  const suscripcion = await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: desdeB64u(llave_publica) });
  await apiNotificaciones.guardarSuscripcion(cliente, suscripcion.toJSON());
  return 'activo';
}

/** Desactiva el push en este dispositivo: en el navegador y en el servidor. */
export async function desactivarPush(cliente: ClienteApi, e: EntornoPush = entornoNavegador()): Promise<void> {
  const suscripcion = await suscripcionActual(e);
  if (!suscripcion) return;
  const { endpoint } = suscripcion;
  await suscripcion.unsubscribe();
  await apiNotificaciones.borrarSuscripcion(cliente, endpoint);
}

/** Vuelve a guardar la suscripción del navegador, si la hay (renovaciones, design.md §19.6). Idempotente. */
export async function sincronizarPush(cliente: ClienteApi, e: EntornoPush = entornoNavegador()): Promise<boolean> {
  if (!e.Notification || e.Notification.permission !== 'granted') return false;
  const suscripcion = await suscripcionActual(e);
  if (!suscripcion) return false;
  await apiNotificaciones.guardarSuscripcion(cliente, suscripcion.toJSON());
  return true;
}

/** Espera una promesa como máximo `ms` (para no bloquear el cerrar sesión). */
export function conLimite<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
  return Promise.race([p, new Promise<undefined>((r) => setTimeout(() => r(undefined), ms))]);
}
