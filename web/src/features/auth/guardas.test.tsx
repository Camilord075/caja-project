import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { Perfil, Turno } from '@caja/shared/tipos';
import { Avisos } from '../../components/Avisos';
import { crearQueryClient } from '../../lib/consultas';
import { TemaProvider } from '../../lib/TemaProvider';
import { crearRutas } from '../../router';
import { almacenMemoria, error, json, perfilDePrueba, servidorFalso, tokensDePrueba } from '../../pruebas/servidorFalso';

const turno: Turno = {
  id: 't1',
  usuario_id: 'u1',
  abierto_en: new Date().toISOString(),
  base: 0,
  cerrado_en: null,
  efectivo_contado: null,
  efectivo_esperado: null,
  diferencia: null,
  estado: 'abierto',
};

/** Monta la app completa con sesión guardada (o sin ella) y un perfil dado. */
function montar(ruta: string, perfil: Perfil | null, opciones: { turno?: Turno | null; extra?: Parameters<typeof servidorFalso>[0] } = {}) {
  let perfilActual = perfil;
  const { cliente, fetch, almacen } = servidorFalso(
    {
      'POST /auth/refrescar': () => json(tokensDePrueba()),
      'GET /yo': () => json({ perfil: perfilActual, turno_actual: opciones.turno ?? null }),
      'POST /auth/login': () => json({ ...tokensDePrueba(), perfil: perfilActual }),
      'POST /auth/salir': () => new Response(null, { status: 204 }),
      ...opciones.extra,
    },
    almacenMemoria(perfil ? { 'caja:refresh': 'R0' } : {}),
  );
  const router = createMemoryRouter(crearRutas(cliente), { initialEntries: [ruta] });
  render(
    <TemaProvider almacen={almacenMemoria()}>
      <QueryClientProvider client={crearQueryClient()}>
        <Avisos>
          <RouterProvider router={router} />
        </Avisos>
      </QueryClientProvider>
    </TemaProvider>,
  );
  return {
    router,
    fetch,
    almacen,
    cambiarPerfil: (p: Perfil) => {
      perfilActual = p;
    },
  };
}

const titulo = (texto: string) => screen.findByRole('heading', { level: 1, name: texto });

describe('guardas de rutas (AUTH-04)', () => {
  it('sin sesión lleva al login y, al entrar, vuelve a la ruta pedida', async () => {
    const { router, cambiarPerfil } = montar('/mi-turno', null, { turno });
    cambiarPerfil(perfilDePrueba());
    await titulo('Kioski');
    expect(router.state.location.pathname).toBe('/login');
    await userEvent.type(screen.getByLabelText('Usuario'), 'cajero1');
    await userEvent.type(screen.getByLabelText('Contraseña'), 'clave1234');
    await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
    await titulo('Mi turno');
    expect(router.state.location.pathname).toBe('/mi-turno');
  });

  it('con cambio de clave pendiente solo permite /cambiar-clave (AUTH-02.1)', async () => {
    const { router } = montar('/admin/tablero', perfilDePrueba({ rol: 'admin', debe_cambiar_clave: true }));
    await titulo('Cambiar contraseña');
    expect(router.state.location.pathname).toBe('/cambiar-clave');
    expect(screen.getByText(/contraseña temporal/i)).toBeInTheDocument();
  });

  it('un cajero en /admin/* va a su inicio (sin turno: abrir turno)', async () => {
    const { router } = montar('/admin/tablero', perfilDePrueba());
    await titulo('Abrir turno');
    expect(router.state.location.pathname).toBe('/turno/abrir');
  });

  it('un admin en /superadmin/* va a su inicio (sin turno: pendientes)', async () => {
    const { router } = montar('/superadmin/usuarios', perfilDePrueba({ rol: 'admin' }));
    await titulo('Pendientes');
    expect(router.state.location.pathname).toBe('/admin/pendientes');
  });

  it('con turno abierto el inicio es la pantalla de venta (TURNO-01.4)', async () => {
    const { router } = montar('/', perfilDePrueba(), { turno });
    await titulo('Venta');
    expect(router.state.location.pathname).toBe('/venta');
  });

  it('un admin en /superadmin/ajustes va a su inicio (VENTA-09.2)', async () => {
    const { router } = montar('/superadmin/ajustes', perfilDePrueba({ rol: 'admin' }));
    await titulo('Pendientes');
    expect(router.state.location.pathname).toBe('/admin/pendientes');
  });

  it('el superadmin puede entrar a ajustes', async () => {
    montar('/superadmin/ajustes', perfilDePrueba({ rol: 'superadmin' }));
    await titulo('Ajustes');
  });

  it('el superadmin puede entrar a usuarios', async () => {
    montar('/superadmin/usuarios', perfilDePrueba({ rol: 'superadmin' }));
    await titulo('Usuarios');
  });

  it('una ruta desconocida lleva al inicio', async () => {
    const { router } = montar('/no-existe', perfilDePrueba(), { turno });
    await titulo('Venta');
    expect(router.state.location.pathname).toBe('/venta');
  });
});

