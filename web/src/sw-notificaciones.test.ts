import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

// Se evalúa public/sw-notificaciones.js con un `self` falso (design.md §19.6, NOTIF-03, NOTIF-04).
const codigo = readFileSync(join(__dirname, '..', 'public', 'sw-notificaciones.js'), 'utf8');
const ORIGEN = 'https://caja-project.pages.dev';

function ventana(url = `${ORIGEN}/venta`) {
  return { url, focus: vi.fn(async () => undefined), postMessage: vi.fn() };
}

function montar(ventanas: ReturnType<typeof ventana>[] = []) {
  const oyentes: Record<string, (e: unknown) => void> = {};
  const self = {
    location: { origin: ORIGEN },
    addEventListener: (tipo: string, f: (e: unknown) => void) => (oyentes[tipo] = f),
    clients: { matchAll: vi.fn(async () => ventanas), openWindow: vi.fn(async () => null) },
    registration: { showNotification: vi.fn(async () => undefined), pushManager: { subscribe: vi.fn(async () => ({})) } },
  };
  new Function('self', codigo)(self);
  async function disparar(tipo: string, evento: Record<string, unknown>) {
    let espera: Promise<unknown> = Promise.resolve();
    oyentes[tipo]!({ ...evento, waitUntil: (p: Promise<unknown>) => (espera = p) });
    await espera;
  }
  return { self, disparar };
}

const contenido = {
  titulo: 'Egreso pendiente',
  cuerpo: '$ 25.000 · Bolsa de hielo · Andrés Ríos',
  url: '/admin/pendientes?notificacion=abc',
  tag: 'egreso_pendiente-m1',
  notificacion_id: 'abc',
};
const datos = (x: unknown) => ({ json: () => x });

describe('sw-notificaciones.js', () => {
  it('push: muestra la notificación y avisa a las ventanas abiertas', async () => {
    const v = ventana();
    const { self, disparar } = montar([v]);
    await disparar('push', { data: datos(contenido) });
    expect(self.registration.showNotification).toHaveBeenCalledWith('Egreso pendiente', expect.objectContaining({
      body: contenido.cuerpo,
      tag: 'egreso_pendiente-m1',
      renotify: true,
      icon: '/pwa-192x192.png',
      badge: '/pwa-64x64.png',
      data: { url: '/admin/pendientes?notificacion=abc' },
    }));
    expect(v.postMessage).toHaveBeenCalledWith({ tipo: 'notificacion' });
  });

  it('push con contenido inválido: aviso genérico hacia Pendientes', async () => {
    const { self, disparar } = montar();
    await disparar('push', { data: { json: () => { throw new SyntaxError('x'); } } });
    expect(self.registration.showNotification).toHaveBeenCalledWith('Kioski', expect.objectContaining({
      body: 'Tienes una solicitud pendiente',
      data: { url: '/admin/pendientes' },
    }));
  });

  it('nunca abre otro origen aunque el contenido lo pida', async () => {
    const { self, disparar } = montar();
    await disparar('push', { data: datos({ ...contenido, url: 'https://otro.sitio/robar' }) });
    await disparar('push', { data: datos({ ...contenido, url: '//otro.sitio' }) });
    const urls = self.registration.showNotification.mock.calls.map((c) => (c as unknown[])[1] as { data: { url: string } }).map((o) => o.data.url);
    expect(urls).toEqual(['/admin/pendientes', '/admin/pendientes']);
  });

  it('clic con Kioski abierto: enfoca la ventana y le pide navegar', async () => {
    const otra = ventana('https://otro.sitio/');
    const v = ventana();
    const { self, disparar } = montar([otra, v]);
    const cerrar = vi.fn();
    await disparar('notificationclick', { notification: { close: cerrar, data: { url: '/admin/pendientes?notificacion=abc' } } });
    expect(cerrar).toHaveBeenCalled();
    expect(v.focus).toHaveBeenCalled();
    expect(v.postMessage).toHaveBeenCalledWith({ tipo: 'abrir', url: '/admin/pendientes?notificacion=abc' });
    expect(otra.focus).not.toHaveBeenCalled();
    expect(self.clients.openWindow).not.toHaveBeenCalled();
  });

  it('clic sin ventana abierta: abre Kioski en la solicitud', async () => {
    const { self, disparar } = montar([]);
    await disparar('notificationclick', { notification: { close: vi.fn(), data: { url: '/admin/pendientes?notificacion=abc' } } });
    expect(self.clients.openWindow).toHaveBeenCalledWith(`${ORIGEN}/admin/pendientes?notificacion=abc`);
  });

  it('pushsubscriptionchange: se vuelve a suscribir con la misma llave y avisa a la app', async () => {
    const v = ventana();
    const { self, disparar } = montar([v]);
    const llave = new Uint8Array([4, 1, 2]);
    await disparar('pushsubscriptionchange', { oldSubscription: { options: { applicationServerKey: llave } } });
    expect(self.registration.pushManager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: llave });
    expect(v.postMessage).toHaveBeenCalledWith({ tipo: 'suscripcion' });
  });
});

describe('vite.config.ts', () => {
  it('el service worker generado importa sw-notificaciones.js', () => {
    const config = readFileSync(join(__dirname, '..', 'vite.config.ts'), 'utf8');
    expect(config).toMatch(/importScripts:\s*\['sw-notificaciones\.js'\]/);
  });
});
