import { describe, expect, it } from 'vitest';
import { crearUsuario, entrar, pedir, servicio } from './ayudas';

describe('POST /auth/cambiar-clave (AUTH-02)', () => {
  it('cambia la clave, quita la marca de cambio obligatorio y permite entrar con la nueva', async () => {
    const u = await crearUsuario({ debeCambiar: true, clave: 'temporal1' });
    const { access_token } = await entrar(u);

    const r = await pedir('POST', '/auth/cambiar-clave', {
      token: access_token,
      cuerpo: { actual: 'temporal1', nueva: 'nuevaClave9' },
    });
    expect(r.status).toBe(200);
    expect(r.cuerpo.perfil).toMatchObject({ id: u.id, debe_cambiar_clave: false });
    // Entrega tokens nuevos que sí se pueden refrescar (los anteriores quedan inválidos)
    expect(r.cuerpo.access_token).toEqual(expect.any(String));
    expect((await pedir('POST', '/auth/refrescar', { cuerpo: { refresh_token: r.cuerpo.refresh_token } })).status).toBe(200);

    expect((await pedir('POST', '/auth/login', { cuerpo: { usuario: u.usuario, clave: 'nuevaClave9' } })).status).toBe(200);
    expect((await pedir('POST', '/auth/login', { cuerpo: { usuario: u.usuario, clave: 'temporal1' } })).status).toBe(401);

    const { data } = await servicio().from('auditoria').select('accion, usuario_id, detalle').eq('entidad_id', u.id).eq('accion', 'clave_cambiada');
    expect(data).toEqual([{ accion: 'clave_cambiada', usuario_id: u.id, detalle: {} }]);
  });

  it('con la clave actual incorrecta responde 400 CLAVE_ACTUAL_INCORRECTA', async () => {
    const u = await crearUsuario({ debeCambiar: true });
    const { access_token } = await entrar(u);
    const r = await pedir('POST', '/auth/cambiar-clave', { token: access_token, cuerpo: { actual: 'equivocada', nueva: 'nuevaClave9' } });
    expect(r.status).toBe(400);
    expect(r.cuerpo.codigo).toBe('CLAVE_ACTUAL_INCORRECTA');
  });

  it('la nueva clave debe tener 8 caracteres y ser distinta a la actual', async () => {
    const u = await crearUsuario();
    const { access_token } = await entrar(u);
    const corta = await pedir('POST', '/auth/cambiar-clave', { token: access_token, cuerpo: { actual: u.clave, nueva: 'corta' } });
    expect(corta.status).toBe(400);
    expect(corta.cuerpo.detalle.codigos.nueva).toBe('CLAVE_CORTA');
    const igual = await pedir('POST', '/auth/cambiar-clave', { token: access_token, cuerpo: { actual: u.clave, nueva: u.clave } });
    expect(igual.status).toBe(400);
    expect(igual.cuerpo.detalle.codigos.nueva).toBe('CLAVE_IGUAL');
  });

  it('sin token responde 401 y un token falso no llega a usar la llave de servicio', async () => {
    expect((await pedir('POST', '/auth/cambiar-clave', { cuerpo: { actual: 'a', nueva: 'bbbbbbbb' } })).status).toBe(401);
    const falso = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.firma';
    const r = await pedir('POST', '/auth/cambiar-clave', { token: falso, cuerpo: { actual: 'a', nueva: 'bbbbbbbb' } });
    expect(r.status).toBe(401);
  });

  it('un usuario desactivado no puede cambiar la clave', async () => {
    const u = await crearUsuario();
    const { access_token } = await entrar(u);
    await servicio().from('perfiles').update({ activo: false }).eq('id', u.id);
    const r = await pedir('POST', '/auth/cambiar-clave', { token: access_token, cuerpo: { actual: u.clave, nueva: 'nuevaClave9' } });
    expect(r.status).toBe(403);
    expect(r.cuerpo.codigo).toBe('USUARIO_INACTIVO');
  });
});
