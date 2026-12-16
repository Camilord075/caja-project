import { useQuery } from '@tanstack/react-query';
import type { Ajustes } from '@caja/shared/tipos';
import type { ClienteApi } from '../../lib/api';
import { useSesion } from '../auth/useSesion';

export const clavesAjustes = { vigentes: ['ajustes'] as const };

export const apiAjustes = {
  obtener: (c: ClienteApi) => c.pedir<Ajustes>('GET', '/ajustes'),
  guardar: (c: ClienteApi, d: Ajustes) => c.pedir<Ajustes>('PUT', '/ajustes', { cuerpo: d }),
};

/**
 * Ajustes globales vigentes (VENTA-09, design.md §20.5). Se refrescan cada 60 s y al volver a la pestaña,
 * para que un cambio del superadmin llegue pronto a las cajas abiertas.
 */
export function useAjustes() {
  const { cliente } = useSesion();
  return useQuery({
    queryKey: clavesAjustes.vigentes,
    queryFn: () => apiAjustes.obtener(cliente),
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

/** Mientras carga o si falla, el aumento se considera apagado. */
export function usePermitirAumento(): boolean {
  return useAjustes().data?.permitir_aumento === true;
}
