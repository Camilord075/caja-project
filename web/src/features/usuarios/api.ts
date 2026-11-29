import type { DatosActualizarUsuario, DatosCrearUsuario } from '@caja/shared/esquemas';
import type { Perfil, Rol } from '@caja/shared/tipos';
import type { ClienteApi } from '../../lib/api';

export interface FiltrosUsuarios {
  rol: Rol | '';
  activo: 'true' | 'false' | '';
}

export const claveUsuarios = (f?: FiltrosUsuarios) => (f ? (['usuarios', f] as const) : (['usuarios'] as const));

export const apiUsuarios = {
  listar: (c: ClienteApi, f: FiltrosUsuarios) => c.pedir<Perfil[]>('GET', '/usuarios', { consulta: { ...f } }),
  crear: (c: ClienteApi, d: DatosCrearUsuario) => c.pedir<Perfil>('POST', '/usuarios', { cuerpo: d }),
  actualizar: (c: ClienteApi, id: string, d: DatosActualizarUsuario) => c.pedir<Perfil>('PATCH', `/usuarios/${id}`, { cuerpo: d }),
  restablecerClave: (c: ClienteApi, id: string, clave: string) =>
    c.pedir<Perfil>('POST', `/usuarios/${id}/restablecer-clave`, { cuerpo: { clave } }),
};
