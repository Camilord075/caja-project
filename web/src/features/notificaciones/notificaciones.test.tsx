import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Notificacion } from '@caja/shared/tipos';
import { AppShell } from '../../components/AppShell';
import { marcarCobro } from '../../lib/cobroEnCurso';
import { montarConSesion } from '../../pruebas/montar';
import { json, perfilDePrueba } from '../../pruebas/servidorFalso';
import { Campana, haceCuanto, textoNumero } from './Campana';
import { EscuchaServiceWorker } from './EscuchaServiceWorker';
import type { EntornoPush } from './push';

const admin = perfilDePrueba({ rol: 'admin', usuario: 'laura', nombre: 'Laura Gómez' });
const hace = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

function notificacion(extra: Partial<Notificacion> = {}): Notificacion {
  return {
    id: 'n1',
    tipo: 'egreso_pendiente',
    movimiento_id: 'm1',
    venta_id: null,
    numero: null,
    titulo: 'Egreso pendiente',
    cuerpo: '$ 25.000 · Bolsa de hielo · Andrés Ríos',
    origen_nombre: 'Andrés Ríos',
    creada_en: hace(5),
    leida_en: null,
    resuelta_en: null,
    resultado: null,
    resuelta_por_nombre: null,
    ...extra,
  };
}

function entornoPush(o: { permiso?: NotificationPermission; suscrito?: boolean; sinPush?: boolean; ua?: string } = {}): EntornoPush {
  const sub = o.suscrito
    ? { endpoint: 'https://push.test/1', unsubscribe: vi.fn(async () => true), toJSON: () => ({ endpoint: 'https://push.test/1', keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } }) }
    : null;
  const registro = { pushManager: { getSubscription: vi.fn(async () => sub), subscribe: vi.fn() } };
  return {
    navigator: { userAgent: o.ua ?? 'Chrome', maxTouchPoints: 0, serviceWorker: { getRegistration: vi.fn(async () => registro), ready: Promise.resolve(registro) } as never },
    Notification: { permission: o.permiso ?? 'default', requestPermission: vi.fn(async () => 'granted' as const) },
    PushManager: o.sinPush ? undefined : function PushManager() {},
    matchMedia: () => ({ matches: false }),
  };
}

function montarCampana(o: { items?: Notificacion[]; sinLeer?: number; llave?: string | null; entorno?: EntornoPush; rutas?: Record<string, never> } = {}) {
  const marcar = vi.fn();
  const r = montarConSesion(<Campana entorno={o.entorno ?? entornoPush()} />, {
    perfil: admin,
    rutas: {
      'GET /pendientes/contador': () => json({ total: 2, notificaciones: o.sinLeer ?? 3 }),
      'GET /notificaciones': () => json({ items: o.items ?? [notificacion()], sin_leer: o.sinLeer ?? 3 }),
      'GET /push/llave': () => json({ llave_publica: o.llave === undefined ? 'B'.repeat(87) : o.llave }),
      'POST /notificaciones/leidas': (c) => (marcar(c), json({ cambiadas: 3 })),
      'PUT /push/suscripcion': () => new Response(null, { status: 204 }),
      ...o.rutas,
    },
  });
  return { ...r, marcar };
}

describe('textos de la campana', () => {
  it('hace cuánto llegó', () => {
    const ahora = Date.parse('2026-12-12T15:00:00Z');
    expect(haceCuanto('2026-12-12T14:59:40Z', ahora)).toBe('hace un momento');
    expect(haceCuanto('2026-12-12T14:55:00Z', ahora)).toBe('hace 5 minutos');
    expect(haceCuanto('2026-12-12T13:00:00Z', ahora)).toBe('hace 2 horas');
    expect(haceCuanto('2026-12-11T15:00:00Z', ahora)).toBe('ayer');
  });
  it('el número tiene tope 99+', () => {
    expect(textoNumero(7)).toBe('7');
    expect(textoNumero(120)).toBe('99+');
  });
});

