import type { MiddlewareHandler } from 'hono';
import { tieneRol, type Rol } from '@caja/shared/tipos';
import type { Entorno } from '../env';
import { ErrorApi } from '../lib/errores';
import { subDelToken } from '../lib/jwt';
import { leerPerfil } from '../lib/perfiles';

/**
 * Exige un rol mínimo (cajero ⊂ admin ⊂ superadmin). Va después de `autenticacion`.
 * Lee el perfil con el JWT del usuario (RLS) y lo deja en c.var.perfil (design.md §7.1).
 */
export function requiereRol(minimo: Rol): MiddlewareHandler<Entorno> {
  return async (c, next) => {
    const perfil = await leerPerfil(c.get('db'), subDelToken(c.get('token')));
    if (!perfil.activo) throw new ErrorApi('USUARIO_INACTIVO');
    if (perfil.debe_cambiar_clave) throw new ErrorApi('CLAVE_PENDIENTE');
    if (!tieneRol(perfil.rol, minimo)) throw new ErrorApi('SIN_PERMISO');
    c.set('perfil', perfil);
    await next();
  };
}
