import { Hono } from 'hono';
import { esquemaCambiarClave, esquemaLogin, esquemaRefrescar } from '@caja/shared/esquemas';
import type { RespuestaLogin, RespuestaRefrescar, RespuestaYo, Turno } from '@caja/shared/tipos';
import { usuarioACorreo } from '@caja/shared/usuario';
import type { Entorno } from '../env';
import { ErrorApi, desdeAuth, desdePostgrest } from '../lib/errores';
import { subDelToken } from '../lib/jwt';
import { COLUMNAS_PERFIL, leerPerfil } from '../lib/perfiles';
import { clienteAnon, clienteServicio, clienteUsuario } from '../lib/supabase';
import { validar } from '../lib/validar';
import { autenticacion } from '../middleware/autenticacion';

export const auth = new Hono<Entorno>();

// AUTH-01, AUTH-03.1
auth.post('/auth/login', async (c) => {
  const { usuario, clave } = validar(esquemaLogin, await c.req.json());
  const { data, error } = await clienteAnon(c.env).auth.signInWithPassword({
    email: usuarioACorreo(usuario),
    password: clave,
  });
  if (error || !data.session) throw error ? desdeAuth(error) : new ErrorApi('INTERNO');

  const { session } = data;
  const perfil = await leerPerfil(clienteUsuario(c.env, session.access_token), session.user.id);
  if (!perfil.activo) {
    await clienteServicio(c.env).auth.admin.signOut(session.access_token, 'local');
    throw new ErrorApi('USUARIO_INACTIVO');
  }

  const respuesta: RespuestaLogin = {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expira_en: session.expires_at ?? Math.floor(Date.now() / 1000) + session.expires_in,
    perfil,
  };
  return c.json(respuesta);
});

// AUTH-06: cualquier fallo al refrescar se trata como sesión expirada.
auth.post('/auth/refrescar', async (c) => {
  const { refresh_token } = validar(esquemaRefrescar, await c.req.json());
  const { data, error } = await clienteAnon(c.env).auth.refreshSession({ refresh_token });
  if (error || !data.session) throw new ErrorApi('SESION_EXPIRADA');
  const respuesta: RespuestaRefrescar = {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    expira_en: data.session.expires_at ?? Math.floor(Date.now() / 1000) + data.session.expires_in,
  };
  return c.json(respuesta);
});

// AUTH-05.1: revoca la sesión actual (el refresh token deja de servir).
auth.post('/auth/salir', autenticacion, async (c) => {
  const token = c.get('token');
  const { error: errorUsuario } = await clienteAnon(c.env).auth.getUser(token);
  if (errorUsuario) throw desdeAuth(errorUsuario);
  const { error } = await clienteServicio(c.env).auth.admin.signOut(token, 'local');
  if (error) throw desdeAuth(error);
  return c.body(null, 204);
});

// AUTH-04, TURNO-01.4
auth.get('/yo', autenticacion, async (c) => {
  const db = c.get('db');
  const id = subDelToken(c.get('token'));
  const [perfil, turno] = await Promise.all([leerPerfil(db, id), db.rpc('turno_actual')]);
  if (turno.error) throw desdePostgrest(turno.error);
  const turnoActual = (turno.data as Turno | null)?.id ? (turno.data as Turno) : null;
  const respuesta: RespuestaYo = { perfil, turno_actual: turnoActual };
  return c.json(respuesta);
});

// AUTH-02: la clave y la marca debe_cambiar_clave cambian juntas en el servidor (design.md §7.3).
auth.post('/auth/cambiar-clave', autenticacion, async (c) => {
  const token = c.get('token');
  // 1. Identidad verificada por Auth antes de usar la llave de servicio (NFR-11.4).
  const { data: datosUsuario, error: errorUsuario } = await clienteAnon(c.env).auth.getUser(token);
  if (errorUsuario || !datosUsuario.user?.email) throw errorUsuario ? desdeAuth(errorUsuario) : new ErrorApi('NO_AUTENTICADO');
  const { id, email } = datosUsuario.user;

  const servicio = clienteServicio(c.env);
  const { data: perfil, error: errorPerfil } = await servicio.from('perfiles').select(COLUMNAS_PERFIL).eq('id', id).maybeSingle();
  if (errorPerfil) throw desdePostgrest(errorPerfil);
  if (!perfil) throw new ErrorApi('NO_AUTENTICADO');
  if (!perfil.activo) throw new ErrorApi('USUARIO_INACTIVO');

  // 2. Forma de la petición (CLAVE_CORTA, CLAVE_IGUAL).
  const { actual, nueva } = validar(esquemaCambiarClave, await c.req.json());

  // 3. Verifica la clave actual con un inicio de sesión aparte, que se cierra enseguida.
  const verificacion = await clienteAnon(c.env).auth.signInWithPassword({ email, password: actual });
  if (verificacion.error || !verificacion.data.session) throw new ErrorApi('CLAVE_ACTUAL_INCORRECTA');
  await servicio.auth.admin.signOut(verificacion.data.session.access_token, 'local');

  // 4. Cambia la clave y quita la marca.
  const { error: errorClave } = await servicio.auth.admin.updateUserById(id, { password: nueva });
  if (errorClave) throw desdeAuth(errorClave);
  const { data: actualizado, error: errorMarca } = await servicio.rpc('admin_marcar_clave', {
    p_actor: id,
    p_id: id,
    p_debe_cambiar: false,
    p_accion: 'clave_cambiada',
  });
  if (errorMarca) throw desdePostgrest(errorMarca);

  // 5. Supabase invalida los refresh tokens anteriores al cambiar la clave: se entregan tokens nuevos.
  const nueva_sesion = await clienteAnon(c.env).auth.signInWithPassword({ email, password: nueva });
  if (nueva_sesion.error || !nueva_sesion.data.session) throw new ErrorApi('SESION_EXPIRADA');
  const s = nueva_sesion.data.session;
  return c.json({
    perfil: actualizado,
    access_token: s.access_token,
    refresh_token: s.refresh_token,
    expira_en: s.expires_at ?? Math.floor(Date.now() / 1000) + s.expires_in,
  });
});
