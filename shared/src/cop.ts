/** Pesos colombianos: siempre enteros, sin decimales. */
const formateador = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

/** Formatea un monto en pesos. Ej.: 1500 → "$ 1.500" (con espacio duro). */
export function formatoCOP(monto: number): string {
  return formateador.format(Math.round(monto));
}

/**
 * Convierte lo que digita el usuario en un entero de pesos (≥ 0).
 * Acepta "$", espacios y puntos de miles. Devuelve null si no es un entero válido.
 */
export function parseMonto(texto: string): number | null {
  const limpio = texto.replace(/[$\s.]/g, '');
  if (!/^\d+$/.test(limpio)) return null;
  const valor = Number(limpio);
  return Number.isSafeInteger(valor) ? valor : null;
}
