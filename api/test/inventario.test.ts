import { beforeAll, describe, expect, it } from 'vitest';
import { crearUsuario, entrar, pedir, servicio, usuarioUnico } from './ayudas';

let tokenAdmin: string;
let tokenCajero: string;
let nombreAdmin: string;

beforeAll(async () => {
  const a = await crearUsuario({ rol: 'admin' });
  nombreAdmin = `Prueba ${a.usuario}`;
  tokenAdmin = (await entrar(a)).access_token;
  tokenCajero = (await entrar(await crearUsuario())).access_token;
});

async function productoNuevo(existencias_iniciales?: number) {
  const r = await pedir('POST', '/productos', {
    token: tokenAdmin,
    cuerpo: { nombre: usuarioUnico('Inv '), categoria: 'Pruebas', precio: 2000, ...(existencias_iniciales === undefined ? {} : { existencias_iniciales }) },
  });
  expect(r.status).toBe(201);
  return r.cuerpo as { id: string; nombre: string; existencias: number };
}

describe('POST /productos con existencias iniciales (INV-01.2)', () => {
  it('con existencias iniciales registra una entrada', async () => {
    const p = await productoNuevo(7);
    expect(p.existencias).toBe(7);
    const { data } = await servicio().from('inventario_movimientos').select('tipo, cantidad, nota').eq('producto_id', p.id);
    expect(data).toEqual([{ tipo: 'entrada', cantidad: 7, nota: 'Existencias iniciales' }]);
  });

  it('con 0 o sin el campo no registra movimientos', async () => {
    for (const p of [await productoNuevo(0), await productoNuevo()]) {
      expect(p.existencias).toBe(0);
      const { count } = await servicio().from('inventario_movimientos').select('id', { count: 'exact', head: true }).eq('producto_id', p.id);
      expect(count).toBe(0);
    }
  });

  it('GET /productos incluye las existencias, también para el cajero (INV-06.1)', async () => {
    const p = await productoNuevo(3);
    const r = await pedir('GET', '/productos', { token: tokenCajero });
    expect(r.cuerpo.find((x: { id: string }) => x.id === p.id)).toMatchObject({ existencias: 3 });
  });

  it('PATCH no acepta existencias (INV-01.3)', async () => {
    const p = await productoNuevo(3);
    const r = await pedir('PATCH', `/productos/${p.id}`, { token: tokenAdmin, cuerpo: { existencias: 99 } });
    expect(r.status).toBe(400);
  });
});

describe('POST /inventario/entradas y /ajustes (INV-02)', () => {
  it('la entrada suma y devuelve las existencias', async () => {
    const p = await productoNuevo(2);
    const r = await pedir('POST', '/inventario/entradas', { token: tokenAdmin, cuerpo: { producto_id: p.id, cantidad: 5, nota: 'Compra' } });
    expect(r.status).toBe(200);
    expect(r.cuerpo).toEqual({ producto_id: p.id, existencias: 7 });
  });

  it('el ajuste fija el conteo; un conteo igual responde 409 AJUSTE_SIN_CAMBIO', async () => {
    const p = await productoNuevo(5);
    const r = await pedir('POST', '/inventario/ajustes', { token: tokenAdmin, cuerpo: { producto_id: p.id, conteo: 3, motivo: 'Conteo físico' } });
    expect(r.cuerpo).toEqual({ producto_id: p.id, existencias: 3 });
    const r2 = await pedir('POST', '/inventario/ajustes', { token: tokenAdmin, cuerpo: { producto_id: p.id, conteo: 3, motivo: 'Conteo físico' } });
    expect(r2.status).toBe(409);
    expect(r2.cuerpo.codigo).toBe('AJUSTE_SIN_CAMBIO');
  });

  it('valida con zod antes de llamar a la base', async () => {
    const p = await productoNuevo();
    const r = await pedir('POST', '/inventario/entradas', { token: tokenAdmin, cuerpo: { producto_id: p.id, cantidad: 0 } });
    expect(r.status).toBe(400);
    expect(r.cuerpo.detalle.codigos.cantidad).toBe('CANTIDAD_INVALIDA');
    const r2 = await pedir('POST', '/inventario/ajustes', { token: tokenAdmin, cuerpo: { producto_id: p.id, conteo: 1 } });
    expect(r2.cuerpo.detalle.codigos.motivo).toBe('MOTIVO_REQUERIDO');
  });

  it('un producto inexistente responde 404', async () => {
    const r = await pedir('POST', '/inventario/entradas', { token: tokenAdmin, cuerpo: { producto_id: crypto.randomUUID(), cantidad: 1 } });
    expect(r.status).toBe(404);
  });

  it.each([
    ['POST', '/inventario/entradas'],
    ['POST', '/inventario/ajustes'],
    ['GET', `/inventario/movimientos?producto_id=${crypto.randomUUID()}`],
  ])('el cajero recibe 403 en %s %s (INV-02.4)', async (metodo, ruta) => {
    const r = await pedir(metodo, ruta, { token: tokenCajero, cuerpo: metodo === 'POST' ? {} : undefined });
    expect(r.status).toBe(403);
  });
});

describe('GET /inventario/movimientos (INV-03.4)', () => {
  it('lista del más reciente al más antiguo con usuario y número de venta, paginado', async () => {
    const p = await productoNuevo(4);
    await pedir('POST', '/inventario/ajustes', { token: tokenAdmin, cuerpo: { producto_id: p.id, conteo: 6, motivo: 'Llegó más' } });
    const r = await pedir('GET', `/inventario/movimientos?producto_id=${p.id}`, { token: tokenAdmin });
    expect(r.status).toBe(200);
    expect(r.headers.get('X-Total-Count')).toBe('2');
    expect(r.cuerpo).toEqual([
      expect.objectContaining({ tipo: 'ajuste', cantidad: 2, existencias_despues: 6, nota: 'Llegó más', usuario: nombreAdmin, venta_numero: null }),
      expect.objectContaining({ tipo: 'entrada', cantidad: 4, existencias_despues: 4, nota: 'Existencias iniciales', usuario: nombreAdmin }),
    ]);
    expect(r.cuerpo[0].creado_en).toEqual(expect.any(String));
  });

  it('exige producto_id', async () => {
    expect((await pedir('GET', '/inventario/movimientos', { token: tokenAdmin })).status).toBe(400);
  });
});
