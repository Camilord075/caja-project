import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { useCobroEnCurso } from '../../lib/cobroEnCurso';
import { useSesion } from '../auth/useSesion';
import { clavesPendientes } from '../reportes/api';
import { clavesNotificaciones } from './api';
import { sincronizarPush, type EntornoPush } from './push';

type Mensaje = { tipo: 'notificacion' } | { tipo: 'abrir'; url: string } | { tipo: 'suscripcion' };

function fuenteNavegador(): EventTarget | null {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? navigator.serviceWorker : null;
}

/**
 * Escucha los mensajes del service worker (design.md §19.6, §19.7), montado para admins en AppShell:
 * - `notificacion`: refresca la campana y la bandeja (NOTIF-03.9);
 * - `abrir`: navega a la solicitud sin recargar (NOTIF-04.2), esperando si hay un cobro en curso (NFR-02.3);
 * - `suscripcion`: el navegador renovó la suscripción y se registra con la sesión de la app.
 * Al montarse, vuelve a guardar la suscripción del navegador si la hay.
 */
export function EscuchaServiceWorker({ fuente, entorno }: { fuente?: EventTarget | null; entorno?: EntornoPush }) {
  const { cliente } = useSesion();
  const qc = useQueryClient();
  const navegar = useNavigate();
  const cobroEnCurso = useCobroEnCurso();
  // URL que espera a que termine el cobro en curso (NFR-02.3).
  const porAbrir = useRef<string | null>(null);
  const enCobro = useRef(cobroEnCurso);

  useEffect(() => {
    enCobro.current = cobroEnCurso;
    if (cobroEnCurso || !porAbrir.current) return;
    const url = porAbrir.current;
    porAbrir.current = null;
    navegar(url);
  }, [cobroEnCurso, navegar]);

  useEffect(() => {
    void sincronizarPush(cliente, entorno).catch(() => undefined);
  }, [cliente, entorno]);

  useEffect(() => {
    const origen = fuente === undefined ? fuenteNavegador() : fuente;
    if (!origen) return;
    function alMensaje(e: Event) {
      const m = (e as MessageEvent<Mensaje>).data;
      if (!m || typeof m !== 'object') return;
      if (m.tipo === 'notificacion') {
        void qc.invalidateQueries({ queryKey: clavesPendientes.contador });
        void qc.invalidateQueries({ queryKey: clavesPendientes.lista });
        void qc.invalidateQueries({ queryKey: clavesNotificaciones.todas });
      } else if (m.tipo === 'abrir' && typeof m.url === 'string' && /^\/(?![/\\])/.test(m.url)) {
        if (enCobro.current) porAbrir.current = m.url;
        else navegar(m.url);
      } else if (m.tipo === 'suscripcion') {
        void sincronizarPush(cliente, entorno).catch(() => undefined);
      }
    }
    origen.addEventListener('message', alMensaje);
    return () => origen.removeEventListener('message', alMensaje);
  }, [fuente, entorno, cliente, qc, navegar]);

  return null;
}
