import { beforeAll, describe, expect, it } from 'vitest';
import { crearUsuario, entrar, pedir, type UsuarioPrueba } from './ayudas';

let cajero: UsuarioPrueba;

beforeAll(async () => {
  cajero = await crearUsuario();
});

describe('POST /auth/login (AUTH-01)', () => {
  it('con credenciales válidas devuelve tokens y el perfil', async () => {
    const r = await pedir('POST', '/auth/login', { cuerpo: { usuario: ` ${cajero.usuario.toUpperCase()} `, clave: cajero.clave } });
    expect(r.status).toBe(200);
    expect(r.cuerpo.access_token).toEqual(expect.any(String));
    expect(r.cuerpo.refresh_token).toEqual(expect.any(String));
    expect(r.cuerpo.expira_en).toBeGreaterThan(Date.now() / 1000);
    expect(r.cuerpo.perfil).toMatchObject({ id: cajero.id, usuario: cajero.usuario, rol: 'cajero', activo: true });
  });

  it('con clave incorrecta responde 401 sin decir qué falló', async () => {
    const r = await pedir('POST', '/auth/login', { cuerpo: { usuario: cajero.usuario, clave: 'mala-clave' } });
    expect(r.status).toBe(401);
    expect(r.cuerpo).toEqual({ codigo: 'CREDENCIALES_INVALIDAS', mensaje: 'Usuario o contraseña incorrectos.' });
  });

  it('con un usuario inexistente responde igual que con clave incorrecta', async () => {
    const r = await pedir('POST', '/auth/login', { cuerpo: { usuario: 'no.existe.nunca', clave: 'x' } });
    expect(r.status).toBe(401);
    expect(r.cuerpo.codigo).toBe('CREDENCIALES_INVALIDAS');
  });

  it('con campos vacíos responde 400 VALIDACION', async () => {
    const r = await pedir('POST', '/auth/login', { cuerpo: { usuario: '', clave: '' } });
    expect(r.status).toBe(400);
    expect(r.cuerpo.codigo).toBe('VALIDACION');
  });

  it('un perfil inactivo no entra (AUTH-03.1)', async () => {
    const inactivo = await crearUsuario({ activo: false });
    const r = await pedir('POST', '/auth/login', { cuerpo: { usuario: inactivo.usuario, clave: inactivo.clave } });
    expect(r.status).toBe(403);
    expect(r.cuerpo.codigo).toBe('USUARIO_INACTIVO');
  });

  it('un usuario baneado en Auth no entra (AUTH-03.1)', async () => {
    const baneado = await crearUsuario({ activo: false, baneado: true });
    const r = await pedir('POST', '/auth/login', { cuerpo: { usuario: baneado.usuario, clave: baneado.clave } });
    expect(r.status).toBe(403);
    expect(r.cuerpo.codigo).toBe('USUARIO_INACTIVO');
  });
});

describe('POST /auth/refrescar (AUTH-06)', () => {
  it('entrega tokens nuevos con un refresh token válido', async () => {
    const s = await entrar(cajero);
    const r = await pedir('POST', '/auth/refrescar', { cuerpo: { refresh_token: s.refresh_token } });
    expect(r.status).toBe(200);
    expect(r.cuerpo.access_token).toEqual(expect.any(String));
    expect(r.cuerpo.refresh_token).not.toBe(s.refresh_token);
  });

  it('con un refresh token inválido responde 401 SESION_EXPIRADA', async () => {
    const r = await pedir('POST', '/auth/refrescar', { cuerpo: { refresh_token: 'inventado' } });
    expect(r.status).toBe(401);
    expect(r.cuerpo.codigo).toBe('SESION_EXPIRADA');
  });
});

describe('GET /yo', () => {
  it('devuelve el perfil y el turno actual (null sin turno)', async () => {
    const s = await entrar(cajero);
    const r = await pedir('GET', '/yo', { token: s.access_token });
    expect(r.status).toBe(200);
    expect(r.cuerpo.perfil).toMatchObject({ id: cajero.id, usuario: cajero.usuario });
    expect(r.cuerpo.turno_actual).toBeNull();
  });

  it('sin token responde 401 NO_AUTENTICADO', async () => {
    const r = await pedir('GET', '/yo');
    expect(r.status).toBe(401);
    expect(r.cuerpo.codigo).toBe('NO_AUTENTICADO');
  });

  it('con un token alterado responde 401 TOKEN_EXPIRADO', async () => {
    const s = await entrar(cajero);
    const [cabecera, payload] = s.access_token.split('.');
    const r = await pedir('GET', '/yo', { token: `${cabecera}.${payload}.firmafalsa` });
    expect(r.status).toBe(401);
    expect(r.cuerpo.codigo).toBe('TOKEN_EXPIRADO');
  });

  it('con basura en lugar de token responde 401', async () => {
    const r = await pedir('GET', '/yo', { token: 'no-es-un-jwt' });
    expect(r.status).toBe(401);
  });
});

describe('POST /auth/salir (AUTH-05.1)', () => {
  it('revoca la sesión: el refresh token deja de servir', async () => {
    const s = await entrar(cajero);
    const r = await pedir('POST', '/auth/salir', { token: s.access_token });
    expect(r.status).toBe(204);
    const r2 = await pedir('POST', '/auth/refrescar', { cuerpo: { refresh_token: s.refresh_token } });
    expect(r2.status).toBe(401);
  });

  it('sin token responde 401', async () => {
    const r = await pedir('POST', '/auth/salir');
    expect(r.status).toBe(401);
  });
});
