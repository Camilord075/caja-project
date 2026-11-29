import { useSyncExternalStore } from 'react';

/** Indica si hay un cobro abierto, para no recargar la app por una actualización a mitad de una venta (NFR-02.3). */
let abiertos = 0;
const oyentes = new Set<() => void>();

export function marcarCobro(abierto: boolean) {
  abiertos = Math.max(0, abiertos + (abierto ? 1 : -1));
  for (const o of oyentes) o();
}

export function useCobroEnCurso(): boolean {
  return useSyncExternalStore(
    (oyente) => {
      oyentes.add(oyente);
      return () => oyentes.delete(oyente);
    },
    () => abiertos > 0,
  );
}
