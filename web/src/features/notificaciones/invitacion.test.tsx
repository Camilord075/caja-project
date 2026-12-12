import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { marcarCobro } from '../../lib/cobroEnCurso';
import { montarConSesion } from '../../pruebas/montar';
import { almacenMemoria, json, perfilDePrueba } from '../../pruebas/servidorFalso';
import { CLAVE_POSPUESTO, InvitacionPush } from './InvitacionPush';
import type { EntornoPush } from './push';

const admin = perfilDePrueba({ rol: 'admin', usuario: 'laura', nombre: 'Laura Gómez' });
const LLAVE = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';
const DIA = 86_400_000;

function entorno(o: { permiso?: NotificationPermission; suscrito?: boolean; sinPush?: boolean; ua?: string; respuesta?: NotificationPermission } = {}) {
  const sub = o.suscrito ? { endpoint: 'https://push.test/1', toJSON: () => ({ endpoint: 'https://push.test/1', keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } }) } : null;
  const nueva = { endpoint: 'https://push.test/n', toJSON: () => ({ endpoint: 'https://push.test/n', keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } }) };
  const registro = { pushManager: { getSubscription: vi.fn(async () => sub), subscribe: vi.fn(async () => nueva) } };
  const e: EntornoPush = {
    navigator: { userAgent: o.ua ?? 'Chrome', maxTouchPoints: 0, serviceWorker: { getRegistration: vi.fn(async () => registro), ready: Promise.resolve(registro) } as never },
    Notification: { permission: o.permiso ?? 'default', requestPermission: vi.fn(async () => o.respuesta ?? 'granted') },
    PushManager: o.sinPush ? undefined : function PushManager() {},
    matchMedia: () => ({ matches: false }),
  };
  return e;
}

function montar(o: { e?: EntornoPush; llave?: string | null; almacen?: ReturnType<typeof almacenMemoria>; perfil?: typeof admin; ahora?: number } = {}) {
  const almacen = o.almacen ?? almacenMemoria();
  const e = o.e ?? entorno();
  const r = montarConSesion(<InvitacionPush entorno={e} almacen={almacen} ahora={o.ahora ? () => o.ahora! : undefined} />, {
    perfil: o.perfil ?? admin,
    rutas: {
      'GET /push/llave': () => json({ llave_publica: o.llave === undefined ? LLAVE : o.llave }),
      'PUT /push/suscripcion': () => new Response(null, { status: 204 }),
    },
  });
  return { ...r, almacen, e };
}

const dialogo = () => screen.findByRole('dialog', { name: 'Activa las notificaciones' });
/** Da tiempo a que se resuelvan estado y llave, y comprueba que no apareció. */
async function noAparece() {
  await new Promise((r) => setTimeout(r, 50));
  expect(screen.queryByRole('dialog', { name: 'Activa las notificaciones' })).not.toBeInTheDocument();
}

afterEach(() => act(() => marcarCobro(false)));

describe('InvitacionPush (NOTIF-03.10)', () => {
  it('aparece al entrar si se pueden activar, explica para qué y no pide permiso todavía', async () => {
    const { e } = montar();
    const d = await dialogo();
    expect(d).toHaveTextContent('Te avisamos al momento cuando un cajero registre un egreso o pida anular una venta, aunque Kioski esté cerrado.');
    expect(e.Notification!.requestPermission).not.toHaveBeenCalled();
  });

  it('Activar pide el permiso en el toque, se suscribe y se cierra con el aviso', async () => {
    const { e } = montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Activar' }));
    expect(e.Notification!.requestPermission).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Notificaciones activadas en este dispositivo.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Activa las notificaciones' })).not.toBeInTheDocument();
  });

  it('si las niega, explica cómo habilitarlas y se cierra', async () => {
    montar({ e: entorno({ respuesta: 'denied' }) });
    await userEvent.click(await screen.findByRole('button', { name: 'Activar' }));
    expect(await screen.findByText(/Las bloqueaste en el navegador/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Activa las notificaciones' })).not.toBeInTheDocument();
  });

  it('Ahora no la pospone 7 días en el dispositivo', async () => {
    const ahora = Date.parse('2026-12-12T15:00:00Z');
    const { almacen } = montar({ ahora });
    await userEvent.click(await screen.findByRole('button', { name: 'Ahora no' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(almacen.leer(CLAVE_POSPUESTO)).toBe(String(ahora));
  });

  it('pospuesta hace menos de 7 días no aparece; pasado ese tiempo, sí', async () => {
    const ahora = Date.parse('2026-12-12T15:00:00Z');
    montar({ ahora, almacen: almacenMemoria({ [CLAVE_POSPUESTO]: String(ahora - 6 * DIA) }) });
    await noAparece();
  });

  it('pasados 7 días vuelve a aparecer', async () => {
    const ahora = Date.parse('2026-12-12T15:00:00Z');
    montar({ ahora, almacen: almacenMemoria({ [CLAVE_POSPUESTO]: String(ahora - 8 * DIA) }) });
    expect(await dialogo()).toBeInTheDocument();
  });

  it.each([
    ['ya activas', { permiso: 'granted' as const, suscrito: true }],
    ['bloqueadas', { permiso: 'denied' as const }],
    ['sin soporte', { sinPush: true }],
    ['iPhone sin instalar', { ua: 'iPhone OS 17_4', sinPush: true }],
  ])('no aparece con las notificaciones %s', async (_n, o) => {
    montar({ e: entorno(o) });
    await noAparece();
  });

  it('no aparece si el servidor no tiene llaves', async () => {
    montar({ llave: null });
    await noAparece();
  });

  it('no aparece para el cajero', async () => {
    montar({ perfil: perfilDePrueba() });
    await noAparece();
  });

  it('no aparece durante un cobro en curso', async () => {
    act(() => marcarCobro(true));
    montar();
    await noAparece();
  });
});
