import { beforeAll, describe, expect, it } from 'vitest';
import { crearUsuario, entrar, pedir, servicio, usuarioUnico } from './ayudas';

let super1: { id: string; token: string };
let tokenAdmin: string;

beforeAll(async () => {
  const s = await crearUsuario({ rol: 'superadmin' });
  super1 = { id: s.id, token: (await entrar(s)).access_token };
  tokenAdmin = (await entrar(await crearUsuario({ rol: 'admin' }))).access_token;
});

describe('POST /usuarios (USR-01)', () => {
  it('el superadmin crea un usuario con clave temporal que debe cambiar', async () => {
    const usuario = usuarioUnico('nuevo');
    const r = await pedir('POST', '/usuarios', {
      token: super1.token,
      cuerpo: { usuario: ` ${usuario.toUpperCase()} `, nombre: 'María Pérez', rol: 'cajero', clave: 'temporal1' },
    });
    expect(r.status).toBe(201);
    expect(r.cuerpo).toMatchObject({ usuario, nombre: 'María Pérez', rol: 'cajero', activo: true, debe_cambiar_clave: true });

    const login = await pedir('POST', '/auth/login', { cuerpo: { usuario, clave: 'temporal1' } });
    expect(login.status).toBe(200);
    expect(login.cuerpo.perfil.debe_cambiar_clave).toBe(true);

    const { data } = await servicio().from('auditoria').select('usuario_id, detalle').eq('accion', 'usuario_creado').eq('entidad_id', r.cuerpo.id);
    expect(data).toHaveLength(1);
    expect(data![0]!.usuario_id).toBe(super1.id);
    expect(JSON.stringify(data![0]!.detalle)).not.toContain('temporal1');
  });

  it('un usuario repetido responde 409 USUARIO_EXISTE', async () => {
    const usuario = usuarioUnico('dup');
    const cuerpo = { usuario, nombre: 'Dup', rol: 'cajero', clave: 'temporal1' };
    expect((await pedir('POST', '/usuarios', { token: super1.token, cuerpo })).status).toBe(201);
    const r = await pedir('POST', '/usuarios', { token: super1.token, cuerpo });
    expect(r.status).toBe(409);
    expect(r.cuerpo.codigo).toBe('USUARIO_EXISTE');
  });

  it('valida el formato del usuario y el largo de la clave', async () => {
    const r1 = await pedir('POST', '/usuarios', { token: super1.token, cuerpo: { usuario: 'ma ria', nombre: 'M', rol: 'cajero', clave: 'temporal1' } });
    expect(r1.status).toBe(400);
    expect(r1.cuerpo.detalle.codigos.usuario).toBe('USUARIO_INVALIDO');
    const r2 = await pedir('POST', '/usuarios', { token: super1.token, cuerpo: { usuario: usuarioUnico(), nombre: 'M', rol: 'cajero', clave: 'corta' } });
    expect(r2.status).toBe(400);
    expect(r2.cuerpo.detalle.codigos.clave).toBe('CLAVE_CORTA');
  });

  it('un admin no puede crear usuarios', async () => {
    const r = await pedir('POST', '/usuarios', { token: tokenAdmin, cuerpo: { usuario: usuarioUnico(), nombre: 'X', rol: 'superadmin', clave: 'temporal1' } });
    expect(r.status).toBe(403);
    expect(r.cuerpo.codigo).toBe('SIN_PERMISO');
  });

  it('un token falso no llega a usar la llave de servicio', async () => {
    const r = await pedir('POST', '/usuarios', {
      token: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.firma',
      cuerpo: { usuario: usuarioUnico(), nombre: 'X', rol: 'cajero', clave: 'temporal1' },
    });
    expect(r.status).toBe(401);
  });
});

describe('GET /usuarios (USR-06)', () => {
  it('lista los perfiles y filtra por rol y estado', async () => {
    const inactivo = await crearUsuario({ activo: false });
    const todos = await pedir('GET', '/usuarios', { token: super1.token });
    expect(todos.status).toBe(200);
    expect(todos.cuerpo.some((p: { id: string }) => p.id === super1.id)).toBe(true);

    const admins = await pedir('GET', '/usuarios?rol=admin', { token: super1.token });
    expect(admins.cuerpo.every((p: { rol: string }) => p.rol === 'admin')).toBe(true);

    const inactivos = await pedir('GET', '/usuarios?activo=false', { token: super1.token });
    expect(inactivos.cuerpo.map((p: { id: string }) => p.id)).toContain(inactivo.id);
    expect(inactivos.cuerpo.every((p: { activo: boolean }) => !p.activo)).toBe(true);
  });

  it('un admin no puede listar usuarios', async () => {
    expect((await pedir('GET', '/usuarios', { token: tokenAdmin })).status).toBe(403);
  });
});

