import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearUsuario, entrar, pedir, servicio, usuarioUnico } from './ayudas';

// VENTA-09.2, design.md §20.4. Las pruebas corren en serie: prender el ajuste aquí no afecta a otros archivos.
let tokenSuper: string;
let tokenAdmin: string;
let tokenCajero: string;

beforeAll(async () => {
  tokenSuper = (await entrar(await crearUsuario({ rol: 'superadmin' }))).access_token;
  tokenAdmin = (await entrar(await crearUsuario({ rol: 'admin' }))).access_token;
  tokenCajero = (await entrar(await crearUsuario())).access_token;
  await pedir('PUT', '/ajustes', { token: tokenSuper, cuerpo: { permitir_aumento: false } });
});

afterAll(async () => {
  await pedir('PUT', '/ajustes', { token: tokenSuper, cuerpo: { permitir_aumento: false } });
});

describe('GET /ajustes', () => {
  it('cualquier usuario autenticado lo lee', async () => {
    const r = await pedir('GET', '/ajustes', { token: tokenCajero });
    expect(r.status).toBe(200);
    expect(r.cuerpo).toEqual({ permitir_aumento: false });
  });

  it('sin token responde 401', async () => {
    const r = await pedir('GET', '/ajustes');
    expect(r.status).toBe(401);
    expect(r.cuerpo.codigo).toBe('NO_AUTENTICADO');
  });
});

describe('PUT /ajustes', () => {
  it('el superadmin lo prende y lo apaga', async () => {
    let r = await pedir('PUT', '/ajustes', { token: tokenSuper, cuerpo: { permitir_aumento: true } });
    expect(r.status).toBe(200);
    expect(r.cuerpo).toEqual({ permitir_aumento: true });
    expect((await pedir('GET', '/ajustes', { token: tokenCajero })).cuerpo).toEqual({ permitir_aumento: true });
    r = await pedir('PUT', '/ajustes', { token: tokenSuper, cuerpo: { permitir_aumento: false } });
    expect(r.cuerpo).toEqual({ permitir_aumento: false });
  });

  it.each([
    ['admin', () => tokenAdmin],
    ['cajero', () => tokenCajero],
  ])('un %s recibe 403 SIN_PERMISO', async (_rol, token) => {
    const r = await pedir('PUT', '/ajustes', { token: token(), cuerpo: { permitir_aumento: true } });
    expect(r.status).toBe(403);
    expect(r.cuerpo.codigo).toBe('SIN_PERMISO');
    expect((await pedir('GET', '/ajustes', { token: tokenCajero })).cuerpo).toEqual({ permitir_aumento: false });
  });

  it('un cuerpo inválido responde 400 VALIDACION', async () => {
    const r = await pedir('PUT', '/ajustes', { token: tokenSuper, cuerpo: { permitir_aumento: 'si' } });
    expect(r.status).toBe(400);
    expect(r.cuerpo.codigo).toBe('VALIDACION');
  });

  it('sin token responde 401', async () => {
    const r = await pedir('PUT', '/ajustes', { cuerpo: { permitir_aumento: true } });
    expect(r.status).toBe(401);
  });
});

describe('POST /ventas con aumento (VENTA-09.5)', () => {
  let producto: { id: string };
  let tokenVenta: string;

  beforeAll(async () => {
    const { data } = await servicio().from('productos').insert({ nombre: usuarioUnico('Aumento '), categoria: 'Pruebas', precio: 18000, existencias: 1000 }).select('id').single();
    producto = data!;
    tokenVenta = tokenCajero;
    expect((await pedir('POST', '/turnos', { token: tokenVenta, cuerpo: { base: 0 } })).status).toBe(201);
  });

  const venta = (rebaja: number) => ({
    clave: crypto.randomUUID(),
    items: [{ producto_id: producto.id, cantidad: 1, precio: 18000, rebaja }],
    pagos: [{ metodo: 'efectivo', monto: rebaja }],
  });

  it('apagado, la base lo rechaza con REBAJA_INVALIDA', async () => {
    const r = await pedir('POST', '/ventas', { token: tokenVenta, cuerpo: venta(20000) });
    expect(r.status).toBe(400);
    expect(r.cuerpo.codigo).toBe('REBAJA_INVALIDA');
  });

  it('prendido, registra la venta al doble exacto', async () => {
    await pedir('PUT', '/ajustes', { token: tokenSuper, cuerpo: { permitir_aumento: true } });
    const r = await pedir('POST', '/ventas', { token: tokenVenta, cuerpo: venta(36000) });
    expect(r.status).toBe(201);
    expect(r.cuerpo.total).toBe(36000);
  });

  it('más del doble lo rechaza la API sin llamar a la base', async () => {
    const r = await pedir('POST', '/ventas', { token: tokenVenta, cuerpo: venta(36001) });
    expect(r.status).toBe(400);
    expect(r.cuerpo.codigo).toBe('VALIDACION');
    expect(r.cuerpo.detalle.codigos['items.0.rebaja']).toBe('REBAJA_INVALIDA');
  });
});
