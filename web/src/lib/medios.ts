import { useSyncExternalStore } from 'react';

/** Punto de quiebre del diseño: desde 1024 px hay barra lateral y columna de carrito fijas. */
export const CONSULTA_ESCRITORIO = '(min-width: 1024px)';

function consulta(): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(CONSULTA_ESCRITORIO) : null;
}

/**
 * ¿La pantalla es de escritorio/tablet horizontal? Sin matchMedia (pruebas en jsdom) se asume escritorio,
 * que es el diseño que muestra todo a la vez.
 */
export function useEsEscritorio(): boolean {
  return useSyncExternalStore(
    (avisar) => {
      const mq = consulta();
      mq?.addEventListener('change', avisar);
      return () => mq?.removeEventListener('change', avisar);
    },
    () => consulta()?.matches ?? true,
    () => true,
  );
}
