import { describe, expect, it } from 'vitest';
import { CATALOGO, esCodigoError, httpDe, mensajeDe } from './errores';

describe('catálogo de errores', () => {
  it('cada código tiene mensaje en español y estado HTTP válido', () => {
    for (const [codigo, { http, mensaje }] of Object.entries(CATALOGO)) {
      expect(mensaje.length, codigo).toBeGreaterThan(5);
      expect([0, 400, 401, 403, 404, 409, 500], codigo).toContain(http);
    }
  });

  it('reconoce códigos válidos y rechaza desconocidos', () => {
    expect(esCodigoError('PAGOS_NO_CUADRAN')).toBe(true);
    expect(esCodigoError('NO_EXISTE')).toBe(false);
    expect(esCodigoError('toString')).toBe(false);
    expect(esCodigoError(42)).toBe(false);
  });

  it('usa los estados HTTP del diseño', () => {
    expect(httpDe('CREDENCIALES_INVALIDAS')).toBe(401);
    expect(httpDe('SIN_PERMISO')).toBe(403);
    expect(httpDe('TURNO_YA_ABIERTO')).toBe(409);
    expect(httpDe('PAGOS_NO_CUADRAN')).toBe(400);
    expect(httpDe('INTERNO')).toBe(500);
  });

  it('interpola el detalle en el mensaje', () => {
    expect(mensajeDe('PRODUCTO_INACTIVO', { nombre: 'Empanada' })).toBe(
      '«Empanada» ya no está disponible. Quítalo del carrito.',
    );
  });

  it('un código desconocido da el mensaje genérico', () => {
    expect(mensajeDe('XYZ')).toBe('Algo salió mal. Intenta de nuevo.');
  });
});
