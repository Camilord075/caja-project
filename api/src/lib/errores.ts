import { esCodigoError, httpDe, mensajeDe, type CodigoError, type CuerpoError } from '@caja/shared/errores';

/** Error de la API con código del catálogo; se responde como { codigo, mensaje, detalle? } (NFR-11.6). */
export class ErrorApi extends Error {
  readonly codigo: CodigoError;
  readonly http: number;
  readonly detalle: unknown;

  constructor(codigo: CodigoError, detalle?: unknown, mensaje?: string) {
    super(mensaje ?? mensajeDe(codigo, esRegistro(detalle) ? detalle : null));
    this.name = 'ErrorApi';
    this.codigo = codigo;
    this.http = httpDe(codigo);
    this.detalle = detalle;
  }

  cuerpo(): CuerpoError {
    return this.detalle === undefined
      ? { codigo: this.codigo, mensaje: this.message }
      : { codigo: this.codigo, mensaje: this.message, detalle: this.detalle };
  }
}

function esRegistro(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function leerDetalle(details: unknown): unknown {
  if (typeof details !== 'string' || details === '') return undefined;
  try {
    return JSON.parse(details);
  } catch {
    return details;
  }
}

interface ErrorPostgrest {
  code?: string | null;
  message?: string | null;
  details?: string | null;
}

const DATOS_INVALIDOS_PG = new Set(['23505', '23514', '22P02', '23502', '23503', '22003', '22023']);
const TOKEN_PG = new Set(['PGRST301', 'PGRST302', 'PGRST303']);

/** Traduce un error de PostgREST (RPC o tabla) al catálogo. */
export function desdePostgrest(err: ErrorPostgrest): ErrorApi {
  const { code, message } = err;
  if (esCodigoError(message)) return new ErrorApi(message, leerDetalle(err.details));
  if (code === '42501') return new ErrorApi('SIN_PERMISO');
  if (code && DATOS_INVALIDOS_PG.has(code)) return new ErrorApi('DATOS_INVALIDOS');
  if (code && TOKEN_PG.has(code)) return new ErrorApi('TOKEN_EXPIRADO');
  if (code === 'PGRST116') return new ErrorApi('NO_ENCONTRADO');
  return new ErrorApi('INTERNO', undefined);
}

interface ErrorAuth {
  code?: string | null;
  status?: number | null;
  message?: string | null;
}

const AUTH: Record<string, CodigoError> = {
  invalid_credentials: 'CREDENCIALES_INVALIDAS',
  user_banned: 'USUARIO_INACTIVO',
  email_exists: 'USUARIO_EXISTE',
  user_already_exists: 'USUARIO_EXISTE',
  refresh_token_not_found: 'SESION_EXPIRADA',
  refresh_token_already_used: 'SESION_EXPIRADA',
  session_not_found: 'SESION_EXPIRADA',
  session_expired: 'SESION_EXPIRADA',
  bad_jwt: 'TOKEN_EXPIRADO',
  no_authorization: 'NO_AUTENTICADO',
  weak_password: 'CLAVE_CORTA',
  validation_failed: 'DATOS_INVALIDOS',
  user_not_found: 'NO_ENCONTRADO',
};

/** Traduce un error de Supabase Auth (GoTrue) al catálogo. */
export function desdeAuth(err: ErrorAuth): ErrorApi {
  const codigo = err.code ? AUTH[err.code] : undefined;
  return new ErrorApi(codigo ?? 'INTERNO');
}
