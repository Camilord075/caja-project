import { describe, expect, it } from 'vitest';
import { sinTildes } from './normalizar';

describe('sinTildes', () => {
  it('quita tildes y pasa a minúsculas para buscar', () => {
    expect(sinTildes('Café Ñapa ÁRBOL')).toBe('cafe napa arbol');
  });
  it('permite comparar búsquedas sin importar tildes', () => {
    expect(sinTildes('Empanada de pollo').includes(sinTildes('EMPANADA'))).toBe(true);
    expect(sinTildes('Jugo de limón').includes(sinTildes('limon'))).toBe(true);
  });
});
