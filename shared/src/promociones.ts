/**
 * Promociones por producto (PROMO-01, PROMO-03, design.md §18.1-18.2).
 * Los dos tipos se reducen a paquetes {cantidad, precio total}; la unidad suelta a precio establecido siempre existe.
 * El precio se cobra con la combinación más barata; con el mismo total gana el paquete más grande.
 * El mismo cálculo está en SQL (`interno.precio_con_promocion`); CASOS_PROMOCION corre en ambos.
 */
import { formatoCOP } from './cop';

export const TIPOS_PROMOCION = ['lleva_paga', 'escala'] as const;
export type TipoPromocion = (typeof TIPOS_PROMOCION)[number];
export const MAX_FILAS_ESCALA = 10;
export const LLEVA_MIN = 2;
export const LLEVA_MAX = 10;
export const CANTIDAD_ESCALA_MIN = 2;
export const CANTIDAD_ESCALA_MAX = 99;

export interface FilaEscala {
  cantidad: number;
  precio: number;
}

/** Forma de la fila de `promociones` (sin producto ni fechas). */
export interface Promocion {
  tipo: TipoPromocion;
  lleva: number | null;
  paga: number | null;
  escala: FilaEscala[] | null;
  activa: boolean;
}

export interface Paquete {
  cantidad: number;
  precio: number;
}

export interface PartidaArmado extends Paquete {
  veces: number;
}

export interface PrecioPromocion {
  total: number;
  /** De mayor a menor cantidad; la unidad suelta va con cantidad 1. */
  armado: PartidaArmado[];
  /** true si se usó algún paquete de la promoción. */
  aplicada: boolean;
}

const entero = (n: unknown, min: number, max: number): n is number => Number.isSafeInteger(n) && (n as number) >= min && (n as number) <= max;

/** Promociones de ejemplo que usan las pruebas de TypeScript y pgTAP. */
export const PROMOS_DE_PRUEBA = {
  pulseras: { tipo: 'escala', lleva: null, paga: null, activa: true, escala: [{ cantidad: 2, precio: 28000 }, { cantidad: 3, precio: 38000 }] },
  dosPorUno: { tipo: 'lleva_paga', lleva: 2, paga: 1, escala: null, activa: true },
  tresPorDos: { tipo: 'lleva_paga', lleva: 3, paga: 2, escala: null, activa: true },
  inactiva: { tipo: 'escala', lleva: null, paga: null, activa: false, escala: [{ cantidad: 2, precio: 28000 }] },
} as const satisfies Record<string, Promocion>;

/** [promoción, precio, cantidad, total, armado como [cantidad, veces]] — también en supabase/tests/16_promociones.test.sql. */
export const CASOS_PROMOCION: readonly (readonly [keyof typeof PROMOS_DE_PRUEBA, number, number, number, readonly (readonly [number, number])[]])[] = [
  ['pulseras', 15000, 1, 15000, [[1, 1]]],
  ['pulseras', 15000, 2, 28000, [[2, 1]]],
  ['pulseras', 15000, 3, 38000, [[3, 1]]],
  ['pulseras', 15000, 4, 53000, [[3, 1], [1, 1]]],
  ['pulseras', 15000, 5, 66000, [[3, 1], [2, 1]]],
  ['pulseras', 15000, 6, 76000, [[3, 2]]],
  ['pulseras', 15000, 7, 91000, [[3, 2], [1, 1]]],
  ['dosPorUno', 15000, 1, 15000, [[1, 1]]],
  ['dosPorUno', 15000, 2, 15000, [[2, 1]]],
  ['dosPorUno', 15000, 3, 30000, [[2, 1], [1, 1]]],
  ['dosPorUno', 15000, 4, 30000, [[2, 2]]],
  ['dosPorUno', 15000, 5, 45000, [[2, 2], [1, 1]]],
  ['tresPorDos', 1000, 2, 2000, [[1, 2]]],
  ['tresPorDos', 1000, 3, 2000, [[3, 1]]],
  ['tresPorDos', 1000, 7, 5000, [[3, 2], [1, 1]]],
  ['inactiva', 15000, 3, 45000, [[1, 3]]],
];

export function paquetesPromocion(precio: number, promo: Promocion | null | undefined): Paquete[] {
  if (!promo?.activa) return [];
  const paquetes =
    promo.tipo === 'lleva_paga'
      ? [{ cantidad: promo.lleva ?? 0, precio: (promo.paga ?? 0) * precio }]
      : (promo.escala ?? []).map((f) => ({ cantidad: f.cantidad, precio: f.precio }));
  return paquetes.filter((p) => p.cantidad > 1).sort((a, b) => b.cantidad - a.cantidad);
}