describe('menú por rol', () => {
  const opciones = async () => {
    await userEvent.click(await screen.findByRole('button', { name: 'Menú' }));
    const nav = screen.getByRole('navigation', { name: 'Menú principal' });
    return within(nav)
      .getAllByRole('link')
      .map((a) => a.textContent);
  };

  it('el cajero ve solo sus opciones', async () => {
    montar('/mi-turno', perfilDePrueba(), { turno });
    await titulo('Mi turno');
    const o = await opciones();
    expect(o).toEqual(expect.arrayContaining(['Venta', 'Mi turno', 'Mis solicitudes', 'Inventario', 'Cambiar contraseña']));
    expect(o).not.toContain('Productos');
    expect(o).not.toContain('Usuarios');
    expect(o).not.toContain('Ajustes');
  });

  it('el admin ve las opciones de administración pero no usuarios', async () => {
    montar('/admin/pendientes', perfilDePrueba({ rol: 'admin' }));
    await titulo('Pendientes');
    const o = await opciones();
    expect(o).toEqual(expect.arrayContaining(['Pendientes', 'Tablero', 'Turnos', 'Productos', 'Inventario', 'Exportar', 'Auditoría']));
    expect(o).not.toContain('Usuarios');
    expect(o).not.toContain('Ajustes');
  });

  it('el selector de tema está arriba, fuera del menú, para el cajero y el admin (NFR-14.3)', async () => {
    montar('/mi-turno', perfilDePrueba(), { turno });
    await titulo('Mi turno');
    const grupo = screen.getByRole('radiogroup', { name: 'Tema' });
    expect(within(grupo).getAllByRole('radio').map((r) => r.getAttribute('aria-label'))).toEqual(['Sistema', 'Claro', 'Oscuro']);
    expect(grupo.closest('header')).not.toBeNull();
    await userEvent.click(await screen.findByRole('button', { name: 'Menú' }));
    expect(within(screen.getByRole('navigation', { name: 'Menú principal' })).queryByRole('radiogroup')).not.toBeInTheDocument();
  });

  it('el admin también tiene el selector arriba, y la marca dice Kioski (NFR-02.1)', async () => {
    montar('/admin/pendientes', perfilDePrueba({ rol: 'admin' }));
    await titulo('Pendientes');
    expect(screen.getByRole('radiogroup', { name: 'Tema' })).toBeInTheDocument();
    expect(screen.getAllByText('Kioski').length).toBeGreaterThanOrEqual(1);
    // La marca del menú lleva el logo, no la "K" de texto.
    expect(document.querySelector('img[src="/pwa-64x64.png"]')).not.toBeNull();
    expect(screen.queryByText('K', { exact: true })).toBeNull();
  });

  it('el superadmin además ve usuarios y ajustes (VENTA-09.2)', async () => {
    montar('/admin/pendientes', perfilDePrueba({ rol: 'superadmin' }));
    await titulo('Pendientes');
    expect(await opciones()).toEqual(expect.arrayContaining(['Usuarios', 'Ajustes']));
  });

  it('al cerrar sesión con turno abierto avisa que el turno sigue abierto (AUTH-05.2)', async () => {
    const { router } = montar('/mi-turno', perfilDePrueba(), { turno });
    await titulo('Mi turno');
    await userEvent.click(screen.getByRole('button', { name: 'Menú' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    const dialogo = screen.getByRole('dialog', { name: 'Cerrar sesión' });
    expect(dialogo).toHaveTextContent('Tu turno sigue abierto');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Cerrar sesión' }));
    await titulo('Kioski');
    expect(router.state.location.pathname).toBe('/login');
  });
});

describe('CambiarClavePage (AUTH-02)', () => {
  it('valida la confirmación y, al guardar, entra a la app', async () => {
    const pendiente = perfilDePrueba({ debe_cambiar_clave: true });
    const { router, cambiarPerfil, almacen } = montar('/cambiar-clave', pendiente, {
      extra: {
        'POST /auth/cambiar-clave': (cuerpo) => {
          expect(cuerpo).toEqual({ actual: 'temporal1', nueva: 'nuevaClave9' });
          const listo = { ...pendiente, debe_cambiar_clave: false };
          cambiarPerfil(listo);
          return json({ perfil: listo, ...tokensDePrueba(), refresh_token: 'R-nuevo' });
        },
      },
    });
    await titulo('Cambiar contraseña');
    await userEvent.type(screen.getByLabelText('Contraseña actual'), 'temporal1');
    await userEvent.type(screen.getByLabelText('Nueva contraseña'), 'nuevaClave9');
    await userEvent.type(screen.getByLabelText('Repite la nueva contraseña'), 'otraCosa99');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
    expect(await screen.findByText('Las contraseñas no coinciden.')).toBeInTheDocument();

    await userEvent.clear(screen.getByLabelText('Repite la nueva contraseña'));
    await userEvent.type(screen.getByLabelText('Repite la nueva contraseña'), 'nuevaClave9');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
    await titulo('Abrir turno');
    expect(router.state.location.pathname).toBe('/turno/abrir');
    expect(almacen.datos.get('caja:refresh')).toBe('R-nuevo');
  });

  it('muestra el error del servidor junto al campo', async () => {
    montar('/cambiar-clave', perfilDePrueba({ debe_cambiar_clave: true }), {
      extra: {
        'POST /auth/cambiar-clave': () => error('CLAVE_ACTUAL_INCORRECTA', 'La contraseña actual no es correcta.', 400),
      },
    });
    await titulo('Cambiar contraseña');
    await userEvent.type(screen.getByLabelText('Contraseña actual'), 'mala');
    await userEvent.type(screen.getByLabelText('Nueva contraseña'), 'nuevaClave9');
    await userEvent.type(screen.getByLabelText('Repite la nueva contraseña'), 'nuevaClave9');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
    expect(await screen.findByText('La contraseña actual no es correcta.')).toBeInTheDocument();
  });
});