describe('PATCH /usuarios/:id (USR-02, USR-03)', () => {
  it('un cambio de rol aplica en la siguiente petición del usuario', async () => {
    const u = await crearUsuario();
    const { access_token } = await entrar(u);
    expect((await pedir('GET', '/usuarios', { token: access_token })).status).toBe(403);
    const r = await pedir('PATCH', `/usuarios/${u.id}`, { token: super1.token, cuerpo: { rol: 'superadmin' } });
    expect(r.status).toBe(200);
    expect(r.cuerpo.rol).toBe('superadmin');
    expect((await pedir('GET', '/usuarios', { token: access_token })).status).toBe(200);
  });

  it('desactivar impide iniciar sesión y renovar la sesión; reactivar lo devuelve (AUTH-03.1, AUTH-03.4)', async () => {
    const u = await crearUsuario();
    const sesion = await entrar(u);
    const r = await pedir('PATCH', `/usuarios/${u.id}`, { token: super1.token, cuerpo: { activo: false } });
    expect(r.status).toBe(200);
    expect(r.cuerpo.activo).toBe(false);
    expect((await pedir('POST', '/auth/login', { cuerpo: { usuario: u.usuario, clave: u.clave } })).status).toBe(403);
    expect((await pedir('POST', '/auth/refrescar', { cuerpo: { refresh_token: sesion.refresh_token } })).status).toBe(401);

    expect((await pedir('PATCH', `/usuarios/${u.id}`, { token: super1.token, cuerpo: { activo: true } })).status).toBe(200);
    expect((await pedir('POST', '/auth/login', { cuerpo: { usuario: u.usuario, clave: u.clave } })).status).toBe(200);
  });

  it('no deja quitar al último superadmin y en ese caso no lo banea (USR-03)', async () => {
    const sb = servicio();
    // Deja a super1 como único superadmin activo y, al final, restaura a los demás (p. ej. "super" de la semilla).
    const { data: otros } = await sb.from('perfiles').select('id').eq('rol', 'superadmin').eq('activo', true).neq('id', super1.id);
    const ids = (otros ?? []).map((o) => o.id);
    if (ids.length) await sb.from('perfiles').update({ rol: 'admin' }).in('id', ids);
    try {
      const r = await pedir('PATCH', `/usuarios/${super1.id}`, { token: super1.token, cuerpo: { activo: false } });
      expect(r.status).toBe(409);
      expect(r.cuerpo).toMatchObject({ codigo: 'ULTIMO_SUPERADMIN', mensaje: 'Debe quedar al menos un superadmin activo.' });
      const { data } = await sb.auth.admin.getUserById(super1.id);
      expect(data.user?.banned_until ?? null).toBeNull();
      expect((await pedir('PATCH', `/usuarios/${super1.id}`, { token: super1.token, cuerpo: { rol: 'admin' } })).cuerpo.codigo).toBe('ULTIMO_SUPERADMIN');
    } finally {
      if (ids.length) await sb.from('perfiles').update({ rol: 'superadmin' }).in('id', ids);
    }
  });

  it('edita el nombre y rechaza cambiar el usuario o un cuerpo vacío', async () => {
    const u = await crearUsuario();
    const r = await pedir('PATCH', `/usuarios/${u.id}`, { token: super1.token, cuerpo: { nombre: 'Nombre Nuevo' } });
    expect(r.cuerpo.nombre).toBe('Nombre Nuevo');
    expect((await pedir('PATCH', `/usuarios/${u.id}`, { token: super1.token, cuerpo: { usuario: 'otro' } })).status).toBe(400);
    expect((await pedir('PATCH', `/usuarios/${u.id}`, { token: super1.token, cuerpo: {} })).status).toBe(400);
  });

  it('un id inexistente o mal formado responde 404 o 400', async () => {
    expect((await pedir('PATCH', '/usuarios/0d9e8f7a-6b5c-4d3e-8f21-0a1b2c3d4e5f', { token: super1.token, cuerpo: { nombre: 'X' } })).status).toBe(404);
    expect((await pedir('PATCH', '/usuarios/no-es-uuid', { token: super1.token, cuerpo: { nombre: 'X' } })).status).toBe(400);
  });
});

describe('POST /usuarios/:id/restablecer-clave (USR-02.3)', () => {
  it('asigna una clave temporal y obliga a cambiarla', async () => {
    const u = await crearUsuario();
    const r = await pedir('POST', `/usuarios/${u.id}/restablecer-clave`, { token: super1.token, cuerpo: { clave: 'temporal9' } });
    expect(r.status).toBe(200);
    expect(r.cuerpo.debe_cambiar_clave).toBe(true);
    expect((await pedir('POST', '/auth/login', { cuerpo: { usuario: u.usuario, clave: u.clave } })).status).toBe(401);
    const login = await pedir('POST', '/auth/login', { cuerpo: { usuario: u.usuario, clave: 'temporal9' } });
    expect(login.cuerpo.perfil.debe_cambiar_clave).toBe(true);
  });

  it('valida el largo de la clave', async () => {
    const u = await crearUsuario();
    const r = await pedir('POST', `/usuarios/${u.id}/restablecer-clave`, { token: super1.token, cuerpo: { clave: 'corta' } });
    expect(r.status).toBe(400);
    expect(r.cuerpo.detalle.codigos.clave).toBe('CLAVE_CORTA');
  });
});
