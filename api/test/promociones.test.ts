import { beforeAll, describe, expect, it } from 'vitest';
import { crearUsuario, entrar, pedir, servicio, usuarioUnico } from './ayudas';

// PROMO-02, PROMO-03.4..5, PROMO-05.1, PROMO-05.4 (design.md §18.5).
let tokenAdmin: string;
let tokenCajero: string;
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());

async function nuevoProducto(precio = 15000) {
  const { data } = await servicio()
    .from('productos')
    .insert({ nombre: usuarioUnico('Promo '), categoria: 'Pruebas', precio, existencias: 1000 })
    .select('id, nombre')
    .single();
  return data!;
}

const escalaPulseras = { tipo: 'escala', escala: [{ cantidad: 3, precio: 38000 }, { cantidad: 2, precio: 28000 }], activa: true };

beforeAll(async () => {
  tokenAdmin = (await entrar(await crearUsuario({ rol: 'admin' }))).access_token;
  tokenCajero = (await entrar(await crearUsuario())).access_token;
  expect((await pedir('POST', '/turnos', { token: tokenCajero, cuerpo: { base: 0 } })).status).toBe(201);
});

describe('PUT y DELETE /productos/:id/promocion (PROMO-02)', () => {
  it('el admin guarda una escala: responde la promoción ordenada', async () => {
    const p = await nuevoProducto();
    const r = await pedir('PUT', `/productos/${p.id}/promocion`, { token: tokenAdmin, cuerpo: escalaPulseras });
    expect(r.status).toBe(200);
    expect(r.cuerpo).toEqual({ tipo: 'escala', lleva: null, paga: null, escala: [{ cantidad: 2, precio: 28000 }, { cantidad: 3, precio: 38000 }], activa: true });
  });

  it('una fila que no cuesta menos que sus unidades → 400 PROMOCION_INVALIDA con las filas', async () => {
    const p = await nuevoProducto();
    const r = await pedir('PUT', `/productos/${p.id}/promocion`, {
      token: tokenAdmin,
      cuerpo: { tipo: 'escala', escala: [{ cantidad: 2, precio: 30000 }], activa: true },
    });
    expect(r.status).toBe(400);
    expect(r.cuerpo.codigo).toBe('PROMOCION_INVALIDA');
    expect(r.cuerpo.detalle.filas).toEqual([{ cantidad: 2, precio: 30000, maximo: 29999 }]);
  });

  it('una forma inválida se rechaza antes de llegar a la base, con el código del campo', async () => {
    const p = await nuevoProducto();
    const r = await pedir('PUT', `/productos/${p.id}/promocion`, { token: tokenAdmin, cuerpo: { tipo: 'lleva_paga', lleva: 2, paga: 2, activa: true } });
    expect(r.status).toBe(400);
    expect(r.cuerpo.detalle.codigos.paga).toBe('PROMOCION_INVALIDA');
  });

  it('el cajero no guarda ni quita promociones (PROMO-02.4)', async () => {
    const p = await nuevoProducto();
    expect((await pedir('PUT', `/productos/${p.id}/promocion`, { token: tokenCajero, cuerpo: escalaPulseras })).status).toBe(403);
    expect((await pedir('DELETE', `/productos/${p.id}/promocion`, { token: tokenCajero })).status).toBe(403);
  });

  it('quitar responde 204 y el producto queda sin promoción', async () => {
    const p = await nuevoProducto();
    await pedir('PUT', `/productos/${p.id}/promocion`, { token: tokenAdmin, cuerpo: { tipo: 'lleva_paga', lleva: 2, paga: 1, activa: true } });
    expect((await pedir('DELETE', `/productos/${p.id}/promocion`, { token: tokenAdmin })).status).toBe(204);
    expect((await pedir('GET', `/productos/${p.id}`, { token: tokenAdmin })).cuerpo.promocion).toBeNull();
  });

  it('un producto que no existe → 404', async () => {
    const r = await pedir('PUT', `/productos/${crypto.randomUUID()}/promocion`, { token: tokenAdmin, cuerpo: escalaPulseras });
    expect(r.status).toBe(404);
  });
});

