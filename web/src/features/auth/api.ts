import type { Perfil, RespuestaLogin, RespuestaRefrescar, RespuestaYo } from '@caja/shared/tipos';
import type { ClienteApi } from '../../lib/api';

export const CLAVE_YO = ['yo'] as const;

export const apiAuth = {
  login: (c: ClienteApi, usuario: string, clave: string) =>
    c.pedir<RespuestaLogin>('POST', '/auth/login', { cuerpo: { usuario, clave }, sinSesion: true }),
  yo: (c: ClienteApi) => c.pedir<RespuestaYo>('GET', '/yo'),
  salir: (c: ClienteApi) => c.pedir<void>('POST', '/auth/salir'),
  cambiarClave: (c: ClienteApi, actual: string, nueva: string) =>
    c.pedir<{ perfil: Perfil } & RespuestaRefrescar>('POST', '/auth/cambiar-clave', { cuerpo: { actual, nueva } }),
};
