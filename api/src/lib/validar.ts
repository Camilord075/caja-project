import type { z } from 'zod';
import { esCodigoError, mensajeDe } from '@caja/shared/errores';
import { ErrorApi } from './errores';

/**
 * Valida la forma de una petición antes de tocar la base de datos (NFR-11.7).
 * Error → 400 VALIDACION con { campos: { campo: mensaje }, codigos: { campo: CODIGO } }.
 */
export function validar<S extends z.ZodType>(esquema: S, datos: unknown): z.output<S> {
  const r = esquema.safeParse(datos);
  if (r.success) return r.data;

  const campos: Record<string, string> = {};
  const codigos: Record<string, string> = {};
  for (const issue of r.error.issues) {
    const campo = issue.path.length ? issue.path.join('.') : '_';
    const codigo = esCodigoError(issue.message) ? issue.message : 'DATOS_INVALIDOS';
    codigos[campo] ??= codigo;
    campos[campo] ??= mensajeDe(codigo);
  }
  const primero = Object.values(campos)[0];
  throw new ErrorApi('VALIDACION', { campos, codigos }, primero);
}
