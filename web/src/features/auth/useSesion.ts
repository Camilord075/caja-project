import { createContext, useContext } from 'react';
import type { Perfil, Turno } from '@caja/shared/tipos';
import type { ClienteApi } from '../../lib/api';

export type EstadoSesion = 'cargando' | 'sin_sesion' | 'con_sesion';

export interface ContextoSesion {
  estado: EstadoSesion;
  perfil: Perfil | null;
  turnoActual: Turno | null;
  /** Mensaje para el login tras una salida no pedida (sesión expirada, usuario desactivado). */
  aviso: string | null;
  /** Error al cargar el perfil (por ejemplo, sin conexión). */
  errorPerfil: unknown;
  cliente: ClienteApi;
  entrar(usuario: string, clave: string): Promise<void>;
  salir(): Promise<void>;
  refrescarPerfil(): Promise<void>;
}

export const Contexto = createContext<ContextoSesion | null>(null);

export function useSesion(): ContextoSesion {
  const ctx = useContext(Contexto);
  if (!ctx) throw new Error('useSesion debe usarse dentro de <SesionProvider>');
  return ctx;
}
