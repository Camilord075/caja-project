import { describe, expect, it } from 'vitest';
import { CATALOGO } from './errores';
import { CASOS_MINIMO_REBAJA, REBAJA_MAXIMA_PCT, esRebajaValida, porcentajeRebaja, precioMinimoRebaja } from './rebajas';

// VENTA-08.5, design.md §14.1. La misma tabla se verifica contra SQL en supabase/tests/13_rebajas.test.sql.
describe('límite de rebaja', () => {
  it('la rebaja máxima es del 40 %', () => {
    expect(REBAJA_MAXIMA_PCT).toBe(40);
  });

  it.each(CASOS_MINIMO_REBAJA)('precio %i → mínimo %i', (precio, minimo) => {
    expect(precioMinimoRebaja(precio)).toBe(minimo);
  });

  it('redondea el mínimo hacia arriba al peso', () => {
    expect(precioMinimoRebaja(3333)).toBe(2000); // 1999,8 → 2000
    expect(precioMinimoRebaja(1001)).toBe(601); // 600,6 → 601
  });

  it('acepta el borde exacto del 40 % y rechaza un peso menos', () => {
    expect(esRebajaValida(5000, 3000)).toBe(true);
    expect(esRebajaValida(5000, 2999)).toBe(false);
  });

  it('la rebaja debe ser menor que el precio', () => {
    expect(esRebajaValida(5000, 4999)).toBe(true);
    expect(esRebajaValida(5000, 5000)).toBe(false);
    expect(esRebajaValida(5000, 5001)).toBe(false);
  });

  it('un precio de $1 no admite rebaja', () => {
    expect(esRebajaValida(1, 1)).toBe(false);
    expect(esRebajaValida(1, 0)).toBe(false);
  });

  it('rechaza valores que no son enteros positivos', () => {
    expect(esRebajaValida(5000, 0)).toBe(false);
    expect(esRebajaValida(5000, -4000)).toBe(false);
    expect(esRebajaValida(5000, 4000.5)).toBe(false);
    expect(esRebajaValida(5000, Number.NaN)).toBe(false);
    expect(esRebajaValida(0, 0)).toBe(false);
  });

  it('calcula el porcentaje con un decimal', () => {
    expect(porcentajeRebaja(5000, 4000)).toBe(20);
    expect(porcentajeRebaja(5000, 3000)).toBe(40);
    expect(porcentajeRebaja(3000, 2900)).toBe(3.3);
    expect(porcentajeRebaja(3500, 3499)).toBe(0);
  });

  it('REBAJA_INVALIDA está en el catálogo con HTTP 400', () => {
    expect(CATALOGO.REBAJA_INVALIDA.http).toBe(400);
    expect(CATALOGO.REBAJA_INVALIDA.mensaje).toMatch(/40 %/);
  });
});
