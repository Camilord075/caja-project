import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { Avisos } from '../../components/Avisos';
import { ErrorApi } from '../../lib/api';
import { crearQueryClient } from '../../lib/consultas';
import { TemaProvider } from '../../lib/TemaProvider';
import { almacenMemoria, error, json, perfilDePrueba, servidorFalso, tokensDePrueba } from '../../pruebas/servidorFalso';
import { LoginPage } from './LoginPage';
import { SesionProvider } from './SesionProvider';
import { useSesion } from './useSesion';

function Estado() {
  const s = useSesion();
  const ubicacion = useLocation();
  return (
    <div>
      <p>estado:{s.estado}</p>
      <p>usuario:{s.perfil?.usuario ?? '-'}</p>
      <p>ruta:{ubicacion.pathname}</p>
      <button onClick={() => void s.salir()}>salir</button>
    </div>
  );
}

function montar(cliente: ReturnType<typeof servidorFalso>['cliente'], hijos: ReactNode, inicial = '/login') {
  const qc = crearQueryClient();
  render(
    <TemaProvider almacen={almacenMemoria()}>
      <QueryClientProvider client={qc}>
        <Avisos>
          <MemoryRouter initialEntries={[inicial]}>
            <SesionProvider cliente={cliente}>{hijos}</SesionProvider>
          </MemoryRouter>
        </Avisos>
      </QueryClientProvider>
    </TemaProvider>,
  );
  return qc;
}

const rutasLogin = (
  <Routes>
    <Route path="/login" element={<LoginPage />} />
    <Route path="*" element={<Estado />} />
  </Routes>
);