describe('Campana (NOTIF-02)', () => {
  it('muestra el número de no leídas en su nombre accesible', async () => {
    montarCampana({ sinLeer: 3 });
    expect(await screen.findByRole('button', { name: 'Notificaciones, 3 sin leer' })).toBeInTheDocument();
  });

  it('sin no leídas no muestra número', async () => {
    montarCampana({ sinLeer: 0, items: [] });
    const boton = await screen.findByRole('button', { name: 'Notificaciones' });
    await waitFor(() => expect(boton).toHaveTextContent(''));
  });

  it('lista las notificaciones con "Nueva", hace cuánto y el estado de la solicitud', async () => {
    montarCampana({
      items: [
        notificacion(),
        notificacion({ id: 'n2', leida_en: hace(1), resuelta_en: hace(1), resultado: 'aprobada', resuelta_por_nombre: 'Laura Gómez', creada_en: hace(90) }),
        notificacion({ id: 'n3', tipo: 'anulacion_solicitada', titulo: 'Solicitud de anulación', leida_en: hace(1), resultado: 'rechazada', resuelta_en: hace(1), resuelta_por_nombre: 'Pedro' }),
      ],
    });
    await userEvent.click(await screen.findByRole('button', { name: /Notificaciones, 3 sin leer/ }));
    const lista = await screen.findByRole('list', { name: 'Notificaciones recientes' });
    const filas = within(lista).getAllByRole('listitem');
    expect(filas).toHaveLength(3);
    expect(filas[0]).toHaveTextContent('Nueva');
    expect(filas[0]).toHaveTextContent('$ 25.000 · Bolsa de hielo · Andrés Ríos');
    expect(filas[0]).toHaveTextContent('hace 5 minutos');
    expect(filas[0]).toHaveTextContent('Pendiente');
    expect(filas[1]).not.toHaveTextContent('Nueva');
    expect(filas[1]).toHaveTextContent('Aprobada · Laura Gómez');
    expect(filas[2]).toHaveTextContent('Rechazada · Pedro');
  });

  it('vacía: "No tienes notificaciones"', async () => {
    montarCampana({ items: [], sinLeer: 0 });
    await userEvent.click(await screen.findByRole('button', { name: 'Notificaciones' }));
    expect(await screen.findByText('No tienes notificaciones')).toBeInTheDocument();
  });

  it('marcar todas como leídas', async () => {
    const { marcar } = montarCampana();
    await userEvent.click(await screen.findByRole('button', { name: /Notificaciones, 3/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Marcar todas como leídas' }));
    await waitFor(() => expect(marcar).toHaveBeenCalledWith({}));
  });

  it('"Marcar todas como leídas" solo aparece si hay alguna sin leer', async () => {
    montarCampana({ sinLeer: 0, items: [notificacion({ leida_en: hace(1) })] });
    await userEvent.click(await screen.findByRole('button', { name: 'Notificaciones' }));
    await screen.findByRole('list', { name: 'Notificaciones recientes' });
    expect(screen.queryByRole('button', { name: 'Marcar todas como leídas' })).not.toBeInTheDocument();
  });

  it('tocar una notificación lleva a Pendientes con la solicitud', async () => {
    const { router } = montarCampana();
    await userEvent.click(await screen.findByRole('button', { name: /Notificaciones, 3/ }));
    await userEvent.click(await screen.findByRole('button', { name: /Egreso pendiente/ }));
    await waitFor(() => expect(`${router.state.location.pathname}${router.state.location.search}`).toBe('/admin/pendientes?notificacion=n1'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('estado push en la campana (NOTIF-03.7)', () => {
  const abrir = async () => userEvent.click(await screen.findByRole('button', { name: /^Notificaciones/ }));

  it('inactivo: ofrece activar, y no pide permiso hasta el toque', async () => {
    const entorno = entornoPush();
    montarCampana({ entorno });
    await abrir();
    expect(await screen.findByRole('button', { name: 'Activar notificaciones en este dispositivo' })).toBeInTheDocument();
    expect(entorno.Notification!.requestPermission).not.toHaveBeenCalled();
  });

  it('activo: lo dice y ofrece desactivar', async () => {
    montarCampana({ entorno: entornoPush({ permiso: 'granted', suscrito: true }) });
    await abrir();
    expect(await screen.findByText('Notificaciones activas en este dispositivo.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Desactivar' })).toBeInTheDocument();
  });

  it('bloqueado, iPhone sin instalar y sin soporte', async () => {
    montarCampana({ entorno: entornoPush({ permiso: 'denied' }) });
    await abrir();
    expect(await screen.findByText(/Bloqueadas en el navegador/)).toBeInTheDocument();
  });

  it('iPhone sin instalar', async () => {
    montarCampana({ entorno: entornoPush({ ua: 'iPhone OS 17_4', sinPush: true }) });
    await abrir();
    expect(await screen.findByText(/Instala Kioski en la pantalla de inicio/)).toBeInTheDocument();
  });

  it('sin soporte', async () => {
    montarCampana({ entorno: entornoPush({ sinPush: true }) });
    await abrir();
    expect(await screen.findByText('Este navegador no admite notificaciones.')).toBeInTheDocument();
  });

  it('sin llave VAPID en el servidor: no disponible', async () => {
    montarCampana({ llave: null });
    await abrir();
    expect(await screen.findByText(/no están disponibles todavía/)).toBeInTheDocument();
  });
});

describe('AppShell: la campana es solo de admins (NOTIF-02.1)', () => {
  it('el admin la ve', async () => {
    montarConSesion(<AppShell />, { perfil: admin, rutas: { 'GET /pendientes/contador': () => json({ total: 0, notificaciones: 1 }) } });
    expect(await screen.findByRole('button', { name: 'Notificaciones, 1 sin leer' })).toBeInTheDocument();
  });
  it('el cajero no', async () => {
    montarConSesion(<AppShell />, { perfil: perfilDePrueba() });
    await screen.findAllByText('Kioski');
    expect(screen.queryByRole('button', { name: /Notificaciones/ })).not.toBeInTheDocument();
  });
});

describe('barra del celular: campana y tema en un mismo grupo (NFR-14.3, NOTIF-02.1)', () => {
  // < 1024 px: la consulta de escritorio no coincide.
  const enCelular = () => vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })));

  it('el admin ve la campana y el botón de tema juntos, sin el radiogroup', async () => {
    enCelular();
    try {
      montarConSesion(<AppShell />, { perfil: admin, rutas: { 'GET /pendientes/contador': () => json({ total: 0, notificaciones: 2 }) } });
      const grupo = await screen.findByRole('group', { name: 'Notificaciones y tema' });
      expect(await within(grupo).findByRole('button', { name: 'Notificaciones, 2 sin leer' })).toBeInTheDocument();
      expect(within(grupo).getByRole('button', { name: 'Tema: Sistema' })).toBeInTheDocument();
      expect(within(grupo).getAllByRole('button')).toHaveLength(2);
      expect(screen.queryByRole('radiogroup', { name: 'Tema' })).not.toBeInTheDocument();
      expect(grupo.closest('header')).not.toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('el cajero solo tiene el botón de tema', async () => {
    enCelular();
    try {
      montarConSesion(<AppShell />, { perfil: perfilDePrueba() });
      const grupo = await screen.findByRole('group', { name: 'Notificaciones y tema' });
      expect(within(grupo).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Tema: Sistema']);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('EscuchaServiceWorker (NOTIF-03.9, NOTIF-04.2)', () => {
  function montarEscucha() {
    const fuente = new EventTarget();
    const r = montarConSesion(<EscuchaServiceWorker fuente={fuente} entorno={entornoPush()} />, { perfil: admin });
    const enviar = (data: unknown) => act(() => void fuente.dispatchEvent(new MessageEvent('message', { data })));
    return { ...r, enviar };
  }

  it('una notificación con la app abierta refresca campana y bandeja', async () => {
    const { qc, enviar } = montarEscucha();
    const invalidar = vi.spyOn(qc, 'invalidateQueries');
    await enviar({ tipo: 'notificacion' });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['pendientes', 'contador'] });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['pendientes', 'lista'] });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['notificaciones'] });
  });

  it('abrir navega dentro de la app; solo rutas propias', async () => {
    const { router, enviar } = montarEscucha();
    await enviar({ tipo: 'abrir', url: 'https://otro.sitio/x' });
    await enviar({ tipo: 'abrir', url: '//otro.sitio' });
    expect(router.state.location.pathname).toBe('/');
    await enviar({ tipo: 'abrir', url: '/admin/pendientes?notificacion=n1' });
    await waitFor(() => expect(router.state.location.search).toBe('?notificacion=n1'));
  });

  it('con un cobro en curso espera a que termine', async () => {
    const { router, enviar } = montarEscucha();
    act(() => marcarCobro(true));
    await enviar({ tipo: 'abrir', url: '/admin/pendientes?notificacion=n2' });
    expect(router.state.location.pathname).toBe('/');
    act(() => marcarCobro(false));
    await waitFor(() => expect(router.state.location.search).toBe('?notificacion=n2'));
  });
});
