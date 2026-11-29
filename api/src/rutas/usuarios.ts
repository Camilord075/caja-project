import { Hono, type MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { esquemaActualizarUsuario, esquemaCrearUsuario, esquemaRestablecerClave } from '@caja/shared/esquemas';
import { usuarioACorreo } from '@caja/shared/usuario';
import type { Entorno } from '../env';
import { ErrorApi, desdeAuth, desdePostgrest } from '../lib/errores';
import { COLUMNAS_PERFIL } from '../lib/perfiles';
import { clienteAnon, clienteServicio } from '../lib/supabase';
import { validar } from '../lib/validar';
import { autenticacion } from '../middleware/autenticacion';

/**
 * Verifica con Auth que quien llama es superadmin activo ANTES de usar la llave de servicio
 * (design.md §7.4, NFR-11.4). Deja su perfil en c.var.perfil.
 */
const verificarSuperadmin: MiddlewareHandler<Entorno> = async (c, next) => {
  const { data, error } = await clienteAnon(c.env).auth.getUser(c.get('token'));
  if (error || !data.user) throw error ? desdeAuth(error) : new ErrorApi('NO_AUTENTICADO');
  const { data: perfil, error: e2 } = await clienteServicio(c.env).from('perfiles').select(COLUMNAS_PERFIL).eq('id', data.user.id).maybeSingle();
  if (e2) throw desdePostgrest(e2);
  if (!perfil || !perfil.activo || perfil.debe_cambiar_clave || perfil.rol !== 'superadmin') throw new ErrorApi('SIN_PERMISO');
  c.set('perfil', perfil);
  await next();
};

const esquemaFiltros = z.object({
  rol: z.enum(['cajero', 'admin', 'superadmin']).optional().catch(undefined),
  activo: z.enum(['true', 'false']).optional().catch(undefined),
});

export const usuarios = new Hono<Entorno>();
usuarios.use('/usuarios', autenticacion, verificarSuperadmin);
usuarios.use('/usuarios/*', autenticacion, verificarSuperadmin);

// USR-06
usuarios.get('/usuarios', async (c) => {
  const { rol, activo } = esquemaFiltros.parse(c.req.query());
  let consulta = clienteServicio(c.env).from('perfiles').select(COLUMNAS_PERFIL).order('usuario');
  if (rol) consulta = consulta.eq('rol', rol);
  if (activo) consulta = consulta.eq('activo', activo === 'true');
  const { data, error } = await consulta;
  if (error) throw desdePostgrest(error);
  return c.json(data);
});

// USR-01: el trigger de auth.users crea el perfil en la misma transacción.
usuarios.post('/usuarios', async (c) => {
  const { usuario, nombre, rol, clave } = validar(esquemaCrearUsuario, await c.req.json());
  const servicio = clienteServicio(c.env);
  const { data, error } = await servicio.auth.admin.createUser({
    email: usuarioACorreo(usuario),
    password: clave,
    email_confirm: true,
    app_metadata: { usuario, nombre, rol, creado_por: c.get('perfil').id },
  });
  if (error || !data.user) throw error ? desdeAuth(error) : new ErrorApi('INTERNO');
  const { data: perfil, error: e2 } = await servicio.from('perfiles').select(COLUMNAS_PERFIL).eq('id', data.user.id).single();
  if (e2) throw desdePostgrest(e2);
  return c.json(perfil, 201);
});

const idValido = (id: string) => validar(z.object({ id: z.uuid({ error: 'DATOS_INVALIDOS' }) }), { id }).id;

/** Ban de Auth según el estado: impide iniciar sesión y renovar tokens (AUTH-03.1, AUTH-03.4). */
async function aplicarBan(c: { env: Entorno['Bindings'] }, id: string, activo: boolean) {
  const { error } = await clienteServicio(c.env).auth.admin.updateUserById(id, { ban_duration: activo ? 'none' : '876000h' });
  if (error) throw desdeAuth(error);
}

// USR-02, USR-03: los triggers aplican ULTIMO_SUPERADMIN, TURNO_ABIERTO y USUARIO_INMUTABLE.
usuarios.patch('/usuarios/:id', async (c) => {
  const id = idValido(c.req.param('id'));
  const cambios = validar(esquemaActualizarUsuario, await c.req.json());
  const { data, error } = await clienteServicio(c.env).rpc('admin_actualizar_perfil', {
    p_actor: c.get('perfil').id,
    p_id: id,
    p_nombre: cambios.nombre,
    p_rol: cambios.rol,
    p_activo: cambios.activo,
  });
  if (error) throw desdePostgrest(error);
  // Solo después de que la base de datos aceptó el cambio (design.md §7.4).
  if (cambios.activo !== undefined) await aplicarBan(c, id, cambios.activo);
  return c.json(data);
});

// USR-02.3
usuarios.post('/usuarios/:id/restablecer-clave', async (c) => {
  const id = idValido(c.req.param('id'));
  const { clave } = validar(esquemaRestablecerClave, await c.req.json());
  const servicio = clienteServicio(c.env);
  const { error } = await servicio.auth.admin.updateUserById(id, { password: clave });
  if (error) throw desdeAuth(error);
  const { data, error: e2 } = await servicio.rpc('admin_marcar_clave', {
    p_actor: c.get('perfil').id,
    p_id: id,
    p_debe_cambiar: true,
    p_accion: 'clave_restablecida',
  });
  if (e2) throw desdePostgrest(e2);
  return c.json(data);
});