export function precioConPromocion(precio: number, promo: Promocion | null | undefined, cantidad: number): PrecioPromocion {
  const n = Math.max(0, Math.trunc(cantidad));
  if (n === 0) return { total: 0, armado: [], aplicada: false };
  // De mayor a menor cantidad; al recorrerlos así, en un empate se queda el más grande (solo cambia si es estrictamente menor).
  const opciones: Paquete[] = [...paquetesPromocion(precio, promo), { cantidad: 1, precio }];
  const mejor = new Array<number>(n + 1).fill(Number.POSITIVE_INFINITY);
  const eleccion = new Array<number>(n + 1).fill(0);
  mejor[0] = 0;
  for (let i = 1; i <= n; i++) {
    opciones.forEach((p, k) => {
      if (p.cantidad <= i && mejor[i - p.cantidad]! + p.precio < mejor[i]!) {
        mejor[i] = mejor[i - p.cantidad]! + p.precio;
        eleccion[i] = k;
      }
    });
  }
  const veces = new Array<number>(opciones.length).fill(0);
  for (let i = n; i > 0; i -= opciones[eleccion[i]!]!.cantidad) veces[eleccion[i]!]!++;
  const armado = opciones.flatMap((p, k) => (veces[k]! > 0 ? [{ ...p, veces: veces[k]! }] : []));
  return { total: mejor[n]!, armado, aplicada: armado.some((a) => a.cantidad > 1) };
}

const etiquetaLlevaPaga = (lleva: number, paga: number) => (paga === lleva - 1 && lleva <= 3 ? `${lleva}x${paga}` : `Lleva ${lleva} paga ${paga}`);

/** Etiqueta corta para la tarjeta y la lista: "2x1", "3x2", "Lleva 4 paga 3" o la oferta mayor de la escala. */
export function etiquetaPromocion(precio: number, promo: Promocion | null | undefined): string | null {
  if (!promo?.activa) return null;
  if (promo.tipo === 'lleva_paga') return etiquetaLlevaPaga(promo.lleva ?? 0, promo.paga ?? 0);
  const mayor = paquetesPromocion(precio, promo)[0];
  return mayor ? `${mayor.cantidad} por ${formatoCOP(mayor.precio)}` : null;
}

/** "3 por $ 38.000 + 1 × $ 15.000", "2x1 × 2". */
export function describirArmado(promo: Pick<Promocion, 'tipo' | 'lleva' | 'paga'> | null | undefined, armado: readonly PartidaArmado[]): string {
  return armado
    .map((a) => {
      if (a.cantidad === 1) return `${a.veces} × ${formatoCOP(a.precio)}`;
      const nombre = promo?.tipo === 'lleva_paga' ? etiquetaLlevaPaga(promo.lleva ?? 0, promo.paga ?? 0) : `${a.cantidad} por ${formatoCOP(a.precio)}`;
      return a.veces > 1 ? `${nombre} × ${a.veces}` : nombre;
    })
    .join(' + ');
}

/** Filas de la escala que no cumplen 0 < precio < cantidad × precio establecido (PROMO-01.2). */
export function filasInvalidas(precio: number, promo: Promocion): (FilaEscala & { maximo: number })[] {
  if (promo.tipo !== 'escala') return [];
  return (promo.escala ?? [])
    .filter((f) => !(Number.isSafeInteger(f.precio) && f.precio > 0 && f.precio < f.cantidad * precio))
    .map((f) => ({ cantidad: f.cantidad, precio: f.precio, maximo: f.cantidad * precio - 1 }));
}

export function esPromocionValida(precio: number, promo: Promocion): boolean {
  if (promo.tipo === 'lleva_paga') {
    return entero(promo.lleva, LLEVA_MIN, LLEVA_MAX) && entero(promo.paga, 1, (promo.lleva ?? 0) - 1);
  }
  const filas = promo.escala ?? [];
  return (
    filas.length >= 1 &&
    filas.length <= MAX_FILAS_ESCALA &&
    filas.every((f) => entero(f.cantidad, CANTIDAD_ESCALA_MIN, CANTIDAD_ESCALA_MAX)) &&
    new Set(filas.map((f) => f.cantidad)).size === filas.length &&
    filasInvalidas(precio, promo).length === 0
  );
}
