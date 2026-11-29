import type { MiddlewareHandler } from 'hono';
import type { Entorno } from '../env';

/**
 * Log estructurado de cada petición: método, ruta, estado y duración.
 * Nunca escribe cuerpos, cabeceras ni la query string (NFR-11.8, USR-04).
 */
export const registro: MiddlewareHandler<Entorno> = async (c, next) => {
  const inicio = Date.now();
  await next();
  console.log(
    JSON.stringify({
      metodo: c.req.method,
      ruta: c.req.path,
      estado: c.res.status,
      ms: Date.now() - inicio,
    }),
  );
};
