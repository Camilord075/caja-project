import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { Entorno } from './env';
import { ErrorApi } from './lib/errores';
import { cors } from './middleware/cors';
import { registro } from './middleware/registro';
import { ajustes } from './rutas/ajustes';
import { auth } from './rutas/auth';
import { inventario } from './rutas/inventario';
import { movimientos } from './rutas/movimientos';
import { notificaciones } from './rutas/notificaciones';
import { productos } from './rutas/productos';
import { reportes } from './rutas/reportes';
import { salud } from './rutas/salud';
import { turnos } from './rutas/turnos';
import { ventas } from './rutas/ventas';
import { usuarios } from './rutas/usuarios';

/** Convierte cualquier error en { codigo, mensaje } sin filtrar detalles técnicos (NFR-04). */
function aErrorApi(err: unknown): ErrorApi {
  if (err instanceof ErrorApi) return err;
  if (err instanceof SyntaxError) return new ErrorApi('DATOS_INVALIDOS');
  if (err instanceof HTTPException && err.status === 400) return new ErrorApi('DATOS_INVALIDOS');
  return new ErrorApi('INTERNO');
}

/**
 * Crea la app del microservicio caja-api.
 * `extender` permite a las pruebas agregar rutas sobre el mismo middleware.
 */
export function crearApp(extender?: (app: Hono<Entorno>) => void) {
  const app = new Hono<Entorno>().basePath('/v1');

  app.use('*', registro);
  app.use('*', cors);

  app.route('/', salud);
  app.route('/', auth);
  app.route('/', usuarios);
  app.route('/', productos);
  app.route('/', inventario);
  app.route('/', turnos);
  app.route('/', ventas);
  app.route('/', movimientos);
  app.route('/', reportes);
  app.route('/', notificaciones);
  app.route('/', ajustes);

  extender?.(app);

  app.notFound((c) => c.json(new ErrorApi('NO_ENCONTRADO').cuerpo(), 404));
  app.onError((err, c) => {
    const e = aErrorApi(err);
    if (e.codigo === 'INTERNO') {
      // Solo el nombre y el mensaje técnico; nunca el cuerpo de la petición.
      console.error(JSON.stringify({ error: err instanceof Error ? `${err.name}: ${err.message}` : 'desconocido', ruta: c.req.path }));
    }
    return c.json(e.cuerpo(), e.http as ContentfulStatusCode);
  });

  return app;
}
