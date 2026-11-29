/**
 * Cliente HTTP del microservicio caja-api (design.md §8.3).
 * - Access token en memoria; refresh token en localStorage (A9).
 * - Ante 401 TOKEN_EXPIRADO: un solo refresco compartido y un reintento.
 * - Todos los errores se convierten en ErrorApi con mensaje en español.
 */
import { esCodigoError, mensajeDe, type CodigoError } from '@caja/shared/errores';
import type { Pagina, RespuestaRefrescar } from '@caja/shared/tipos';
import { almacenLocal, type Almacen } from './almacenamiento';

export class ErrorApi extends Error {
  readonly codigo: CodigoError;
  readonly http: number;
  readonly detalle: unknown;

  constructor(codigo: CodigoError, mensaje?: string, http = 0, detalle?: unknown) {
    super(mensaje || mensajeDe(codigo));
    this.name = 'ErrorApi';
    this.codigo = codigo;
    this.http = http;
    this.detalle = detalle;
  }
}

export type Metodo = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface OpcionesPeticion {
  cuerpo?: unknown;
  consulta?: Record<string, string | number | boolean | null | undefined>;
  /** Archivo binario (fotos): se envía tal cual con su tipo. */
  binario?: Blob;
  /** No enviar el token (login, refrescar). */
  sinSesion?: boolean;
}

export type Tokens = RespuestaRefrescar;

export interface ConfigClienteApi {
  baseUrl: string;
  fetch?: typeof fetch;
  almacen?: Almacen;
  /** Se llama cuando la sesión no se pudo renovar (para llevar al login). */
  alExpirar?: () => void;
}

const CLAVE_REFRESH = 'caja:refresh';
const MARGEN_SEGUNDOS = 60;

export function crearClienteApi(config: ConfigClienteApi) {
  const hacerFetch = config.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const almacen = config.almacen ?? almacenLocal;
  let accessToken: string | null = null;
  let expiraEn = 0;
  let refrescoEnCurso: Promise<void> | null = null;

  function fijarTokens(t: Tokens) {
    accessToken = t.access_token;
    expiraEn = t.expira_en;
    almacen.escribir(CLAVE_REFRESH, t.refresh_token);
  }

  function limpiarTokens() {
    accessToken = null;
    expiraEn = 0;
    almacen.borrar(CLAVE_REFRESH);
  }

  function url(ruta: string, consulta?: OpcionesPeticion['consulta']) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(consulta ?? {})) {
      if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
    }
    const qs = params.toString();
    return `${config.baseUrl}${ruta}${qs ? `?${qs}` : ''}`;
  }

  async function aErrorApi(r: Response): Promise<ErrorApi> {
    try {
      const cuerpo = (await r.json()) as { codigo?: unknown; mensaje?: unknown; detalle?: unknown };
      if (esCodigoError(cuerpo.codigo)) {
        return new ErrorApi(cuerpo.codigo, typeof cuerpo.mensaje === 'string' ? cuerpo.mensaje : undefined, r.status, cuerpo.detalle);
      }
    } catch {
      // cuerpo no JSON: error genérico
    }
    return new ErrorApi('INTERNO', undefined, r.status);
  }

  async function enviar(metodo: Metodo, ruta: string, op: OpcionesPeticion): Promise<Response> {
    const headers = new Headers();
    let body: BodyInit | undefined;
    if (op.binario) {
      body = op.binario;
      headers.set('Content-Type', op.binario.type || 'application/octet-stream');
    } else if (op.cuerpo !== undefined) {
      body = JSON.stringify(op.cuerpo);
      headers.set('Content-Type', 'application/json');
    }
    if (!op.sinSesion && accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
    try {
      return await hacerFetch(url(ruta, op.consulta), { method: metodo, headers, body });
    } catch {
      throw new ErrorApi('SIN_CONEXION');
    }
  }

  /** Refresca los tokens; varias llamadas simultáneas comparten el mismo refresco. */
  function refrescar(): Promise<void> {
    refrescoEnCurso ??= (async () => {
      const refresh = almacen.leer(CLAVE_REFRESH);
      try {
        if (!refresh) throw new ErrorApi('SESION_EXPIRADA');
        const r = await enviar('POST', '/auth/refrescar', { cuerpo: { refresh_token: refresh }, sinSesion: true });
        if (!r.ok) throw await aErrorApi(r);
        fijarTokens((await r.json()) as Tokens);
      } catch (e) {
        if (e instanceof ErrorApi && e.codigo === 'SIN_CONEXION') throw e;
        limpiarTokens();
        config.alExpirar?.();
        throw new ErrorApi('SESION_EXPIRADA', undefined, 401);
      }
    })().finally(() => {
      refrescoEnCurso = null;
    });
    return refrescoEnCurso;
  }

  async function responder(metodo: Metodo, ruta: string, op: OpcionesPeticion = {}): Promise<Response> {
    if (!op.sinSesion && accessToken && expiraEn - Date.now() / 1000 < MARGEN_SEGUNDOS) {
      await refrescar();
    }
    let r = await enviar(metodo, ruta, op);
    if (r.status === 401 && !op.sinSesion) {
      const e = await aErrorApi(r.clone());
      if (e.codigo === 'TOKEN_EXPIRADO') {
        await refrescar();
        r = await enviar(metodo, ruta, op);
      }
    }
    if (!r.ok) throw await aErrorApi(r);
    return r;
  }

  async function pedir<T = unknown>(metodo: Metodo, ruta: string, op: OpcionesPeticion = {}): Promise<T> {
    const r = await responder(metodo, ruta, op);
    if (r.status === 204) return undefined as T;
    return (await r.json()) as T;
  }

  async function pedirPagina<T>(metodo: Metodo, ruta: string, op: OpcionesPeticion = {}): Promise<Pagina<T>> {
    const r = await responder(metodo, ruta, op);
    const datos = (await r.json()) as T[];
    return { datos, total: Number(r.headers.get('X-Total-Count') ?? datos.length) };
  }

  /** Recupera la sesión al abrir la app si hay un refresh token guardado. */
  async function restaurar(): Promise<boolean> {
    if (!almacen.leer(CLAVE_REFRESH)) return false;
    try {
      await refrescar();
      return true;
    } catch (e) {
      if (e instanceof ErrorApi && e.codigo === 'SIN_CONEXION') throw e;
      return false;
    }
  }

  return {
    pedir,
    pedirPagina,
    fijarTokens,
    limpiarTokens,
    restaurar,
    tieneSesion: () => accessToken !== null,
  };
}

export type ClienteApi = ReturnType<typeof crearClienteApi>;

/** Mensaje en español para cualquier error capturado en la UI (NFR-04.2). */
export function mensajeDeError(e: unknown): string {
  if (e instanceof ErrorApi) return e.message;
  if (import.meta.env.DEV) console.error(e);
  return mensajeDe('INTERNO');
}

/** Cliente único de la app. `alExpirar` lo conecta el SesionProvider. */
export const eventosSesion = new EventTarget();
export const api = crearClienteApi({
  baseUrl: import.meta.env.VITE_API_URL ?? 'http://localhost:8787/v1',
  alExpirar: () => eventosSesion.dispatchEvent(new Event('expirada')),
});
