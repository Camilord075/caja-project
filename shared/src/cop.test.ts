import { describe, expect, it } from 'vitest';
import { formatoCOP, parseMonto } from './cop';

// Intl usa espacio duro (U+00A0) entre el símbolo y el número; se normaliza para comparar.
const n = (s: string) => s.replace(/\u00a0/g, ' ');

describe('formatoCOP', () => {
  it('formatea cero', () => {
    expect(n(formatoCOP(0))).toBe('$ 0');
  });
  it('usa punto como separador de miles y sin decimales', () => {
    expect(n(formatoCOP(1500))).toBe('$ 1.500');
    expect(n(formatoCOP(1234567))).toBe('$ 1.234.567');
  });
  it('formatea negativos (faltantes)', () => {
    expect(n(formatoCOP(-2000))).toBe('-$ 2.000');
  });
  it('redondea si llega un valor no entero', () => {
    expect(n(formatoCOP(1499.6))).toBe('$ 1.500');
  });
});

describe('parseMonto', () => {
  it.each([
    ['1500', 1500],
    ['1.500', 1500],
    ['$ 1.500', 1500],
    ['  20.000 ', 20000],
    ['0', 0],
    ['1 234 567', 1234567],
  ])('convierte %j en %d', (texto, esperado) => {
    expect(parseMonto(texto)).toBe(esperado);
  });

  it.each(['', '   ', 'abc', '1,5', '-100', '12a', '1.5.0x'])('rechaza %j', (texto) => {
    expect(parseMonto(texto)).toBeNull();
  });

  it('rechaza valores por encima del entero seguro', () => {
    expect(parseMonto('9'.repeat(20))).toBeNull();
  });
});
