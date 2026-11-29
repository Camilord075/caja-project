import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { ResumenTurnoCompleto } from '@caja/shared/tipos';
import { esperarTitulo, llamadas, montarConSesion } from '../../pruebas/montar';
import { json, perfilDePrueba, type RutasFalsas } from '../../pruebas/servidorFalso';
import { TurnoDetallePage } from './TurnoDetallePage';
import { TurnosPage } from './TurnosPage';

const admin = perfilDePrueba({ rol: 'admin' });
const n = (s: string | null | undefined) => (s ?? '').replace(/\u00a0/g, ' ');
const hace = (horas: number) => new Date(Date.now() - horas * 3600_000).toISOString();

const turno = (id: string, extra: object) => ({
  id, usuario_id: 'u1', abierto_en: hace(30), base: 50000, cerrado_en: hace(20), efectivo_contado: 61000, efectivo_esperado: 62000,
  diferencia: -1000, estado: 'cerrado', usuario: { id: 'u1', nombre: 'Carlos Cajero' }, ...extra,
});

function montarLista(rutas: RutasFalsas = {}) {
  return montarConSesion(<TurnosPage />, {
    perfil: admin,
    otras: { '/admin/turnos/:id': <h1>Detalle</h1> },
    rutas: {
      'GET /turnos': (_c, _i, url) =>
        url.searchParams.get('estado') === 'abierto' && !url.searchParams.has('desde')
          ? json([], 200, { 'X-Total-Count': '0' })
          : json([turno('t1', {}), turno('t2', { usuario_id: 'u2', usuario: { id: 'u2', nombre: 'Camila' }, diferencia: 500, efectivo_contado: 62500, estado: 'cerrado_pendiente' })], 200, { 'X-Total-Count': '2' }),
      ...rutas,
    },
  });
}

describe('TurnosPage (REP-03)', () => {
  it('lista los turnos con base, esperado, contado, diferencia (con texto) y estado', async () => {
    montarLista();
    await esperarTitulo('Turnos');
    const fila = (await screen.findAllByRole('row', { name: /Carlos Cajero/ }))[0]!;
    expect(n(fila.textContent)).toContain('$ 50.000');
    expect(n(fila.textContent)).toContain('$ 62.000');
    expect(n(fila.textContent)).toContain('$ 61.000');
    expect(n(fila.textContent)).toContain('-$ 1.000');
    expect(within(fila).getByText('Faltante')).toBeInTheDocument();
    expect(within(fila).getByText('Cerrado')).toBeInTheDocument();
    const otra = screen.getAllByRole('row', { name: /Camila/ })[0]!;
    expect(within(otra).getByText('Sobrante')).toBeInTheDocument();
    expect(within(otra).getByText('Pendiente de revisión')).toBeInTheDocument();
  });

  it('filtra por estado, usuario y rango pidiéndolo a la API', async () => {
    const { fetch } = montarLista();
    await screen.findAllByRole('row', { name: /Carlos/ });
    await userEvent.selectOptions(screen.getByLabelText('Estado'), 'cerrado_pendiente');
    await userEvent.selectOptions(screen.getByLabelText('Usuario'), 'u2');
    await userEvent.click(screen.getByRole('button', { name: 'Este mes' }));
    await waitFor(() => {
      const q = llamadas(fetch, 'GET /turnos').at(-1)!.url.searchParams;
      expect(q.get('estado')).toBe('cerrado_pendiente');
      expect(q.get('usuario_id')).toBe('u2');
      expect(q.get('desde')).toMatch(/-01$/);
    });
  });

  it('muestra los turnos abiertos con su antigüedad (TURNO-07.2)', async () => {
    montarLista({
      'GET /turnos': () =>
        json([turno('t3', { estado: 'abierto', abierto_en: hace(26), cerrado_en: null, efectivo_contado: null, efectivo_esperado: null, diferencia: null })], 200, { 'X-Total-Count': '1' }),
    });
    const abiertos = await screen.findByRole('region', { name: 'Turnos abiertos ahora' });
    expect(within(abiertos).getByText(/Carlos Cajero/)).toBeInTheDocument();
    expect(within(abiertos).getByText(/abierto hace 1 día/)).toBeInTheDocument();
  });
});

