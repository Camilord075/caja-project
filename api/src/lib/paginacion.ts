import type { Context } from 'hono';
import { esquemaPagina } from '@caja/shared/esquemas';
import { TAMANO_PAGINA } from '@caja/shared/tipos';

/** ?pagina=n → rango [desde, hasta] para .range() de PostgREST (NFR-03.3). */
export function rangoPagina(pagina: unknown, tamano = TAMANO_PAGINA): { pagina: number; desde: number; hasta: number } {
  const n = esquemaPagina.parse(pagina);
  return { pagina: n, desde: (n - 1) * tamano, hasta: n * tamano - 1 };
}

/** Responde una página con el total en X-Total-Count. */
export function responderPagina<T>(c: Context, datos: T[], total: number | null) {
  c.header('X-Total-Count', String(total ?? datos.length));
  return c.json(datos);
}

/** PostgREST responde PGRST103 cuando se pide una página más allá del final: no es un error, es una página vacía. */
export function esFueraDeRango(error: { code?: string | null }): boolean {
  return error.code === 'PGRST103';
}
