import { describe, expect, it } from 'vitest';
import { ErrorApi, desdeAuth, desdePostgrest } from '../src/lib/errores';

describe('desdePostgrest', () => {
  it('reconoce los códigos de negocio lanzados con raise exception', () => {
    const e = desdePostgrest({ code: 'P0001', message: 'PAGOS_NO_CUADRAN', details: '{"total":7000,"suma":6000}' });
    expect(e).toMatchObject({ codigo: 'PAGOS_NO_CUADRAN', http: 400, detalle: { total: 7000, suma: 6000 } });
  });
  it('conserva el detalle como texto si no es JSON', () => {
    expect(desdePostgrest({ code: 'P0001', message: 'USUARIO_INVALIDO', details: 'Falta x' }).detalle).toBe('Falta x');
  });
  it.each([
    [{ code: '42501', message: 'permission denied for table perfiles' }, 'SIN_PERMISO', 403],
    [{ code: '42501', message: 'new row violates row-level security policy' }, 'SIN_PERMISO', 403],
    [{ code: '23505', message: 'duplicate key' }, 'DATOS_INVALIDOS', 400],
    [{ code: '23514', message: 'check constraint' }, 'DATOS_INVALIDOS', 400],
    [{ code: '22P02', message: 'invalid input syntax for type uuid' }, 'DATOS_INVALIDOS', 400],
    [{ code: 'PGRST301', message: 'JWT could not be decoded' }, 'TOKEN_EXPIRADO', 401],
    [{ code: 'PGRST303', message: 'JWT expired' }, 'TOKEN_EXPIRADO', 401],
    [{ code: 'PGRST116', message: 'no rows' }, 'NO_ENCONTRADO', 404],
    [{ code: 'XX000', message: 'algo raro' }, 'INTERNO', 500],
  ])('%j → %s', (err, codigo, http) => {
    expect(desdePostgrest(err)).toMatchObject({ codigo, http });
  });
  it('un mensaje que no es del catálogo no se filtra al usuario', () => {
    const e = desdePostgrest({ code: 'P0001', message: 'detalle técnico interno' });
    expect(e.codigo).toBe('INTERNO');
    expect(e.message).toBe('Algo salió mal. Intenta de nuevo.');
  });
});

describe('desdeAuth', () => {
  it.each([
    [{ code: 'invalid_credentials', status: 400 }, 'CREDENCIALES_INVALIDAS', 401],
    [{ code: 'user_banned', status: 400 }, 'USUARIO_INACTIVO', 403],
    [{ code: 'email_exists', status: 422 }, 'USUARIO_EXISTE', 409],
    [{ code: 'user_already_exists', status: 422 }, 'USUARIO_EXISTE', 409],
    [{ code: 'refresh_token_not_found', status: 400 }, 'SESION_EXPIRADA', 401],
    [{ code: 'refresh_token_already_used', status: 400 }, 'SESION_EXPIRADA', 401],
    [{ code: 'session_not_found', status: 403 }, 'SESION_EXPIRADA', 401],
    [{ code: 'bad_jwt', status: 403 }, 'TOKEN_EXPIRADO', 401],
    [{ code: 'weak_password', status: 422 }, 'CLAVE_CORTA', 400],
    [{ code: 'over_request_rate_limit', status: 429 }, 'INTERNO', 500],
  ])('%j → %s', (err, codigo, http) => {
    expect(desdeAuth(err)).toMatchObject({ codigo, http });
  });
});

describe('ErrorApi', () => {
  it('usa el mensaje y el estado del catálogo', () => {
    const e = new ErrorApi('PRODUCTO_INACTIVO', { nombre: 'Tinto' });
    expect(e.http).toBe(409);
    expect(e.message).toBe('«Tinto» ya no está disponible. Quítalo del carrito.');
    expect(e.cuerpo()).toEqual({ codigo: 'PRODUCTO_INACTIVO', mensaje: e.message, detalle: { nombre: 'Tinto' } });
  });
});
