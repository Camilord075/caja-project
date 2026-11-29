import { afterEach, describe, expect, it, vi } from 'vitest';
import { almacenLocal, leerJson } from './almacenamiento';

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('almacenLocal', () => {
  it('guarda, lee y borra', () => {
    almacenLocal.escribir('k', 'v');
    expect(almacenLocal.leer('k')).toBe('v');
    almacenLocal.borrar('k');
    expect(almacenLocal.leer('k')).toBeNull();
  });

  it('no rompe la app si localStorage lanza errores (modo privado)', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(() => almacenLocal.escribir('k', 'v')).not.toThrow();
    expect(almacenLocal.leer('k')).toBeNull();
  });

  it('leerJson devuelve null si el contenido está dañado', () => {
    almacenLocal.escribir('j', '{malo');
    expect(leerJson(almacenLocal, 'j')).toBeNull();
    almacenLocal.escribir('j', '{"a":1}');
    expect(leerJson(almacenLocal, 'j')).toEqual({ a: 1 });
  });
});
