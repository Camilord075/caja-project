/**
 * Precio especial de una unidad: rebaja (VENTA-08.5, design.md §14.1) o aumento (VENTA-09.5, design.md §20.1).
 * Rebaja máxima del 40 %: el precio rebajado debe ser ≥ ⌈precio × 0,6⌉ y < precio.
 * Aumento máximo del 100 %: el precio aumentado debe ser > precio y ≤ precio × 2, y solo con el ajuste prendido.
 * Las mismas fórmulas están en SQL (`interno.precio_minimo_rebaja`, `interno.precio_maximo_aumento`)
 * y en el check de `venta_items`.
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

// ---------- Aumento (VENTA-09) ----------
export const AUMENTO_MAXIMO_PCT = 100;

/** [precio, máximo] — casos que también verifica la prueba pgTAP 18_ajustes. */
export const CASOS_MAXIMO_AUMENTO: readonly (readonly [number, number])[] = [
  [18000, 36000],
  [5000, 10000],
  [2999, 5998],
  [1, 2],
];

/** Precio máximo permitido: precio × 2. */
export function precioMaximoAumento(precio: number): number {
  return Math.floor((precio * (100 + AUMENTO_MAXIMO_PCT)) / 100);
}

/** Precio cobrado distinto del establecido: rebaja dentro del 40 % o, si se permite, aumento hasta el doble. */
export function esPrecioEspecialValido(precio: number, cobrado: number, permitirAumento: boolean): boolean {
  if (!esEnteroPositivo(precio) || !esEnteroPositivo(cobrado)) return false;
  if (cobrado < precio) return esRebajaValida(precio, cobrado);
  return permitirAumento && cobrado > precio && cobrado <= precioMaximoAumento(precio);
}

/** Porcentaje aumentado con un decimal (18.000 → 20.000: 11,1 %). */
export function porcentajeAumento(precio: number, cobrado: number): number {
  return Math.round(((cobrado - precio) * 1000) / precio) / 10;
}
