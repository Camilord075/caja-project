import { beforeAll, describe, expect, it } from 'vitest';
import { clienteDe, crearUsuario, entrar, pedir, servicio, usuarioUnico } from './ayudas';

let tokenAdmin: string;
let tokenCajero: string;
let nombreCajero: string;
let nombreProducto: string;
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());

beforeAll(async () => {
  tokenAdmin = (await entrar(await crearUsuario({ rol: 'admin' }))).access_token;
  const c = await crearUsuario();
  nombreCajero = `Prueba ${c.usuario}`;
  tokenCajero = (await entrar(c)).access_token;
  nombreProducto = usuarioUnico('Rep ');
  const { data: prod } = await servicio().from('productos').insert({ nombre: nombreProducto, categoria: 'Pruebas', precio: 2500, existencias: 1000 }).select('id').single();
  await pedir('POST', '/turnos', { token: tokenCajero, cuerpo: { base: 1000 } });
  const { error } = await clienteDe(tokenCajero).rpc('registrar_venta', {
    p_clave: crypto.randomUUID(),
    p_items: [{ producto_id: prod!.id, cantidad: 2, precio: 2500 }],
    p_pagos: [{ metodo: 'efectivo', monto: 1000 }, { metodo: 'transferencia', subtipo: 'daviplata', monto: 4000, referencia: 'D-9' }],
  });
  expect(error).toBeNull();
  await pedir('POST', '/movimientos', { token: tokenCajero, cuerpo: { tipo: 'egreso', concepto: 'Bolsas reporte', monto: 700, metodo: 'efectivo' } });
});

describe('GET /tablero (REP-02)', () => {
  it('devuelve el tablero del rango y valida las fechas', async () => {
    const r = await pedir('GET', `/tablero?desde=${hoy}&hasta=${hoy}`, { token: tokenAdmin });
    expect(r.status).toBe(200);
    expect(r.cuerpo.ventas.num).toBeGreaterThanOrEqual(1);
    expect(r.cuerpo).toHaveProperty('por_metodo');
    expect(r.cuerpo.por_usuario).toEqual(expect.arrayContaining([expect.objectContaining({ nombre: nombreCajero, total: 5000 })]));
    expect((await pedir('GET', '/tablero?desde=2026-12-10&hasta=2026-12-01', { token: tokenAdmin })).status).toBe(400);
    expect((await pedir('GET', '/tablero', { token: tokenAdmin })).status).toBe(400);
  });
});

describe('GET /exportar/:tabla (REP-04)', () => {
  const exportar = (tabla: string) => pedir('GET', `/exportar/${tabla}?desde=${hoy}&hasta=${hoy}`, { token: tokenAdmin });

  it('ventas: filas planas con usuario y fecha en Bogotá', async () => {
    const r = await exportar('ventas');
    expect(r.status).toBe(200);
    const fila = r.cuerpo.find((f: { usuario: string }) => f.usuario === nombreCajero);
    expect(fila).toMatchObject({ numero: expect.any(Number), total: 5000, estado: 'activa' });
    expect(fila.fecha).toMatch(/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
    expect(fila.fecha.slice(0, 10)).toBe(hoy.split('-').reverse().join('/'));
    expect(Number(r.headers.get('X-Total-Count'))).toBeGreaterThanOrEqual(1);
  });

  it('ítems y pagos traen el número de la venta', async () => {
    const items = (await exportar('items')).cuerpo;
    expect(items).toEqual(expect.arrayContaining([expect.objectContaining({ cantidad: 2, precio_lista: 2500, precio_unitario: 2500, subtotal: 5000, venta_numero: expect.any(Number) })]));
    const pagos = (await exportar('pagos')).cuerpo;
    expect(pagos).toEqual(expect.arrayContaining([expect.objectContaining({ metodo: 'transferencia', subtipo: 'daviplata', monto: 4000, referencia: 'D-9' })]));
  });

  it('movimientos y turnos', async () => {
    const movs = (await exportar('movimientos')).cuerpo;
    expect(movs).toEqual(expect.arrayContaining([expect.objectContaining({ concepto: 'Bolsas reporte', monto: 700, estado: 'pendiente', registrado_por: nombreCajero })]));
    const turnos = (await exportar('turnos')).cuerpo;
    expect(turnos).toEqual(expect.arrayContaining([expect.objectContaining({ usuario: nombreCajero, base: 1000, estado: 'abierto' })]));
  });

  it('inventario: movimientos del rango con producto, usuario y venta (REP-04.6)', async () => {
    const r = await exportar('inventario');
    expect(r.status).toBe(200);
    expect(r.cuerpo).toEqual(expect.arrayContaining([
      expect.objectContaining({ producto: nombreProducto, tipo: 'venta', cantidad: -2, existencias_despues: 998, usuario: nombreCajero, venta_numero: expect.any(Number) }),
    ]));
    expect(r.cuerpo[0].fecha).toMatch(/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
  });

  it('existencias: las actuales de cada producto, sin importar el rango', async () => {
    const r = await pedir('GET', '/exportar/existencias?desde=2020-01-01&hasta=2020-01-01', { token: tokenAdmin });
    expect(r.status).toBe(200);
    expect(r.cuerpo).toEqual(expect.arrayContaining([expect.objectContaining({ producto: nombreProducto, categoria: 'Pruebas', estado: 'Activo', existencias: 998 })]));
  });

  it('pagina de 1000 en 1000 y rechaza tablas desconocidas', async () => {
    const r = await pedir('GET', `/exportar/ventas?desde=${hoy}&hasta=${hoy}&pagina=2`, { token: tokenAdmin });
    expect(r.status).toBe(200);
    expect(Array.isArray(r.cuerpo)).toBe(true);
    expect((await pedir('GET', `/exportar/perfiles?desde=${hoy}&hasta=${hoy}`, { token: tokenAdmin })).status).toBe(400);
  });
});

describe('GET /auditoria (AUD-03)', () => {
  it('lista con el nombre del actor y filtra por acción', async () => {
    const r = await pedir('GET', '/auditoria?accion=producto_creado', { token: tokenAdmin });
    expect(r.status).toBe(200);
    expect(r.cuerpo.length).toBeGreaterThan(0);
    expect(r.cuerpo.every((a: { accion: string }) => a.accion === 'producto_creado')).toBe(true);
    expect(r.cuerpo[0]).toHaveProperty('usuario');
    expect(Number(r.headers.get('X-Total-Count'))).toBeGreaterThan(0);
  });
});

describe('permisos de los reportes', () => {
  it.each(['/tablero', `/exportar/ventas?desde=${hoy}&hasta=${hoy}`, '/auditoria', '/turnos'])('un cajero recibe 403 en %s', async (ruta) => {
    const r = await pedir('GET', ruta.startsWith('/tablero') ? `/tablero?desde=${hoy}&hasta=${hoy}` : ruta, { token: tokenCajero });
    expect(r.status).toBe(403);
  });
});
