/** Dominio interno: el usuario "maria" inicia sesión como "maria@negocio.local" (AUTH-01). */
export const DOMINIO_INTERNO = 'negocio.local';

/** De 3 a 30 caracteres: minúsculas, números, punto, guion y guion bajo (USR-01.2). */
export const USUARIO_REGEX = /^[a-z0-9._-]{3,30}$/;

export function normalizarUsuario(usuario: string): string {
  return usuario.trim().toLowerCase();
}

export function esUsuarioValido(usuario: string): boolean {
  return USUARIO_REGEX.test(normalizarUsuario(usuario));
}

export function usuarioACorreo(usuario: string): string {
  return `${normalizarUsuario(usuario)}@${DOMINIO_INTERNO}`;
}
