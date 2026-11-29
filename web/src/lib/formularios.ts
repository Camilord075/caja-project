import { erroresDeCampos } from '@caja/shared/esquemas';
import type { z } from 'zod';
import { ErrorApi, mensajeDeError } from './api';

export type ErroresCampos = Record<string, string>;

/** Valida con un esquema compartido: devuelve los datos o los errores por campo. */
export function validarFormulario<S extends z.ZodType>(esquema: S, datos: unknown): { datos: z.output<S> } | { errores: ErroresCampos } {
  const r = esquema.safeParse(datos);
  return r.success ? { datos: r.data } : { errores: erroresDeCampos(r.error) };
}

/**
 * Reparte un error del servidor: si es VALIDACION, por campo; si no, un mensaje general.
 * Devuelve [erroresPorCampo, mensajeGeneral].
 */
export function erroresDelServidor(e: unknown): [ErroresCampos, string | null] {
  if (e instanceof ErrorApi && e.codigo === 'VALIDACION') {
    const campos = (e.detalle as { campos?: ErroresCampos } | undefined)?.campos;
    if (campos && Object.keys(campos).length > 0) return [campos, null];
  }
  return [{}, mensajeDeError(e)];
}
