/**
 * Precio de rebaja (VENTA-08.5, design.md §14.1).
 * Rebaja máxima del 40 %: el precio rebajado debe ser ≥ ⌈precio × 0,6⌉ y < precio.
 * La misma fórmula está en SQL (`interno.precio_minimo_rebaja`) y en el check de `venta_items`.
 */

export const REBAJA_MAXIMA_PCT = 40;

/** [precio, mínimo] — casos que también verifica la prueba pgTAP 13_rebajas. */
export const CASOS_MINIMO_REBAJA: readonly (readonly [number, number])[] = [
  [5000, 3000],
  [3500, 2100],
  [1500, 900],
  [4000, 2400],
  [2999, 1800],
  [10, 6],
  [1, 1],
];

const esEnteroPositivo = (n: number) => Number.isSafeInteger(n) && n > 0;

/** Precio mínimo permitido: ⌈precio × 6 / 10⌉, calculado en enteros. */
export function precioMinimoRebaja(precio: number): number {
  return Math.floor((precio * (100 - REBAJA_MAXIMA_PCT) + 99) / 100);
}

export function esRebajaValida(precio: number, rebaja: number): boolean {
  return esEnteroPositivo(precio) && esEnteroPositivo(rebaja) && rebaja < precio && rebaja >= precioMinimoRebaja(precio);
}

/** Porcentaje rebajado con un decimal (20 → 20 %, 3,33… → 3,3 %). */
export function porcentajeRebaja(precio: number, rebaja: number): number {
  return Math.round(((precio - rebaja) * 1000) / precio) / 10;
}