describe('productos con su promoción', () => {
  it('GET /productos y /productos/:id la traen embebida, o null', async () => {
    const con = await nuevoProducto();
    const sin = await nuevoProducto();
    await pedir('PUT', `/productos/${con.id}/promocion`, { token: tokenAdmin, cuerpo: { tipo: 'lleva_paga', lleva: 2, paga: 1, activa: true } });
    const lista = (await pedir('GET', '/productos', { token: tokenCajero })).cuerpo as { id: string; promocion: unknown }[];
    expect(lista.find((p) => p.id === con.id)?.promocion).toEqual({ tipo: 'lleva_paga', lleva: 2, paga: 1, escala: null, activa: true });
    expect(lista.find((p) => p.id === sin.id)?.promocion).toBeNull();
    expect((await pedir('GET', `/productos/${con.id}`, { token: tokenCajero })).cuerpo.promocion).toMatchObject({ tipo: 'lleva_paga' });
  });

  it('PATCH del precio que dejaría la escala cara → 400 PROMOCION_INVALIDA (PROMO-01.3)', async () => {
    const p = await nuevoProducto();
    await pedir('PUT', `/productos/${p.id}/promocion`, { token: tokenAdmin, cuerpo: escalaPulseras });
    const r = await pedir('PATCH', `/productos/${p.id}`, { token: tokenAdmin, cuerpo: { precio: 14000 } });
    expect(r.status).toBe(400);
    expect(r.cuerpo.codigo).toBe('PROMOCION_INVALIDA');
    expect((await pedir('PATCH', `/productos/${p.id}`, { token: tokenAdmin, cuerpo: { precio: 16000 } })).status).toBe(200);
  });
});

describe('venta con promoción (PROMO-03.4, PROMO-03.5, PROMO-05.1)', () => {
  let pulsera: { id: string; nombre: string };
  let ventaId: string;

  beforeAll(async () => {
    pulsera = await nuevoProducto();
    await pedir('PUT', `/productos/${pulsera.id}/promocion`, { token: tokenAdmin, cuerpo: escalaPulseras });
  });

  it('cobra con el subtotal esperado y el detalle trae el subtotal y la copia de la promoción', async () => {
    const r = await pedir('POST', '/ventas', {
      token: tokenCajero,
      cuerpo: { clave: crypto.randomUUID(), items: [{ producto_id: pulsera.id, cantidad: 4, precio: 15000, subtotal: 53000 }], pagos: [{ metodo: 'efectivo', monto: 53000 }] },
    });
    expect(r.status).toBe(201);
    expect(r.cuerpo.total).toBe(53000);
    ventaId = r.cuerpo.venta_id;
    const d = await pedir('GET', `/ventas/${ventaId}`, { token: tokenCajero });
    expect(d.cuerpo.items).toEqual([
      expect.objectContaining({
        cantidad: 4, precio_lista: 15000, precio_unitario: 15000, subtotal: 53000,
        promocion: expect.objectContaining({ tipo: 'escala', armado: [{ cantidad: 3, precio: 38000, veces: 1 }, { cantidad: 1, precio: 15000, veces: 1 }] }),
      }),
    ]);
  });

  it('un subtotal que no coincide → 409 PROMOCION_CAMBIO con el detalle', async () => {
    const r = await pedir('POST', '/ventas', {
      token: tokenCajero,
      cuerpo: { clave: crypto.randomUUID(), items: [{ producto_id: pulsera.id, cantidad: 4, precio: 15000, subtotal: 60000 }], pagos: [{ metodo: 'efectivo', monto: 60000 }] },
    });
    expect(r.status).toBe(409);
    expect(r.cuerpo.codigo).toBe('PROMOCION_CAMBIO');
    expect(r.cuerpo.detalle.cambios).toEqual([
      expect.objectContaining({ producto_id: pulsera.id, subtotal: 53000, promocion: expect.objectContaining({ tipo: 'escala' }) }),
    ]);
  });

  it('la exportación de ítems trae subtotal y promoción (PROMO-05.4)', async () => {
    const r = await pedir('GET', `/exportar/items?desde=${hoy}&hasta=${hoy}`, { token: tokenAdmin });
    expect(r.status).toBe(200);
    expect(r.cuerpo).toEqual(
      expect.arrayContaining([expect.objectContaining({ producto: pulsera.nombre, cantidad: 4, subtotal: 53000, promocion: expect.objectContaining({ tipo: 'escala' }) })]),
    );
  });
});