const resumen: ResumenTurnoCompleto = {
  vista: 'completa', id: 't1', estado: 'cerrado_pendiente', usuario: { id: 'u1', nombre: 'Carlos Cajero' }, abierto_en: hace(30), cerrado_en: hace(20),
  base: 50000, ventas: { num: 2, total: 18000, anuladas_num: 0, anuladas_valor: 0 },
  por_metodo: { efectivo: 10000, datafono: 8000, transferencia: { total: 0, nequi: 0, daviplata: 0, bancolombia: 0, otro: 0 } },
  ingresos_efectivo: 0, ingresos_otros: 0, egresos_efectivo: { aprobados: 0, pendientes: 0, rechazados: 0 }, egresos_otros: 0,
  esperado: 60000, contado: 60000, diferencia: 0, pendientes: { egresos: 0, anulaciones: 1 },
};
const venta = (numero: number, estado = 'activa') => ({
  id: `v${numero}`, numero, turno_id: 't1', usuario_id: 'u1', creada_en: hace(25), total: 9000, estado,
  motivo_solicitud: null, solicitada_en: null, motivo_anulacion: null, motivo_rechazo: null,
});

function montarDetalle(rutas: RutasFalsas = {}) {
  return montarConSesion(<TurnoDetallePage />, {
    perfil: admin,
    ruta: '/admin/turnos/:id',
    url: '/admin/turnos/t1',
    rutas: {
      'GET /turnos/t1/resumen': () => json(resumen),
      'GET /turnos/t1/ventas': () => json([venta(7), venta(8, 'anulacion_solicitada')], 200, { 'X-Total-Count': '2' }),
      'GET /turnos/t1/movimientos': () =>
        json([{ id: 'm1', turno_id: 't1', tipo: 'egreso', concepto: 'Hielo', monto: 2000, metodo: 'efectivo', soporte_path: null, estado: 'aprobado', registrado_por: 'u1', revisado_por: 'a1', revisado_en: hace(19), motivo_rechazo: null, venta_devuelta_id: null, creado_en: hace(24) }], 200, { 'X-Total-Count': '1' }),
      ...rutas,
    },
  });
}

describe('TurnoDetallePage (REP-03.2)', () => {
  it('muestra el resumen completo, las ventas y los movimientos', async () => {
    montarDetalle();
    await esperarTitulo('Turno de Carlos Cajero');
    expect(await screen.findByRole('region', { name: 'Efectivo' })).toBeInTheDocument();
    expect(screen.getByText('Venta #7')).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Movimientos del turno' })).getByText(/Hielo/)).toBeInTheDocument();
  });

  it('el admin anula directamente una venta activa con motivo (ANUL-02.3)', async () => {
    const { fetch } = montarDetalle({ 'POST /ventas/v7/anular': () => json(venta(7, 'anulada')) });
    await screen.findByText('Venta #7');
    expect(screen.queryByRole('button', { name: 'Anular la venta #8' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Anular la venta #7' }));
    const dialogo = screen.getByRole('dialog', { name: 'Anular la venta #7' });
    await userEvent.type(within(dialogo).getByLabelText('Motivo'), 'Venta duplicada');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Anular venta' }));
    await waitFor(() => expect(llamadas(fetch, 'POST /ventas/v7/anular')[0]!.cuerpo).toEqual({ motivo: 'Venta duplicada' }));
  });

  it('en un turno cerrado no ofrece anular', async () => {
    montarDetalle({ 'GET /turnos/t1/resumen': () => json({ ...resumen, estado: 'cerrado' }) });
    await screen.findByText('Venta #7');
    await screen.findByRole('region', { name: 'Efectivo' });
    expect(screen.queryByRole('button', { name: /Anular la venta/ })).not.toBeInTheDocument();
  });
});
