import { beforeAll, describe, expect, it } from 'vitest';
import { crearUsuario, entrar, envPrueba, pedir, servicio, usuarioUnico } from './ayudas';

let admin: { id: string; token: string };
let tokenCajero: string;

beforeAll(async () => {
  const a = await crearUsuario({ rol: 'admin' });
  admin = { id: a.id, token: (await entrar(a)).access_token };
  tokenCajero = (await entrar(await crearUsuario())).access_token;
});

async function crearProducto(cuerpo: Record<string, unknown>) {
  const r = await pedir('POST', '/productos', { token: admin.token, cuerpo: { nombre: usuarioUnico('Prod '), categoria: 'Pruebas API', precio: 1000, ...cuerpo } });
  expect(r.status).toBe(201);
  return r.cuerpo as { id: string; nombre: string; activo: boolean; precio: number; foto_url: string | null };
}

describe('POST y PATCH /productos (PROD-01)', () => {
  it('el admin crea un producto (activo por defecto, sin foto)', async () => {
    const p = await crearProducto({ nombre: '  Arepa API  ', precio: 4500 });
    expect(p).toMatchObject({ nombre: 'Arepa API', categoria: 'Pruebas API', precio: 4500, activo: true, foto_url: null });
  });

  it('acepta un id generado por el cliente (para subir la foto antes)', async () => {
    const id = crypto.randomUUID();
    const p = await crearProducto({ id });
    expect(p.id).toBe(id);
  });

  it('rechaza precio 0 o decimal con el error del campo', async () => {
    const r = await pedir('POST', '/productos', { token: admin.token, cuerpo: { nombre: 'X', categoria: 'Y', precio: 0 } });
    expect(r.status).toBe(400);
    expect(r.cuerpo.detalle.codigos.precio).toBe('PRECIO_INVALIDO');
    const r2 = await pedir('PATCH', `/productos/${(await crearProducto({})).id}`, { token: admin.token, cuerpo: { precio: 10.5 } });
    expect(r2.status).toBe(400);
  });

  it('el cambio de precio queda auditado con el admin como actor (PROD-01.3)', async () => {
    const p = await crearProducto({ precio: 2000 });
    const r = await pedir('PATCH', `/productos/${p.id}`, { token: admin.token, cuerpo: { precio: 2500 } });
    expect(r.status).toBe(200);
    expect(r.cuerpo.precio).toBe(2500);
    const { data } = await servicio().from('auditoria').select('usuario_id, detalle').eq('accion', 'precio_cambiado').eq('entidad_id', p.id);
    expect(data).toEqual([{ usuario_id: admin.id, detalle: { nombre: p.nombre, antes: 2000, despues: 2500 } }]);
  });

  it('PATCH de un producto inexistente responde 404', async () => {
    const r = await pedir('PATCH', `/productos/${crypto.randomUUID()}`, { token: admin.token, cuerpo: { precio: 100 } });
    expect(r.status).toBe(404);
  });

  it('un cajero no puede crear ni editar productos (PROD-01.5)', async () => {
    const p = await crearProducto({});
    expect((await pedir('POST', '/productos', { token: tokenCajero, cuerpo: { nombre: 'X', categoria: 'Y', precio: 10 } })).status).toBe(403);
    expect((await pedir('PATCH', `/productos/${p.id}`, { token: tokenCajero, cuerpo: { precio: 1 } })).status).toBe(403);
  });
});

describe('GET /productos (VENTA-01.1, PROD-02.2, PROD-05)', () => {
  it('el cajero ve solo productos activos, aunque pida todos', async () => {
    const inactivo = await crearProducto({ activo: false });
    const activo = await crearProducto({});
    for (const ruta of ['/productos', '/productos?todos=1']) {
      const r = await pedir('GET', ruta, { token: tokenCajero });
      expect(r.status).toBe(200);
      const ids = r.cuerpo.map((p: { id: string }) => p.id);
      expect(ids).toContain(activo.id);
      expect(ids).not.toContain(inactivo.id);
    }
  });

  it('el admin con todos=1 ve también los inactivos; sin él, solo activos', async () => {
    const inactivo = await crearProducto({ activo: false });
    const todos = await pedir('GET', '/productos?todos=1', { token: admin.token });
    expect(todos.cuerpo.map((p: { id: string }) => p.id)).toContain(inactivo.id);
    const activos = await pedir('GET', '/productos', { token: admin.token });
    expect(activos.cuerpo.map((p: { id: string }) => p.id)).not.toContain(inactivo.id);
  });

  it('construye foto_url con la URL pública del bucket', async () => {
    const p = await crearProducto({});
    const ruta = `${p.id}/${crypto.randomUUID()}.webp`;
    await servicio().from('productos').update({ foto_path: ruta }).eq('id', p.id);
    const r = await pedir('GET', `/productos/${p.id}`, { token: admin.token });
    expect(r.cuerpo.foto_url).toBe(`${envPrueba().SUPABASE_URL}/storage/v1/object/public/productos/${ruta}`);
  });

  it('filtra por categoría y por texto', async () => {
    const categoria = usuarioUnico('Cat ');
    const p = await crearProducto({ categoria, nombre: 'Jugo de Mora API' });
    const r = await pedir('GET', `/productos?categoria=${encodeURIComponent(categoria)}`, { token: admin.token });
    expect(r.cuerpo.map((x: { id: string }) => x.id)).toEqual([p.id]);
    const r2 = await pedir('GET', '/productos?q=mora%20api', { token: admin.token });
    expect(r2.cuerpo.map((x: { id: string }) => x.id)).toContain(p.id);
  });

  it('GET /productos/categorias devuelve las categorías sin repetir, ordenadas', async () => {
    const r = await pedir('GET', '/productos/categorias', { token: admin.token });
    expect(r.status).toBe(200);
    expect(r.cuerpo).toEqual([...new Set(r.cuerpo)].sort((a, b) => String(a).localeCompare(String(b), 'es')));
    expect(r.cuerpo).toContain('Pruebas API');
  });

  it('sin sesión responde 401', async () => {
    expect((await pedir('GET', '/productos')).status).toBe(401);
  });
});
