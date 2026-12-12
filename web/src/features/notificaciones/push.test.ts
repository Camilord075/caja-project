import { describe, expect, it, vi } from 'vitest';
import { json, servidorFalso } from '../../pruebas/servidorFalso';
import { ErrorPush, activarPush, desactivarPush, estadoPush, sincronizarPush, type EntornoPush } from './push';

const ANDROID = 'Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) Safari/604.1';

function suscripcionFalsa(endpoint = 'https://push.test/1') {
  return {
    endpoint,
    unsubscribe: vi.fn(async () => true),
    toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } }),
  };
}

function entorno(o: { ua?: string; permiso?: NotificationPermission; suscrito?: boolean; standalone?: boolean; sinPush?: boolean; nuevoPermiso?: NotificationPermission } = {}) {
  let actual = o.suscrito ? suscripcionFalsa() : null;
  const pushManager = {
    getSubscription: vi.fn(async () => actual),
    subscribe: vi.fn(async () => (actual = suscripcionFalsa('https://push.test/nueva'))),
  };
  const registro = { pushManager };
  const Notification = {
    permission: o.permiso ?? 'default',
    requestPermission: vi.fn(async () => o.nuevoPermiso ?? 'granted'),
  };
  const e: EntornoPush = {
    navigator: {
      userAgent: o.ua ?? ANDROID,
      maxTouchPoints: 5,
      standalone: o.standalone,
      serviceWorker: { getRegistration: vi.fn(async () => registro), ready: Promise.resolve(registro) } as never,
    },
    Notification,
    PushManager: o.sinPush ? undefined : function PushManager() {},
    matchMedia: () => ({ matches: o.standalone === true }),
  };
  return { e, pushManager, Notification };
}

describe('estadoPush (NOTIF-03.7)', () => {
  it('reconoce cada estado', async () => {
    expect(await estadoPush(entorno({ sinPush: true }).e)).toBe('no-soportado');
    expect(await estadoPush(entorno({ ua: IPHONE, standalone: false, sinPush: true }).e)).toBe('ios-sin-instalar');
    expect(await estadoPush(entorno({ ua: IPHONE, standalone: true }).e)).toBe('inactivo');
    expect(await estadoPush(entorno({ permiso: 'denied' }).e)).toBe('bloqueado');
    expect(await estadoPush(entorno({ permiso: 'default' }).e)).toBe('inactivo');
    expect(await estadoPush(entorno({ permiso: 'granted' }).e)).toBe('inactivo');
    expect(await estadoPush(entorno({ permiso: 'granted', suscrito: true }).e)).toBe('activo');
  });

  it('no pide permiso para saber el estado (NOTIF-03.2)', async () => {
    const { e, Notification } = entorno();
    await estadoPush(e);
    expect(Notification.requestPermission).not.toHaveBeenCalled();
  });
});

describe('activar, desactivar y sincronizar (NOTIF-03.1, NOTIF-03.8)', () => {
  const llave = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';

  it('pide permiso, se suscribe con la llave del servidor y registra la suscripción', async () => {
    const guardada = vi.fn();
    const { cliente } = servidorFalso({
      'GET /push/llave': () => json({ llave_publica: llave }),
      'PUT /push/suscripcion': (c) => (guardada(c), new Response(null, { status: 204 })),
    });
    const { e, pushManager, Notification } = entorno();
    expect(await activarPush(cliente, e)).toBe('activo');
    expect(Notification.requestPermission).toHaveBeenCalledTimes(1);
    const opciones = (pushManager.subscribe.mock.calls[0] as unknown as [PushSubscriptionOptionsInit])[0];
    expect(opciones.userVisibleOnly).toBe(true);
    expect((opciones.applicationServerKey as Uint8Array).length).toBe(65);
    expect(guardada).toHaveBeenCalledWith(expect.objectContaining({ endpoint: 'https://push.test/nueva' }));
  });

  it('si el admin niega el permiso no se suscribe', async () => {
    const { cliente, fetch } = servidorFalso({});
    const { e, pushManager } = entorno({ nuevoPermiso: 'denied' });
    expect(await activarPush(cliente, e)).toBe('bloqueado');
    expect(pushManager.subscribe).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('sin llave VAPID en el servidor avisa que no está disponible', async () => {
    const { cliente } = servidorFalso({ 'GET /push/llave': () => json({ llave_publica: null }) });
    await expect(activarPush(cliente, entorno().e)).rejects.toEqual(new ErrorPush('sin-llave'));
  });

  it('desactivar cancela en el navegador y borra en el servidor', async () => {
    const borrada = vi.fn();
    const { cliente } = servidorFalso({ 'DELETE /push/suscripcion': (c) => (borrada(c), new Response(null, { status: 204 })) });
    const { e, pushManager } = entorno({ permiso: 'granted', suscrito: true });
    const s = await pushManager.getSubscription();
    await desactivarPush(cliente, e);
    expect(s!.unsubscribe).toHaveBeenCalled();
    expect(borrada).toHaveBeenCalledWith({ endpoint: 'https://push.test/1' });
  });

  it('desactivar sin suscripción no llama al servidor', async () => {
    const { cliente, fetch } = servidorFalso({});
    await desactivarPush(cliente, entorno().e);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('sincronizar vuelve a guardar la suscripción existente, y nada si no hay', async () => {
    const guardada = vi.fn();
    const { cliente } = servidorFalso({ 'PUT /push/suscripcion': (c) => (guardada(c), new Response(null, { status: 204 })) });
    expect(await sincronizarPush(cliente, entorno({ permiso: 'granted', suscrito: true }).e)).toBe(true);
    expect(guardada).toHaveBeenCalledTimes(1);
    expect(await sincronizarPush(cliente, entorno({ permiso: 'granted' }).e)).toBe(false);
    expect(await sincronizarPush(cliente, entorno({ permiso: 'default', suscrito: true }).e)).toBe(false);
    expect(guardada).toHaveBeenCalledTimes(1);
  });
});
