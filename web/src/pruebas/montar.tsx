import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { Outlet, RouterProvider, createMemoryRouter } from 'react-router';
import type { Perfil, Turno } from '@caja/shared/tipos';
import { Avisos } from '../components/Avisos';
import { SesionProvider } from '../features/auth/SesionProvider';
import { crearQueryClient } from '../lib/consultas';
import { almacenMemoria, json, perfilDePrueba, servidorFalso, tokensDePrueba, type RutasFalsas } from './servidorFalso';

/**
 * Monta una página con sesión iniciada (perfil y turno dados) y un servidor falso.
 * `ruta` es el patrón (p. ej. '/admin/productos/:id') y `url` la dirección inicial.
 */
export function montarConSesion(
  pagina: ReactNode,
  opciones: { rutas?: RutasFalsas; perfil?: Perfil; turno?: Turno | null; ruta?: string; url?: string; otras?: Record<string, ReactNode> } = {},
) {
  const perfil = opciones.perfil ?? perfilDePrueba();
  const servidor = servidorFalso(
    {
      'POST /auth/refrescar': () => json(tokensDePrueba()),
      'GET /yo': () => json({ perfil, turno_actual: opciones.turno ?? null }),
      ...opciones.rutas,
    },
    almacenMemoria({ 'caja:refresh': 'R0' }),
  );
  const ruta = opciones.ruta ?? '/';
  const router = createMemoryRouter(
    [
      {
        element: (
          <SesionProvider cliente={servidor.cliente}>
            <Outlet />
          </SesionProvider>
        ),
        children: [
          { path: ruta, element: pagina },
          ...Object.entries(opciones.otras ?? {}).map(([path, element]) => ({ path, element })),
          { path: '*', element: <p>otra ruta</p> },
        ],
      },
    ],
    { initialEntries: [opciones.url ?? ruta] },
  );
  const qc = crearQueryClient();
  render(
    <QueryClientProvider client={qc}>
      <Avisos>
        <RouterProvider router={router} />
      </Avisos>
    </QueryClientProvider>,
  );
  return { ...servidor, router, qc };
}

export const esperarTitulo = (texto: string) => screen.findByRole('heading', { level: 1, name: texto });

/** Peticiones hechas a una ruta ("MÉTODO /ruta"), con su cuerpo ya parseado. */
export function llamadas(fetchFalso: ReturnType<typeof servidorFalso>['fetch'], clave: string) {
  const [metodo, ruta] = clave.split(' ');
  return fetchFalso.mock.calls
    .filter(([u, i]) => (i?.method ?? 'GET') === metodo && new URL(String(u)).pathname.replace(/^\/v1/, '') === ruta)
    .map(([u, i]) => ({ url: new URL(String(u)), cuerpo: typeof i?.body === 'string' ? JSON.parse(i.body) : i?.body }));
}
