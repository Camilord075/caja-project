import { beforeAll, describe, expect, it } from 'vitest';
import { crearApp } from '../src/app';
import { autenticacion } from '../src/middleware/autenticacion';
import { requiereRol } from '../src/middleware/rol';
import { crearUsuario, entrar, envPrueba, servicio } from './ayudas';

// Rutas de prueba protegidas por rol (las rutas reales se agregan en fases siguientes).
const app = crearApp((a) => {
  a.get('/prueba/admin', autenticacion, requiereRol('admin'), (c) => c.json({ rol: c.get('perfil').rol }));
  a.get('/prueba/superadmin', autenticacion, requiereRol('superadmin'), (c) => c.json({ ok: true }));
});

async function llamar(ruta: string, token: string) {
  const r = await app.request(`/v1${ruta}`, { headers: { Authorization: `Bearer ${token}` } }, envPrueba());
  return { status: r.status, cuerpo: await r.json() };
}

let tokenCajero: string;
let tokenAdmin: string;
let tokenSuper: string;

beforeAll(async () => {
  tokenCajero = (await entrar(await crearUsuario())).access_token;
  tokenAdmin = (await entrar(await crearUsuario({ rol: 'admin' }))).access_token;
  tokenSuper = (await entrar(await crearUsuario({ rol: 'superadmin' }))).access_token;
});

describe('requiereRol (AUTH-04.4)', () => {
  it('un cajero en una ruta de admin → 403 SIN_PERMISO', async () => {
    const r = await llamar('/prueba/admin', tokenCajero);
    expect(r.status).toBe(403);
    expect(r.cuerpo.codigo).toBe('SIN_PERMISO');
  });

  it('un admin pasa y el perfil queda en el contexto', async () => {
    const r = await llamar('/prueba/admin', tokenAdmin);
    expect(r.status).toBe(200);
    expect(r.cuerpo.rol).toBe('admin');
  });

  it('los roles son acumulativos: el superadmin pasa por rutas de admin', async () => {
    expect((await llamar('/prueba/admin', tokenSuper)).status).toBe(200);
  });

  it('un admin en una ruta de superadmin → 403', async () => {
    expect((await llamar('/prueba/superadmin', tokenAdmin)).status).toBe(403);
  });

  it('un usuario desactivado con sesión abierta → 403 USUARIO_INACTIVO (AUTH-03.2)', async () => {
    const u = await crearUsuario({ rol: 'admin' });
    const { access_token } = await entrar(u);
    await servicio().from('perfiles').update({ activo: false }).eq('id', u.id);
    const r = await llamar('/prueba/admin', access_token);
    expect(r.status).toBe(403);
    expect(r.cuerpo.codigo).toBe('USUARIO_INACTIVO');
  });

  it('con cambio de clave pendiente → 403 CLAVE_PENDIENTE (AUTH-02.1)', async () => {
    const u = await crearUsuario({ rol: 'admin', debeCambiar: true });
    const { access_token } = await entrar(u);
    const r = await llamar('/prueba/admin', access_token);
    expect(r.status).toBe(403);
    expect(r.cuerpo.codigo).toBe('CLAVE_PENDIENTE');
  });

  it('sin token → 401', async () => {
    const r = await app.request('/v1/prueba/admin', {}, envPrueba());
    expect(r.status).toBe(401);
  });
});
