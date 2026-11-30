import { beforeAll, describe, expect, it } from 'vitest';
import { clienteDe, crearUsuario, entrar, pedir, servicio, usuarioUnico } from './ayudas';

let tokenCajero: string;
let tokenOtro: string;
let tokenAdmin: string;
let producto: string;

beforeAll(async () => {
  tokenCajero = (await entrar(await crearUsuario())).access_token;
  tokenOtro = (await entrar(await crearUsuario())).access_token;
  tokenAdmin = (await entrar(await crearUsuario({ rol: 'admin' }))).access_token;
  const { data } = await servicio().from('productos').insert({ nombre: usuarioUnico('Anul '), categoria: 'Pruebas', precio: 4000, existencias: 1000 }).select('id').single();
  producto = data!.id;
  expect((await pedir('POST', '/turnos', { token: tokenCajero, cuerpo: { base: 0 } })).status).toBe(201);
});

async function vender() {
  const { data, error } = await clienteDe(tokenCajero).rpc('registrar_venta', {
    p_clave: crypto.randomUUID(),
    p_items: [{ producto_id: producto, cantidad: 1, precio: 4000 }],
    p_pagos: [{ metodo: 'efectivo', monto: 4000 }],
  });
  expect(error).toBeNull();
  return (data as { venta_id: string }).venta_id;
}

describe('anulaciones por la API (ANUL-01..03)', () => {
  it('el cajero solicita, el admin la ve en pendientes y la aprueba', async () => {
    const v = await vender();
    const s = await pedir('POST', `/ventas/${v}/solicitar-anulacion`, { token: tokenCajero, cuerpo: { motivo: 'Cliente desistió' } });
    expect(s.status).toBe(200);
    expect(s.cuerpo.estado).toBe('anulacion_solicitada');

    const lista = await pedir('GET', '/pendientes', { token: tokenAdmin });
    expect(lista.status).toBe(200);
    expect(lista.cuerpo).toEqual(expect.arrayContaining([expect.objectContaining({ tipo: 'anulacion', id: v, monto: 4000, texto: 'Cliente desistió' })]));
    const contador = await pedir('GET', '/pendientes/contador', { token: tokenAdmin });
    expect(contador.cuerpo.total).toBe(lista.cuerpo.length);

    const r = await pedir('POST', `/ventas/${v}/resolver-anulacion`, { token: tokenAdmin, cuerpo: { aprobar: true } });
    expect(r.status).toBe(200);
    expect(r.cuerpo.estado).toBe('anulada');
    const otra = await pedir('POST', `/ventas/${v}/resolver-anulacion`, { token: tokenAdmin, cuerpo: { aprobar: true } });
    expect(otra.status).toBe(409);
    expect(otra.cuerpo.codigo).toBe('YA_REVISADO');
  });

  it('rechazar exige motivo; la venta vuelve a activa', async () => {
    const v = await vender();
    await pedir('POST', `/ventas/${v}/solicitar-anulacion`, { token: tokenCajero, cuerpo: { motivo: 'Por si acaso' } });
    const sin = await pedir('POST', `/ventas/${v}/resolver-anulacion`, { token: tokenAdmin, cuerpo: { aprobar: false } });
    expect(sin.status).toBe(400);
    const r = await pedir('POST', `/ventas/${v}/resolver-anulacion`, { token: tokenAdmin, cuerpo: { aprobar: false, motivo_rechazo: 'Sí se entregó' } });
    expect(r.cuerpo).toMatchObject({ estado: 'activa', motivo_rechazo: 'Sí se entregó', motivo_solicitud: 'Por si acaso' });
  });

  it('el admin anula directamente con motivo', async () => {
    const v = await vender();
    const r = await pedir('POST', `/ventas/${v}/anular`, { token: tokenAdmin, cuerpo: { motivo: 'Venta duplicada' } });
    expect(r.status).toBe(200);
    expect(r.cuerpo).toMatchObject({ estado: 'anulada', motivo_anulacion: 'Venta duplicada' });
    expect((await pedir('POST', `/ventas/${v}/anular`, { token: tokenAdmin, cuerpo: { motivo: 'Otra vez' } })).status).toBe(409);
  });

  it('un cajero no resuelve ni anula, ni solicita sobre ventas ajenas (403)', async () => {
    const v = await vender();
    expect((await pedir('POST', `/ventas/${v}/anular`, { token: tokenCajero, cuerpo: { motivo: 'Lo anulo yo' } })).status).toBe(403);
    expect((await pedir('POST', `/ventas/${v}/resolver-anulacion`, { token: tokenCajero, cuerpo: { aprobar: true } })).status).toBe(403);
    expect((await pedir('POST', `/ventas/${v}/solicitar-anulacion`, { token: tokenOtro, cuerpo: { motivo: 'No es mía' } })).status).toBe(403);
  });

  it('un cajero no ve la bandeja de pendientes', async () => {
    expect((await pedir('GET', '/pendientes', { token: tokenCajero })).status).toBe(403);
    expect((await pedir('GET', '/pendientes/contador', { token: tokenCajero })).status).toBe(403);
  });

  it('motivo corto o venta inexistente', async () => {
    const v = await vender();
    const corto = await pedir('POST', `/ventas/${v}/solicitar-anulacion`, { token: tokenCajero, cuerpo: { motivo: 'no' } });
    expect(corto.status).toBe(400);
    expect(corto.cuerpo.detalle.codigos.motivo).toBe('MOTIVO_REQUERIDO');
    expect((await pedir('POST', `/ventas/${crypto.randomUUID()}/anular`, { token: tokenAdmin, cuerpo: { motivo: 'No existe' } })).status).toBe(404);
  });
});
