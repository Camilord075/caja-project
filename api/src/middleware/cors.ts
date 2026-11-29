import type { MiddlewareHandler } from 'hono';
import type { Entorno } from '../env';
import { ErrorApi } from '../lib/errores';

const METODOS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
const CABECERAS = 'Authorization, Content-Type';

/**
 * CORS restringido a ORIGENES_PERMITIDOS (NFR-11.5).
 * Un origen no permitido recibe 403 sin cabeceras CORS. Las peticiones sin Origin (no navegador) pasan.
 */
export const cors: MiddlewareHandler<Entorno> = async (c, next) => {
  const origen = c.req.header('Origin');
  if (!origen) return next();

  const permitidos = c.env.ORIGENES_PERMITIDOS.split(',').map((o) => o.trim()).filter(Boolean);
  if (!permitidos.includes(origen)) {
    return c.json(new ErrorApi('SIN_PERMISO').cuerpo(), 403);
  }

  const cabeceras = {
    'Access-Control-Allow-Origin': origen,
    'Access-Control-Expose-Headers': 'X-Total-Count',
    Vary: 'Origin',
  };

  if (c.req.method === 'OPTIONS') {
    return c.body(null, 204, {
      ...cabeceras,
      'Access-Control-Allow-Methods': METODOS,
      'Access-Control-Allow-Headers': CABECERAS,
      'Access-Control-Max-Age': '86400',
    });
  }

  await next();
  for (const [k, v] of Object.entries(cabeceras)) c.res.headers.set(k, v);
};
