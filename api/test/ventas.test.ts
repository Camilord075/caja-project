import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { crearUsuario, entrar, pedir, servicio, usuarioUnico } from './ayudas';

let token: string;
let tokenAdmin: string;
let producto: { id: string; nombre: string };

beforeAll(async () => {
  token = (await entrar(await crearUsuario())).access_token;
  tokenAdmin = (await entrar(await crearUsuario({ rol: 'admin' }))).access_token;
  const { data } = await servicio().from('productos').insert({ nombre: usuarioUnico('Venta '), categoria: 'Pruebas', precio: 3500, existencias: 1000 }).select('id, nombre').single();
  producto = data!;
  expect((await pedir('POST', '/turnos', { token, cuerpo: { base: 0 } })).status).toBe(201);
});

afterEach(() => vi.restoreAllMocks());

const venta = (extra: Record<string, unknown> = {}) => ({
  clave: crypto.randomUUID(),
  items: [{ producto_id: producto.id, cantidad: 2, precio: 3500 }],
  pagos: [
    { metodo: 'efectivo', monto: 2000 },
    { metodo: 'transferencia', subtipo: 'nequi', monto: 5000, referencia: 'N-1' },
  ],
  ...extra,
});

describe('POST /ventas (VENTA-03..06)', () => {
  it('registra la venta → 201 con número y total', async () => {
    const r = await pedir('POST', '/ventas', { token, cuerpo: venta() });
    expect(r.status).toBe(201);
    expect(r.cuerpo).toMatchObject({ total: 7000, repetida: false, numero: expect.any(Number), venta_id: expect.any(String) });
  });

  it('con la misma clave responde 200 y no duplica (VENTA-06)', async () => {
    const cuerpo = venta();
    const r1 = await pedir('POST', '/ventas', { token, cuerpo });
    const r2 = await pedir('POST', '/ventas', { token, cuerpo });
    expect(r1.status).toBe(201);
    expect(r2.status).toBe(200);
    expect(r2.cuerpo).toMatchObject({ venta_id: r1.cuerpo.venta_id, repetida: true });
  });

  it('si los pagos no cuadran responde 400 PAGOS_NO_CUADRAN con el detalle', async () => {
    const r = await pedir('POST', '/ventas', { token, cuerpo: venta({ pagos: [{ metodo: 'efectivo', monto: 6000 }] }) });
    expect(r.status).toBe(400);
    expect(r.cuerpo).toMatchObject({ codigo: 'PAGOS_NO_CUADRAN', detalle: { total: 7000, suma: 6000 } });
  });

  it('si el precio cambió responde 409 PRECIO_CAMBIO con el precio actual', async () => {
    const r = await pedir('POST', '/ventas', { token, cuerpo: venta({ items: [{ producto_id: producto.id, cantidad: 1, precio: 3000 }], pagos: [{ metodo: 'efectivo', monto: 3000 }] }) });
    expect(r.status).toBe(409);
    expect(r.cuerpo.codigo).toBe('PRECIO_CAMBIO');
    expect(r.cuerpo.detalle.cambios).toEqual([{ producto_id: producto.id, nombre: producto.nombre, precio_actual: 3500 }]);
  });

  it('sin existencias suficientes responde 409 STOCK_INSUFICIENTE con lo disponible (INV-04.4)', async () => {
    const { data } = await servicio().from('productos').insert({ nombre: 'Pocas API', categoria: 'Pruebas', precio: 1000, existencias: 1 }).select('id').single();
    const r = await pedir('POST', '/ventas', { token, cuerpo: venta({ items: [{ producto_id: data!.id, cantidad: 2, precio: 1000 }], pagos: [{ metodo: 'efectivo', monto: 2000 }] }) });
    expect(r.status).toBe(409);
    expect(r.cuerpo).toMatchObject({
      codigo: 'STOCK_INSUFICIENTE',
      mensaje: 'No hay suficientes unidades de «Pocas API». Quedan 1.',
      detalle: { productos: [{ producto_id: data!.id, nombre: 'Pocas API', disponible: 1, pedido: 2 }] },
    });
  });

  it('un producto inactivo responde 409 con su nombre en el mensaje', async () => {
    const { data } = await servicio().from('productos').insert({ nombre: 'Agotado API', categoria: 'Pruebas', precio: 1000, activo: false }).select('id').single();
    const r = await pedir('POST', '/ventas', { token, cuerpo: venta({ items: [{ producto_id: data!.id, cantidad: 1, precio: 1000 }], pagos: [{ metodo: 'efectivo', monto: 1000 }] }) });
    expect(r.status).toBe(409);
    expect(r.cuerpo.mensaje).toBe('«Agotado API» ya no está disponible. Quítalo del carrito.');
  });

  it('un cuerpo inválido responde 400 VALIDACION sin llamar a la base de datos (NFR-11.7)', async () => {
    const espia = vi.spyOn(globalThis, 'fetch');
    const r = await pedir('POST', '/ventas', { token, cuerpo: venta({ items: [] }) });
    expect(r.status).toBe(400);
    expect(r.cuerpo.codigo).toBe('VALIDACION');
    expect(espia.mock.calls.some(([u]) => String(u).includes('/rpc/registrar_venta'))).toBe(false);
  });

  it('sin turno abierto responde 409 SIN_TURNO', async () => {
    const otro = (await entrar(await crearUsuario())).access_token;
    const r = await pedir('POST', '/ventas', { token: otro, cuerpo: venta() });
    expect(r.status).toBe(409);
    expect(r.cuerpo.codigo).toBe('SIN_TURNO');
  });
});

