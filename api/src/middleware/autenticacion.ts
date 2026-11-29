import type { MiddlewareHandler } from 'hono';
import type { Entorno } from '../env';
import { ErrorApi } from '../lib/errores';
import { clienteUsuario } from '../lib/supabase';

/** Extrae el Bearer y deja en el contexto el token y un cliente con el JWT del usuario (design.md A2). */
export const autenticacion: MiddlewareHandler<Entorno> = async (c, next) => {
  const cabecera = c.req.header('Authorization') ?? '';
  const [tipo, token] = cabecera.split(' ');
  if (tipo !== 'Bearer' || !token) throw new ErrorApi('NO_AUTENTICADO');
  c.set('token', token);
  c.set('db', clienteUsuario(c.env, token));
  await next();
};
