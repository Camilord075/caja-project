import { beforeAll, describe, expect, it } from 'vitest';
import { clienteDe, crearUsuario, entrar, imagenFalsa, pedir, pedirBinario, servicio, usuarioUnico } from './ayudas';

let cajero: { id: string; token: string };
let tokenOtro: string;
let tokenAdmin: string;

beforeAll(async () => {
  const c = await crearUsuario();
  cajero = { id: c.id, token: (await entrar(c)).access_token };
  tokenOtro = (await entrar(await crearUsuario())).access_token;
  tokenAdmin = (await entrar(await crearUsuario({ rol: 'admin' }))).access_token;
  expect((await pedir('POST', '/turnos', { token: cajero.token, cuerpo: { base: 20000 } })).status).toBe(201);
});

const egreso = (extra: Record<string, unknown> = {}) => ({ tipo: 'egreso', concepto: 'Compra de hielo', monto: 3000, metodo: 'efectivo', ...extra });

describe('POST /recibos y /movimientos (MOV-01, MOV-02)', () => {
  it('sube el recibo en la carpeta del usuario y registra el egreso pendiente', async () => {
    const r = await pedirBinario('POST', '/recibos', cajero.token, imagenFalsa('webp'), 'image/webp');
    expect(r.status).toBe(201);
    expect(r.cuerpo.soporte_path).toMatch(new RegExp(`^${cajero.id}/[0-9a-f-]{36}\\.webp$`));
    const m = await pedir('POST', '/movimientos', { token: cajero.token, cuerpo: egreso({ soporte_path: r.cuerpo.soporte_path }) });
    expect(m.status).toBe(201);
    expect(m.cuerpo).toMatchObject({ estado: 'pendiente', concepto: 'Compra de hielo', soporte_path: r.cuerpo.soporte_path });
  });

  it('valida la forma antes de llamar a la base de datos', async () => {
    const r = await pedir('POST', '/movimientos', { token: cajero.token, cuerpo: egreso({ concepto: 'ab' }) });
    expect(r.status).toBe(400);
    expect(r.cuerpo.detalle.codigos.concepto).toBe('CONCEPTO_INVALIDO');
  });

  it('un cajero no registra ingresos → 403', async () => {
    const r = await pedir('POST', '/movimientos', { token: cajero.token, cuerpo: egreso({ tipo: 'ingreso' }) });
    expect(r.status).toBe(403);
  });

  it('un recibo inválido se rechaza al subirlo', async () => {
    const r = await pedirBinario('POST', '/recibos', cajero.token, new TextEncoder().encode('hola'), 'image/jpeg');
    expect(r.status).toBe(400);
    expect(r.cuerpo.codigo).toBe('IMAGEN_INVALIDA');
  });
});

describe('GET /movimientos/:id/recibo (MOV-05)', () => {
  it('entrega una URL firmada al dueño y al admin; otro cajero no la obtiene', async () => {
    const { soporte_path } = (await pedirBinario('POST', '/recibos', cajero.token, imagenFalsa('jpeg'), 'image/jpeg')).cuerpo;
    const m = (await pedir('POST', '/movimientos', { token: cajero.token, cuerpo: egreso({ soporte_path }) })).cuerpo;

    const propio = await pedir('GET', `/movimientos/${m.id}/recibo`, { token: cajero.token });
    expect(propio.status).toBe(200);
    expect(propio.cuerpo.url).toContain('/storage/v1/object/sign/recibos/');
    expect((await fetch(propio.cuerpo.url)).status).toBe(200);

    expect((await pedir('GET', `/movimientos/${m.id}/recibo`, { token: tokenAdmin })).status).toBe(200);
    expect((await pedir('GET', `/movimientos/${m.id}/recibo`, { token: tokenOtro })).status).toBe(404);
  });

  it('un movimiento sin recibo responde 404', async () => {
    const m = (await pedir('POST', '/movimientos', { token: cajero.token, cuerpo: egreso() })).cuerpo;
    expect((await pedir('GET', `/movimientos/${m.id}/recibo`, { token: cajero.token })).status).toBe(404);
  });
});

describe('POST /movimientos/:id/revisar (MOV-03)', () => {
  it('el admin aprueba; una segunda revisión responde 409 YA_REVISADO', async () => {
    const m = (await pedir('POST', '/movimientos', { token: cajero.token, cuerpo: egreso() })).cuerpo;
    const r = await pedir('POST', `/movimientos/${m.id}/revisar`, { token: tokenAdmin, cuerpo: { aprobar: true } });
    expect(r.status).toBe(200);
    expect(r.cuerpo.estado).toBe('aprobado');
    const r2 = await pedir('POST', `/movimientos/${m.id}/revisar`, { token: tokenAdmin, cuerpo: { aprobar: false, motivo: 'Tarde' } });
    expect(r2.status).toBe(409);
    expect(r2.cuerpo.codigo).toBe('YA_REVISADO');
  });

  it('rechazar sin motivo responde 400 y un cajero no revisa', async () => {
    const m = (await pedir('POST', '/movimientos', { token: cajero.token, cuerpo: egreso() })).cuerpo;
    const r = await pedir('POST', `/movimientos/${m.id}/revisar`, { token: tokenAdmin, cuerpo: { aprobar: false } });
    expect(r.status).toBe(400);
    expect(r.cuerpo.detalle.codigos.motivo).toBe('MOTIVO_REQUERIDO');
    expect((await pedir('POST', `/movimientos/${m.id}/revisar`, { token: cajero.token, cuerpo: { aprobar: true } })).status).toBe(403);
  });
});

describe('GET /mis-solicitudes (REP-05.2)', () => {
  it('lista mis egresos y mis solicitudes de anulación, incluidas las rechazadas con su motivo', async () => {
    const m = (await pedir('POST', '/movimientos', { token: cajero.token, cuerpo: egreso({ concepto: 'Para rechazar' }) })).cuerpo;
    await pedir('POST', `/movimientos/${m.id}/revisar`, { token: tokenAdmin, cuerpo: { aprobar: false, motivo: 'Sin recibo' } });

    const { data: prod } = await servicio().from('productos').insert({ nombre: usuarioUnico('Sol '), categoria: 'Pruebas', precio: 2000, existencias: 1000 }).select('id').single();
    const { data: venta } = await clienteDe(cajero.token).rpc('registrar_venta', {
      p_clave: crypto.randomUUID(),
      p_items: [{ producto_id: prod!.id, cantidad: 1, precio: 2000 }],
      p_pagos: [{ metodo: 'efectivo', monto: 2000 }],
    });
    const ventaId = (venta as { venta_id: string }).venta_id;
    expect((await pedir('POST', `/ventas/${ventaId}/solicitar-anulacion`, { token: cajero.token, cuerpo: { motivo: 'Me equivoqué' } })).status).toBe(200);

    const r = await pedir('GET', '/mis-solicitudes', { token: cajero.token });
    expect(r.status).toBe(200);
    expect(r.cuerpo.egresos).toEqual(expect.arrayContaining([expect.objectContaining({ id: m.id, estado: 'rechazado', motivo_rechazo: 'Sin recibo' })]));
    expect(r.cuerpo.anulaciones).toEqual([expect.objectContaining({ id: ventaId, estado: 'anulacion_solicitada', motivo_solicitud: 'Me equivoqué' })]);

    const otro = await pedir('GET', '/mis-solicitudes', { token: tokenOtro });
    expect(otro.cuerpo).toEqual({ egresos: [], anulaciones: [] });
  });
});