describe('POST /ventas con rebajas (VENTA-08)', () => {
  it('registra líneas a precio establecido y rebajadas del mismo producto', async () => {
    const r = await pedir('POST', '/ventas', {
      token,
      cuerpo: venta({
        items: [
          { producto_id: producto.id, cantidad: 2, precio: 3500 },
          { producto_id: producto.id, cantidad: 1, precio: 3500, rebaja: 2100 },
        ],
        pagos: [{ metodo: 'efectivo', monto: 9100 }],
      }),
    });
    expect(r.status).toBe(201);
    expect(r.cuerpo.total).toBe(9100);
    const detalle = await pedir('GET', `/ventas/${r.cuerpo.venta_id}`, { token });
    expect(detalle.cuerpo.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ cantidad: 2, precio_lista: 3500, precio_unitario: 3500, subtotal: 7000 }),
        expect.objectContaining({ cantidad: 1, precio_lista: 3500, precio_unitario: 2100, subtotal: 2100 }),
      ]),
    );
  });

  it('una rebaja de más del 40 % responde 400 con el código REBAJA_INVALIDA sin llamar a la base de datos', async () => {
    const espia = vi.spyOn(globalThis, 'fetch');
    const r = await pedir('POST', '/ventas', {
      token,
      cuerpo: venta({ items: [{ producto_id: producto.id, cantidad: 1, precio: 3500, rebaja: 2099 }], pagos: [{ metodo: 'efectivo', monto: 2099 }] }),
    });
    expect(r.status).toBe(400);
    expect(r.cuerpo.codigo).toBe('VALIDACION');
    expect(r.cuerpo.detalle.codigos['items.0.rebaja']).toBe('REBAJA_INVALIDA');
    expect(espia.mock.calls.some(([u]) => String(u).includes('/rpc/registrar_venta'))).toBe(false);
  });
});

describe('GET /ventas/:id', () => {
  it('el cajero ve su venta con los ítems, pero no los pagos (TURNO-03.1)', async () => {
    const { venta_id } = (await pedir('POST', '/ventas', { token, cuerpo: venta() })).cuerpo;
    const r = await pedir('GET', `/ventas/${venta_id}`, { token });
    expect(r.status).toBe(200);
    expect(r.cuerpo).toMatchObject({ id: venta_id, total: 7000, estado: 'activa' });
    expect(r.cuerpo.items).toEqual([expect.objectContaining({ nombre_producto: producto.nombre, cantidad: 2, precio_lista: 3500, precio_unitario: 3500, subtotal: 7000 })]);
    expect(r.cuerpo.pagos).toBeUndefined();
  });

  it('el admin ve también los pagos', async () => {
    const { venta_id } = (await pedir('POST', '/ventas', { token, cuerpo: venta() })).cuerpo;
    const r = await pedir('GET', `/ventas/${venta_id}`, { token: tokenAdmin });
    expect(r.cuerpo.pagos).toHaveLength(2);
    expect(r.cuerpo.pagos).toEqual(expect.arrayContaining([expect.objectContaining({ metodo: 'transferencia', subtipo: 'nequi', monto: 5000, referencia: 'N-1' })]));
  });

  it('la venta de otro cajero no se encuentra (404)', async () => {
    const { venta_id } = (await pedir('POST', '/ventas', { token, cuerpo: venta() })).cuerpo;
    const otro = (await entrar(await crearUsuario())).access_token;
    expect((await pedir('GET', `/ventas/${venta_id}`, { token: otro })).status).toBe(404);
  });
});

describe('GET /ventas?numero=N (ANUL-03.2)', () => {
  it('encuentra la venta propia por número con el estado de su turno; la ajena no', async () => {
    const { numero, venta_id } = (await pedir('POST', '/ventas', { token, cuerpo: venta() })).cuerpo;
    const r = await pedir('GET', `/ventas?numero=${numero}`, { token });
    expect(r.status).toBe(200);
    expect(r.cuerpo).toMatchObject({ id: venta_id, numero, total: 7000, turno_estado: 'abierto' });
    const otro = (await entrar(await crearUsuario())).access_token;
    expect((await pedir('GET', `/ventas?numero=${numero}`, { token: otro })).status).toBe(404);
    expect((await pedir('GET', '/ventas?numero=abc', { token })).status).toBe(400);
  });
});
