import { Hono } from 'hono';
import { esquemaLogin, esquemaRefrescar } from '@caja/shared/esquemas';
import type { Perfil, RespuestaLogin, RespuestaRefrescar, RespuestaYo, Turno } from '@caja/shared/tipos';
import { usuarioACorreo } from '@caja/shared/usuario';
import type { ClienteDb, Entorno } from '../env';
import { ErrorApi, desdeAuth, desdePostgrest } from '../lib/errores';
import { subDelToken } from '../lib/jwt';
import { clienteAnon, clienteServicio, clienteUsuario } from '../lib/supabase';
import { validar } from '../lib/validar';
import { autenticacion } from '../middleware/autenticacion';

export const COLUMNAS_PERFIL = 'id, usuario, nombre, rol, activo, debe_cambiar_clave, creado_en';

export async function leerPerfil(db: ClienteDb, id: string): Promise<Perfil> {
  const { data, error } = await db.from('perfiles').select(COLUMNAS_PERFIL).eq('id', id).maybeSingle();
  if (error) throw desdePostgrest(error);
  if (!data) throw new ErrorApi('NO_AUTENTICADO');
  return data;
}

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
