import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { esperarTitulo, llamadas, montarApp, montarConSesion } from '../../pruebas/montar';
import { error, json, perfilDePrueba, type RutasFalsas } from '../../pruebas/servidorFalso';
import { PendientesPage } from './PendientesPage';

const admin = perfilDePrueba({ rol: 'admin', usuario: 'admin1', nombre: 'Ana Admin' });
const pendientes = () => [
  { tipo: 'egreso', id: 'm1', turno_id: 't1', turno_estado: 'abierto', usuario_nombre: 'Carlos', monto: 3000, texto: 'Hielo', metodo: 'efectivo', numero_venta: null, soporte_path: 'u/r.webp', creado_en: '2026-12-01T14:00:00Z' },
  { tipo: 'anulacion', id: 'v12', turno_id: 't1', turno_estado: 'cerrado_pendiente', usuario_nombre: 'Carlos', monto: 8000, texto: 'Cliente desistió', metodo: null, numero_venta: 12, soporte_path: null, creado_en: '2026-12-01T15:00:00Z' },
];

afterEach(() => vi.restoreAllMocks());

function montar(rutas: RutasFalsas = {}) {
  let lista = pendientes();
  const app = montarConSesion(<PendientesPage />, {
    perfil: admin,
    rutas: {
      'GET /pendientes': () => json(lista),
      'GET /pendientes/contador': () => json({ total: lista.length }),
      'POST /movimientos/m1/revisar': () => {
        lista = lista.filter((p) => p.id !== 'm1');
        return json({ id: 'm1', estado: 'aprobado' });
      },
      'POST /ventas/v12/resolver-anulacion': () => {
        lista = lista.filter((p) => p.id !== 'v12');
        return json({ id: 'v12', estado: 'activa' });
      },
      ...rutas,
    },
  });
  return app;
}

const items = () => screen.getAllByRole('listitem');