describe('LoginPage (AUTH-01)', () => {
  it('el ingreso se titula Kioski y tiene el selector de tema (NFR-02.1, NFR-14.3)', async () => {
    const { cliente } = servidorFalso({}, almacenMemoria());
    montar(cliente, rutasLogin);
    expect(await screen.findByRole('heading', { level: 1, name: 'Kioski' })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Tema' })).toBeInTheDocument();
  });

  it('el ingreso muestra el logo de Kioski, decorativo porque el título ya lo nombra (NFR-02.1)', async () => {
    const { cliente } = servidorFalso({}, almacenMemoria());
    montar(cliente, rutasLogin);
    await screen.findByRole('heading', { level: 1, name: 'Kioski' });
    const logo = document.querySelector('img[src="/pwa-192x192.png"]');
    expect(logo).not.toBeNull();
    expect(logo).toHaveAttribute('alt', '');
  });

  it('con credenciales inválidas muestra el mensaje genérico', async () => {
    const { cliente } = servidorFalso({
      'POST /auth/login': () => error('CREDENCIALES_INVALIDAS', 'Usuario o contraseña incorrectos.', 401),
    });
    montar(cliente, rutasLogin);
    await userEvent.type(await screen.findByLabelText('Usuario'), 'cajero1');
    await userEvent.type(screen.getByLabelText('Contraseña'), 'mala');
    await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
    expect(await screen.findByText('Usuario o contraseña incorrectos.')).toBeInTheDocument();
  });

  it('valida los campos vacíos sin llamar a la API', async () => {
    const { cliente, fetch } = servidorFalso({});
    montar(cliente, rutasLogin);
    await userEvent.click(await screen.findByRole('button', { name: 'Ingresar' }));
    expect(await screen.findAllByText('Este campo es obligatorio.')).toHaveLength(2);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('con credenciales válidas guarda la sesión y va al inicio', async () => {
    const perfil = perfilDePrueba();
    const { cliente, almacen } = servidorFalso({
      'POST /auth/login': (cuerpo) => {
        expect(cuerpo).toEqual({ usuario: 'cajero1', clave: 'clave1234' });
        return json({ ...tokensDePrueba(), perfil });
      },
      'GET /yo': () => json({ perfil, turno_actual: null }),
    });
    montar(cliente, rutasLogin);
    await userEvent.type(await screen.findByLabelText('Usuario'), 'cajero1');
    await userEvent.type(screen.getByLabelText('Contraseña'), 'clave1234');
    await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
    expect(await screen.findByText('estado:con_sesion')).toBeInTheDocument();
    expect(screen.getByText('usuario:cajero1')).toBeInTheDocument();
    expect(screen.getByText('ruta:/')).toBeInTheDocument();
    expect(almacen.datos.get('caja:refresh')).toBe('R1');
  });
});

describe('SesionProvider', () => {
  it('al abrir la app restaura la sesión con el refresh token guardado', async () => {
    const perfil = perfilDePrueba({ usuario: 'ana' });
    const { cliente } = servidorFalso(
      {
        'POST /auth/refrescar': () => json(tokensDePrueba()),
        'GET /yo': () => json({ perfil, turno_actual: null }),
      },
      almacenMemoria({ 'caja:refresh': 'R0' }),
    );
    montar(cliente, <Estado />, '/');
    expect(await screen.findByText('usuario:ana')).toBeInTheDocument();
    expect(screen.getByText('estado:con_sesion')).toBeInTheDocument();
  });

  it('sin refresh token guardado queda sin sesión', async () => {
    const { cliente } = servidorFalso({});
    montar(cliente, <Estado />, '/');
    expect(await screen.findByText('estado:sin_sesion')).toBeInTheDocument();
  });

  it('si el perfil está inactivo cierra la sesión y lo explica en el login (AUTH-03.3)', async () => {
    const { cliente, almacen } = servidorFalso(
      {
        'POST /auth/refrescar': () => json(tokensDePrueba()),
        'GET /yo': () => json({ perfil: perfilDePrueba({ activo: false }), turno_actual: null }),
        'POST /auth/salir': () => new Response(null, { status: 204 }),
      },
      almacenMemoria({ 'caja:refresh': 'R0' }),
    );
    montar(cliente, rutasLogin, '/');
    expect(await screen.findByText('Tu usuario está desactivado. Habla con el administrador.')).toBeInTheDocument();
    expect(almacen.datos.has('caja:refresh')).toBe(false);
  });

  it('un error USUARIO_INACTIVO en cualquier consulta cierra la sesión', async () => {
    const perfil = perfilDePrueba();
    const { cliente } = servidorFalso(
      {
        'POST /auth/refrescar': () => json(tokensDePrueba()),
        'GET /yo': () => json({ perfil, turno_actual: null }),
        'POST /auth/salir': () => new Response(null, { status: 204 }),
      },
      almacenMemoria({ 'caja:refresh': 'R0' }),
    );
    const qc = montar(cliente, rutasLogin, '/');
    expect(await screen.findByText('estado:con_sesion')).toBeInTheDocument();
    await qc.fetchQuery({ queryKey: ['falla'], queryFn: () => Promise.reject(new ErrorApi('USUARIO_INACTIVO')) }).catch(() => {});
    expect(await screen.findByText('Tu usuario está desactivado. Habla con el administrador.')).toBeInTheDocument();
  });

  it('cerrar sesión revoca en el servidor, limpia tokens y caché (AUTH-05.1)', async () => {
    const perfil = perfilDePrueba();
    const { cliente, almacen, fetch } = servidorFalso(
      {
        'POST /auth/refrescar': () => json(tokensDePrueba()),
        'GET /yo': () => json({ perfil, turno_actual: null }),
        'POST /auth/salir': () => new Response(null, { status: 204 }),
      },
      almacenMemoria({ 'caja:refresh': 'R0' }),
    );
    const qc = montar(cliente, <Estado />, '/');
    await userEvent.click(await screen.findByRole('button', { name: 'salir' }));
    await waitFor(() => expect(screen.getByText('estado:sin_sesion')).toBeInTheDocument());
    expect(fetch.mock.calls.some(([u, i]) => String(u).endsWith('/auth/salir') && i?.method === 'POST')).toBe(true);
    expect(almacen.datos.size).toBe(0);
    expect(qc.getQueryData(['yo'])).toBeUndefined();
  });

  describe('cerrar sesión desactiva el push de este dispositivo (NOTIF-03.8)', () => {
    function conServiceWorker(getRegistration: () => Promise<unknown>) {
      Object.defineProperty(navigator, 'serviceWorker', { value: { getRegistration }, configurable: true });
      return () => Reflect.deleteProperty(navigator, 'serviceWorker');
    }
    function servidor() {
      return servidorFalso(
        {
          'POST /auth/refrescar': () => json(tokensDePrueba()),
          'GET /yo': () => json({ perfil: perfilDePrueba({ rol: 'admin' }), turno_actual: null }),
          'POST /auth/salir': () => new Response(null, { status: 204 }),
          'DELETE /push/suscripcion': () => new Response(null, { status: 204 }),
        },
        almacenMemoria({ 'caja:refresh': 'R0' }),
      );
    }

    it('cancela la suscripción y la borra en el servidor antes de salir', async () => {
      const unsubscribe = vi.fn(async () => true);
      const quitar = conServiceWorker(async () => ({ pushManager: { getSubscription: async () => ({ endpoint: 'https://push.test/1', unsubscribe }) } }));
      try {
        const { cliente, fetch } = servidor();
        montar(cliente, <Estado />, '/');
        await userEvent.click(await screen.findByRole('button', { name: 'salir' }));
        await waitFor(() => expect(screen.getByText('estado:sin_sesion')).toBeInTheDocument());
        expect(unsubscribe).toHaveBeenCalled();
        const metodos = fetch.mock.calls.map(([u, i]) => `${i?.method} ${new URL(String(u)).pathname}`);
        expect(metodos.indexOf('DELETE /v1/push/suscripcion')).toBeGreaterThan(-1);
        expect(metodos.indexOf('DELETE /v1/push/suscripcion')).toBeLessThan(metodos.indexOf('POST /v1/auth/salir'));
      } finally {
        quitar();
      }
    });

    it('si el navegador falla, igual cierra la sesión', async () => {
      const quitar = conServiceWorker(async () => {
        throw new Error('sin service worker');
      });
      try {
        const { cliente } = servidor();
        montar(cliente, <Estado />, '/');
        await userEvent.click(await screen.findByRole('button', { name: 'salir' }));
        await waitFor(() => expect(screen.getByText('estado:sin_sesion')).toBeInTheDocument());
      } finally {
        quitar();
      }
    });
  });

  it('cuando el refresco falla durante el uso, vuelve al login con el aviso (AUTH-06.2)', async () => {
    const perfil = perfilDePrueba();
    let llamadasYo = 0;
    const { cliente } = servidorFalso(
      {
        'POST /auth/refrescar': () =>
          llamadasYo === 0 ? json(tokensDePrueba()) : error('SESION_EXPIRADA', 'Tu sesión expiró. Ingresa de nuevo.', 401),
        'GET /yo': () => {
          llamadasYo += 1;
          return llamadasYo === 1 ? json({ perfil, turno_actual: null }) : error('TOKEN_EXPIRADO', '', 401);
        },
      },
      almacenMemoria({ 'caja:refresh': 'R0' }),
    );
    const qc = montar(cliente, rutasLogin, '/');
    expect(await screen.findByText('estado:con_sesion')).toBeInTheDocument();
    await qc.refetchQueries({ queryKey: ['yo'] });
    expect(await screen.findByText('Tu sesión expiró. Ingresa de nuevo.')).toBeInTheDocument();
  });
});
