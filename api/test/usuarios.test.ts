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
