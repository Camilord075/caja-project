import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { mensajeDe } from '@caja/shared/errores';
import { ErrorApi, api, eventosSesion, type ClienteApi } from '../../lib/api';
import { CLAVE_YO, apiAuth } from './api';
import { conLimite, desactivarPush } from '../notificaciones/push';
import { Contexto, type ContextoSesion } from './useSesion';

type EstadoTokens = 'cargando' | 'sin_sesion' | 'con_sesion';

/**
 * Sesión de la app (design.md §8.3): restaura el refresh token al abrir, carga /yo
 * y cierra la sesión ante usuario inactivo o sesión expirada, llevando al login con el aviso.
 */
export function SesionProvider({ cliente = api, children }: { cliente?: ClienteApi; children: ReactNode }) {
  const qc = useQueryClient();
  const navegar = useNavigate();
  const [tokens, setTokens] = useState<EstadoTokens>('cargando');
  const [aviso, setAviso] = useState<string | null>(null);

  // Al abrir la app: ¿hay sesión guardada?
  useEffect(() => {
    let vivo = true;
    cliente
      .restaurar()
      .then((ok) => vivo && setTokens(ok ? 'con_sesion' : 'sin_sesion'))
      .catch((e: unknown) => {
        if (!vivo) return;
        setTokens('sin_sesion');
        setAviso(e instanceof ErrorApi ? e.message : mensajeDe('INTERNO'));
      });
    return () => {
      vivo = false;
    };
  }, [cliente]);

  const yo = useQuery({
    queryKey: CLAVE_YO,
    queryFn: () => apiAuth.yo(cliente),
    enabled: tokens === 'con_sesion',
    staleTime: 60_000,
  });

  /** Termina la sesión local; con mensaje, lleva al login y lo muestra ahí. */
  const terminar = useCallback(
    (mensaje: string | null) => {
      cliente.limpiarTokens();
      qc.clear();
      setTokens('sin_sesion');
      setAviso(mensaje);
      navegar('/login', { replace: true });
    },
    [cliente, qc, navegar],
  );

  const salirDelServidor = useCallback(async () => {
    try {
      await apiAuth.salir(cliente);
    } catch {
      // Si falla (sin conexión, token vencido), igual se cierra la sesión local.
    }
  }, [cliente]);

  const salir = useCallback(async () => {
    // NOTIF-03.8: este dispositivo deja de recibir push; nunca bloquea la salida más de 3 s.
    await conLimite(desactivarPush(cliente).catch(() => undefined), 3000);
    await salirDelServidor();
    terminar(null);
  }, [cliente, salirDelServidor, terminar]);

  // AUTH-03.3: perfil desactivado
  const inactivo = yo.data?.perfil.activo === false;
  useEffect(() => {
    if (!inactivo) return;
    void salirDelServidor().then(() => terminar(mensajeDe('USUARIO_INACTIVO')));
  }, [inactivo, salirDelServidor, terminar]);

  // Eventos globales de errores (lib/consultas.ts) y del cliente HTTP.
  useEffect(() => {
    const alExpirar = () => terminar(mensajeDe('SESION_EXPIRADA'));
    const alInactivo = () => void salirDelServidor().then(() => terminar(mensajeDe('USUARIO_INACTIVO')));
    const alRefrescar = () => void qc.invalidateQueries({ queryKey: CLAVE_YO });
    eventosSesion.addEventListener('expirada', alExpirar);
    eventosSesion.addEventListener('inactivo', alInactivo);
    eventosSesion.addEventListener('refrescar-perfil', alRefrescar);
    return () => {
      eventosSesion.removeEventListener('expirada', alExpirar);
      eventosSesion.removeEventListener('inactivo', alInactivo);
      eventosSesion.removeEventListener('refrescar-perfil', alRefrescar);
    };
  }, [terminar, salirDelServidor, qc]);

  const entrar = useCallback(
    async (usuario: string, clave: string) => {
      const r = await apiAuth.login(cliente, usuario, clave);
      cliente.fijarTokens(r);
      const datos = await apiAuth.yo(cliente);
      qc.setQueryData(CLAVE_YO, datos);
      setAviso(null);
      setTokens('con_sesion');
    },
    [cliente, qc],
  );

  const refrescarPerfil = useCallback(() => qc.invalidateQueries({ queryKey: CLAVE_YO }), [qc]);

  const valor = useMemo<ContextoSesion>(() => {
    const listo = tokens === 'con_sesion' && yo.data && !inactivo;
    return {
      estado: tokens === 'sin_sesion' ? 'sin_sesion' : listo ? 'con_sesion' : 'cargando',
      perfil: listo ? yo.data.perfil : null,
      turnoActual: listo ? yo.data.turno_actual : null,
      aviso,
      errorPerfil: yo.error,
      cliente,
      entrar,
      salir,
      refrescarPerfil,
    };
  }, [tokens, yo.data, yo.error, inactivo, aviso, cliente, entrar, salir, refrescarPerfil]);

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}
