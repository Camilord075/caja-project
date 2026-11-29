import { ErrorApi } from './errores';

/**
 * Lee el `sub` del payload del JWT SIN verificar la firma.
 * Solo es seguro porque la consulta siguiente va a PostgREST con el mismo token, que sí lo valida
 * (design.md §7.1). No usar antes de operaciones con la llave de servicio.
 */
export function subDelToken(token: string): string {
  const payload = token.split('.')[1];
  if (!payload) throw new ErrorApi('TOKEN_EXPIRADO');
  try {
    const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as { sub?: unknown };
    if (typeof json.sub !== 'string' || json.sub === '') throw new Error('sin sub');
    return json.sub;
  } catch {
    throw new ErrorApi('TOKEN_EXPIRADO');
  }
}