describe('PendientesPage (REP-01)', () => {
  it('lista egresos y anulaciones en el orden del servidor con sus datos', async () => {
    montar();
    await esperarTitulo('Pendientes');
    await screen.findByText('Hielo');
    expect(items()).toHaveLength(2);
    const [egreso, anulacion] = items();
    expect(within(egreso!).getByText('Egreso')).toBeInTheDocument();
    expect(within(egreso!).getByText('Turno abierto')).toBeInTheDocument();
    expect(within(egreso!).getByRole('button', { name: 'Ver recibo' })).toBeInTheDocument();
    expect(within(anulacion!).getByText('Anulación · Venta #12')).toBeInTheDocument();
    expect(within(anulacion!).getByText('Turno cerrado, pendiente de revisión')).toBeInTheDocument();
    expect(within(anulacion!).getByText('Cliente desistió')).toBeInTheDocument();
  });

  it('aprobar quita el elemento sin recargar la pantalla (REP-01.3)', async () => {
    const { fetch } = montar();
    await screen.findByText('Hielo');
    await userEvent.click(within(items()[0]!).getByRole('button', { name: 'Aprobar' }));
    await waitFor(() => expect(screen.queryByText('Hielo')).not.toBeInTheDocument());
    expect(llamadas(fetch, 'POST /movimientos/m1/revisar')[0]!.cuerpo).toEqual({ aprobar: true });
    expect(await screen.findByText('Egreso aprobado.')).toBeInTheDocument();
  });

  it('rechazar exige motivo (MOV-03.2, ANUL-02.4)', async () => {
    const { fetch } = montar();
    await screen.findByText('Cliente desistió');
    const anulacion = items()[1]!;
    await userEvent.click(within(anulacion).getByRole('button', { name: 'Rechazar' }));
    const dialogo = screen.getByRole('dialog', { name: 'Rechazar solicitud' });
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Rechazar' }));
    expect(within(dialogo).getByText('Escribe un motivo de 3 a 200 caracteres.')).toBeInTheDocument();
    await userEvent.type(within(dialogo).getByLabelText('Motivo del rechazo'), 'La venta sí se entregó');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Rechazar' }));
    await waitFor(() => expect(screen.queryByText('Cliente desistió')).not.toBeInTheDocument());
    expect(llamadas(fetch, 'POST /ventas/v12/resolver-anulacion')[0]!.cuerpo).toEqual({ aprobar: false, motivo_rechazo: 'La venta sí se entregó' });
  });

  it('si otra persona ya lo resolvió, avisa y refresca la lista (MOV-03.3)', async () => {
    let lista = pendientes();
    const { fetch } = montar({
      'GET /pendientes': () => json(lista),
      'POST /movimientos/m1/revisar': () => {
        lista = lista.filter((p) => p.id !== 'm1');
        return error('YA_REVISADO', 'Otra persona ya resolvió esta solicitud.', 409);
      },
    });
    await screen.findByText('Hielo');
    await userEvent.click(within(items()[0]!).getByRole('button', { name: 'Aprobar' }));
    expect(await screen.findByText('Otra persona ya resolvió esta solicitud.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Hielo')).not.toBeInTheDocument());
    expect(llamadas(fetch, 'GET /pendientes').length).toBeGreaterThanOrEqual(2);
  });

  it('muestra el detalle de la venta con sus pagos (REP-01.4)', async () => {
    montar({
      'GET /ventas/v12': () =>
        json({
          id: 'v12', numero: 12, turno_id: 't1', usuario_id: 'u', creada_en: '2026-12-01T15:00:00Z', total: 8000, estado: 'anulacion_solicitada',
          motivo_solicitud: 'Cliente desistió', solicitada_en: null, motivo_anulacion: null, motivo_rechazo: null,
          items: [{ id: 'i', producto_id: 'p', nombre_producto: 'Empanada', cantidad: 2, precio_unitario: 4000, subtotal: 8000 }],
          pagos: [{ id: 'pg', metodo: 'transferencia', subtipo: 'nequi', monto: 8000, referencia: 'N1' }],
        }),
    });
    await screen.findByText('Cliente desistió');
    await userEvent.click(within(items()[1]!).getByRole('button', { name: 'Ver venta' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Venta #12' });
    expect(await within(dialogo).findByText('Empanada')).toBeInTheDocument();
    expect(within(dialogo).getByText(/Transferencia \(nequi\) · N1/)).toBeInTheDocument();
  });

  it('sin pendientes muestra un mensaje', async () => {
    montar({ 'GET /pendientes': () => json([]) });
    expect(await screen.findByText('No hay pendientes por revisar.')).toBeInTheDocument();
  });
});

describe('contador de pendientes en el menú (REP-01.2)', () => {
  it('el admin ve el número junto a Pendientes; el cajero no lo consulta', async () => {
    const app = await montarApp('/admin/tablero', { perfil: admin, rutas: { 'GET /pendientes/contador': () => json({ total: 4 }) } });
    await esperarTitulo('Tablero');
    await userEvent.click(screen.getByRole('button', { name: 'Menú' }));
    const enlace = within(screen.getByRole('navigation', { name: 'Menú principal' })).getByRole('link', { name: /Pendientes/ });
    expect(await within(enlace).findByText('4')).toBeInTheDocument();
    expect(enlace).toHaveAccessibleName('Pendientes (4 pendientes)');
    expect(llamadas(app.fetch, 'GET /pendientes/contador').length).toBeGreaterThan(0);
  });

  it('el cajero no pide el contador', async () => {
    const app = await montarApp('/mis-solicitudes', { rutas: { 'GET /mis-solicitudes': () => json({ anulaciones: [], egresos: [] }) } });
    await esperarTitulo('Mis solicitudes');
    expect(llamadas(app.fetch, 'GET /pendientes/contador')).toHaveLength(0);
  });
});

describe('Pendientes desde una notificación (NOTIF-04)', () => {
  const notif = (extra: Record<string, unknown> = {}) => ({
    id: 'n1', tipo: 'anulacion_solicitada', movimiento_id: null, venta_id: 'v12', numero: 12, titulo: 'Solicitud de anulación',
    cuerpo: 'Venta #12 · $ 8.000 · Cliente desistió · Carlos', origen_nombre: 'Carlos', creada_en: '2026-12-01T15:00:00Z',
    leida_en: null, resuelta_en: null, resultado: null, resuelta_por_nombre: null, ...extra,
  });

  function montarDesde(n: ReturnType<typeof notif> | null, rutas: RutasFalsas = {}) {
    let lista = pendientes();
    return montarConSesion(<PendientesPage />, {
      perfil: admin,
      ruta: '/admin/pendientes',
      url: '/admin/pendientes?notificacion=n1',
      rutas: {
        'GET /pendientes': () => json(lista),
        'GET /pendientes/contador': () => json({ total: lista.length, notificaciones: 1 }),
        'GET /notificaciones/n1': () => (n ? json(n) : error('NO_ENCONTRADO', 'No se encontró.', 404)),
        'POST /notificaciones/leidas': () => json({ cambiadas: 1 }),
        'POST /ventas/v12/resolver-anulacion': () => {
          lista = lista.filter((p) => p.id !== 'v12');
          return json({ id: 'v12', estado: 'anulada' });
        },
        ...rutas,
      },
    });
  }

  it('resalta la solicitud con "Nueva", le da el foco, la marca leída y limpia la URL', async () => {
    const { fetch, router } = montarDesde(notif());
    const fila = await screen.findByText('Nueva');
    const li = fila.closest('li')!;
    expect(li).toHaveAttribute('data-resaltada', 'true');
    expect(within(li).getByText(/Anulación · Venta #12/)).toBeInTheDocument();
    await waitFor(() => expect(li).toHaveFocus());
    expect(li).toHaveAccessibleDescription('Nueva');
    expect(items().filter((x) => x.hasAttribute('data-resaltada'))).toHaveLength(1);
    await waitFor(() => expect(llamadas(fetch, 'POST /notificaciones/leidas')[0]!.cuerpo).toEqual({ ids: ['n1'] }));
    expect(router.state.location.search).toBe('');
    // Lista para revisar ahí mismo (REP-01.4).
    expect(within(li).getByRole('button', { name: 'Aprobar' })).toBeInTheDocument();
    expect(within(li).getByRole('button', { name: 'Ver venta' })).toBeInTheDocument();
  });

  it('el resaltado se quita al resolverla', async () => {
    montarDesde(notif());
    const li = (await screen.findByText('Nueva')).closest('li')!;
    await userEvent.click(within(li).getByRole('button', { name: 'Aprobar' }));
    await waitFor(() => expect(screen.queryByText('Nueva')).not.toBeInTheDocument());
    expect(screen.queryByText('Cliente desistió')).not.toBeInTheDocument();
  });

  it('un egreso se resalta igual', async () => {
    montarDesde(notif({ tipo: 'egreso_pendiente', movimiento_id: 'm1', venta_id: null, numero: null }));
    const li = (await screen.findByText('Nueva')).closest('li')!;
    expect(within(li).getByText('Hielo')).toBeInTheDocument();
  });

  it('ya revisada por otro admin: lo avisa y deja la bandeja normal', async () => {
    montarDesde(notif({ resultado: 'aprobada', resuelta_en: '2026-12-01T16:00:00Z', resuelta_por_nombre: 'Pedro Admin', leida_en: '2026-12-01T16:00:00Z' }));
    expect(await screen.findByText('Esta solicitud ya fue revisada por Pedro Admin: aprobada.')).toBeInTheDocument();
    await screen.findByText('Hielo');
    expect(screen.queryByText('Nueva')).not.toBeInTheDocument();
  });

  it('inexistente: "La notificación ya no existe."', async () => {
    montarDesde(null);
    expect(await screen.findByText('La notificación ya no existe.')).toBeInTheDocument();
    expect(await screen.findByText('Hielo')).toBeInTheDocument();
  });

  it('un cajero con esa URL no ve Pendientes (NOTIF-04.5)', async () => {
    const { router } = await montarApp('/admin/pendientes?notificacion=n1', { rutas: { 'GET /pendientes': () => json([]) } });
    await waitFor(() => expect(router.state.location.pathname).not.toBe('/admin/pendientes'));
  });

  it('sin sesión, el ingreso vuelve a la solicitud (NOTIF-04.3)', async () => {
    const { crearRutas } = await import('../../router');
    const { createMemoryRouter, RouterProvider } = await import('react-router');
    const { QueryClientProvider } = await import('@tanstack/react-query');
    const { render } = await import('@testing-library/react');
    const { crearQueryClient } = await import('../../lib/consultas');
    const { TemaProvider } = await import('../../lib/TemaProvider');
    const { Avisos } = await import('../../components/Avisos');
    const { servidorFalso, almacenMemoria } = await import('../../pruebas/servidorFalso');
    const { cliente } = servidorFalso({}, almacenMemoria());
    const router = createMemoryRouter(crearRutas(cliente), { initialEntries: ['/admin/pendientes?notificacion=n1'] });
    render(
      <TemaProvider almacen={almacenMemoria()}>
        <QueryClientProvider client={crearQueryClient()}>
          <Avisos>
            <RouterProvider router={router} />
          </Avisos>
        </QueryClientProvider>
      </TemaProvider>,
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(router.state.location.state).toEqual({ desde: '/admin/pendientes?notificacion=n1' });
  });
});
