import { beforeAll, describe, expect, it } from 'vitest';
import { clienteDe, crearUsuario, entrar, pedir, servicio, type UsuarioPrueba } from './ayudas';

let cajero: UsuarioPrueba;
let token: string;
let tokenAdmin: string;
let superToken: string;

beforeAll(async () => {
  cajero = await crearUsuario();
  token = (await entrar(cajero)).access_token;
  tokenAdmin = (await entrar(await crearUsuario({ rol: 'admin' }))).access_token;
  superToken = (await entrar(await crearUsuario({ rol: 'superadmin' }))).access_token;
});

describe('turno del cajero (TURNO-01..08)', () => {
  let turnoId: string;

  it('POST /turnos abre el turno → 201', async () => {
    const r = await pedir('POST', '/turnos', { token, cuerpo: { base: 50000 } });
    expect(r.status).toBe(201);
    expect(r.cuerpo).toMatchObject({ base: 50000, estado: 'abierto', usuario_id: cajero.id });
    turnoId = r.cuerpo.id;
    expect((await pedir('GET', '/yo', { token })).cuerpo.turno_actual.id).toBe(turnoId);
  });

  it('otro POST /turnos responde 409 TURNO_YA_ABIERTO; base inválida 400', async () => {
    const r = await pedir('POST', '/turnos', { token, cuerpo: { base: 0 } });
    expect(r.status).toBe(409);
    expect(r.cuerpo.codigo).toBe('TURNO_YA_ABIERTO');
    expect((await pedir('POST', '/turnos', { token, cuerpo: { base: -1 } })).status).toBe(400);
  });

  it('el resumen del cajero con turno abierto es la vista limitada (TURNO-03.1)', async () => {
    const r = await pedir('GET', `/turnos/${turnoId}/resumen`, { token });
    expect(r.status).toBe(200);
    expect(r.cuerpo).toMatchObject({ vista: 'limitada', num_ventas: 0, total_general: 0 });
    expect(r.cuerpo.esperado).toBeUndefined();
  });

  it('no se puede desactivar al usuario mientras tenga el turno abierto (USR-02.7)', async () => {
    const r = await pedir('PATCH', `/usuarios/${cajero.id}`, { token: superToken, cuerpo: { activo: false } });
    expect(r.status).toBe(409);
    expect(r.cuerpo.codigo).toBe('TURNO_ABIERTO');
    const { data } = await servicio().auth.admin.getUserById(cajero.id);
    expect(data.user?.banned_until ?? null).toBeNull();
    expect((await pedir('GET', '/yo', { token })).status).toBe(200);
  });

  it('un admin no puede cerrar el turno ajeno (TURNO-08)', async () => {
    const r = await pedir('POST', `/turnos/${turnoId}/cerrar`, { token: tokenAdmin, cuerpo: { contado: 50000 } });
    expect(r.status).toBe(403);
    expect(r.cuerpo.codigo).toBe('TURNO_NO_PERMITIDO');
  });

  it('el dueño cierra a ciegas y recibe el resumen completo', async () => {
    const r = await pedir('POST', `/turnos/${turnoId}/cerrar`, { token, cuerpo: { contado: 49000 } });
    expect(r.status).toBe(200);
    expect(r.cuerpo).toMatchObject({ vista: 'completa', estado: 'cerrado', esperado: 50000, contado: 49000, diferencia: -1000 });
    expect((await pedir('GET', '/yo', { token })).cuerpo.turno_actual).toBeNull();
  });

  it('cerrar sin cuerpo válido responde 400 y un id mal formado también', async () => {
    expect((await pedir('POST', `/turnos/${turnoId}/cerrar`, { token, cuerpo: {} })).status).toBe(400);
    expect((await pedir('GET', '/turnos/abc/resumen', { token })).status).toBe(400);
  });
});

describe('listas del turno', () => {
  it('ventas y movimientos paginados con X-Total-Count', async () => {
    const u = await crearUsuario();
    const t = (await entrar(u)).access_token;
    const turno = (await pedir('POST', '/turnos', { token: t, cuerpo: { base: 0 } })).cuerpo;
    const { data: prod } = await servicio().from('productos').insert({ nombre: `Lista ${u.usuario}`, categoria: 'Pruebas', precio: 1000, existencias: 1000 }).select('id').single();
    for (let i = 0; i < 3; i++) {
      const { error } = await clienteDe(t).rpc('registrar_venta', {
        p_clave: crypto.randomUUID(),
        p_items: [{ producto_id: prod!.id, cantidad: 1, precio: 1000 }],
        p_pagos: [{ metodo: 'efectivo', monto: 1000 }],
      });
      expect(error).toBeNull();
    }
    const r = await pedir('GET', `/turnos/${turno.id}/ventas?pagina=1`, { token: t });
    expect(r.status).toBe(200);
    expect(r.headers.get('X-Total-Count')).toBe('3');
    expect(r.cuerpo).toHaveLength(3);
    expect(r.cuerpo[0]).toMatchObject({ total: 1000, estado: 'activa' });
    const m = await pedir('GET', `/turnos/${turno.id}/movimientos`, { token: t });
    expect(m.status).toBe(200);
    expect(m.headers.get('X-Total-Count')).toBe('0');
  });
});

describe('GET /turnos (REP-03, TURNO-07.2)', () => {
  it('el admin ve el historial con el nombre del usuario y filtra por estado', async () => {
    const r = await pedir('GET', '/turnos?estado=cerrado', { token: tokenAdmin });
    expect(r.status).toBe(200);
    expect(r.cuerpo.length).toBeGreaterThan(0);
    expect(r.cuerpo.every((t: { estado: string }) => t.estado === 'cerrado')).toBe(true);
    expect(r.cuerpo[0].usuario).toEqual({ id: expect.any(String), nombre: expect.any(String) });
    expect(Number(r.headers.get('X-Total-Count'))).toBeGreaterThan(0);
  });

  it('filtra por rango de fechas en Bogotá', async () => {
    const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
    const r = await pedir('GET', `/turnos?desde=${hoy}&hasta=${hoy}`, { token: tokenAdmin });
    expect(r.status).toBe(200);
    expect(r.cuerpo.length).toBeGreaterThan(0);
    const viejo = await pedir('GET', '/turnos?desde=2020-01-01&hasta=2020-01-31', { token: tokenAdmin });
    expect(viejo.cuerpo).toEqual([]);
    expect((await pedir('GET', '/turnos?desde=2026-12-05&hasta=2026-12-01', { token: tokenAdmin })).status).toBe(400);
  });

  it('un cajero no ve el historial general', async () => {
    expect((await pedir('GET', '/turnos', { token })).status).toBe(403);
  });
});
