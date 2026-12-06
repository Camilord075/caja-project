import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CASOS_PROMOCION,
  MAX_FILAS_ESCALA,
  PROMOS_DE_PRUEBA,
  describirArmado,
  esPromocionValida,
  etiquetaPromocion,
  filasInvalidas,
  paquetesPromocion,
  precioConPromocion,
  type Promocion,
} from './promociones';

// PROMO-01, PROMO-03.1, design.md §18.1-18.2.
const pulseras: Promocion = PROMOS_DE_PRUEBA.pulseras;
const dosPorUno: Promocion = PROMOS_DE_PRUEBA.dosPorUno;
const tresPorDos: Promocion = PROMOS_DE_PRUEBA.tresPorDos;
const sinEspacio = (s: string) => s.replace(/\s/g, ' ');

describe('paquetes de una promoción', () => {
  it('lleva N paga M: un paquete de N por M × precio, que sigue al precio', () => {
    expect(paquetesPromocion(15000, dosPorUno)).toEqual([{ cantidad: 2, precio: 15000 }]);
    expect(paquetesPromocion(20000, dosPorUno)).toEqual([{ cantidad: 2, precio: 20000 }]);
    expect(paquetesPromocion(1000, tresPorDos)).toEqual([{ cantidad: 3, precio: 2000 }]);
  });

  it('escala: las filas tal cual, de mayor a menor cantidad', () => {
    expect(paquetesPromocion(15000, pulseras)).toEqual([
      { cantidad: 3, precio: 38000 },
      { cantidad: 2, precio: 28000 },
    ]);
  });

  it('sin promoción o inactiva: ningún paquete', () => {
    expect(paquetesPromocion(15000, null)).toEqual([]);
    expect(paquetesPromocion(15000, { ...pulseras, activa: false })).toEqual([]);
  });
});

describe('precio con promoción: la combinación más barata (tabla compartida con SQL)', () => {
  it.each(CASOS_PROMOCION)('%s: precio %i, %i unidades → %i', (promo, precio, cantidad, total, armado) => {
    const r = precioConPromocion(precio, PROMOS_DE_PRUEBA[promo], cantidad);
    expect(r.total).toBe(total);
    expect(r.armado.map((a) => [a.cantidad, a.veces])).toEqual(armado);
  });

  it('la tabla incluye los ejemplos de PROMO-03.1', () => {
    const total = (p: keyof typeof PROMOS_DE_PRUEBA, n: number) => precioConPromocion(15000, PROMOS_DE_PRUEBA[p], n).total;
    expect([1, 2, 3, 4, 5, 6].map((n) => total('pulseras', n))).toEqual([15000, 28000, 38000, 53000, 66000, 76000]);
    expect([1, 2, 3, 4, 5, 6].map((n) => total('dosPorUno', n))).toEqual([15000, 15000, 30000, 30000, 45000, 45000]);
  });

  it('marca si se aplicó algún paquete', () => {
    expect(precioConPromocion(15000, pulseras, 1).aplicada).toBe(false);
    expect(precioConPromocion(15000, pulseras, 2).aplicada).toBe(true);
    expect(precioConPromocion(15000, null, 4).aplicada).toBe(false);
  });

  it('con el mismo total gana el paquete más grande', () => {
    // 4 por $40.000 y 2 por $20.000: 4 unidades cuestan lo mismo de las dos formas.
    const empate: Promocion = { tipo: 'escala', lleva: null, paga: null, activa: true, escala: [{ cantidad: 2, precio: 20000 }, { cantidad: 4, precio: 40000 }] };
    expect(precioConPromocion(15000, empate, 4).armado).toEqual([{ cantidad: 4, precio: 40000, veces: 1 }]);
  });

  it('0 unidades → 0 y sin armado', () => {
    expect(precioConPromocion(15000, pulseras, 0)).toEqual({ total: 0, armado: [], aplicada: false });
  });

  it('resuelve 999 unidades', () => {
    expect(precioConPromocion(15000, pulseras, 999).total).toBe(333 * 38000);
  });
});

describe('textos', () => {
  it('etiqueta de la promoción', () => {
    expect(etiquetaPromocion(15000, dosPorUno)).toBe('2x1');
    expect(etiquetaPromocion(15000, tresPorDos)).toBe('3x2');
    expect(etiquetaPromocion(15000, { ...dosPorUno, lleva: 4, paga: 3 })).toBe('Lleva 4 paga 3');
    expect(sinEspacio(etiquetaPromocion(15000, pulseras)!)).toBe('3 por $ 38.000');
    expect(etiquetaPromocion(15000, null)).toBeNull();
    expect(etiquetaPromocion(15000, { ...dosPorUno, activa: false })).toBeNull();
  });

  it('cómo se armó el precio', () => {
    const d = (promo: Promocion, n: number) => sinEspacio(describirArmado(promo, precioConPromocion(15000, promo, n).armado));
    expect(d(pulseras, 4)).toBe('3 por $ 38.000 + 1 × $ 15.000');
    expect(d(pulseras, 5)).toBe('3 por $ 38.000 + 2 por $ 28.000');
    expect(d(pulseras, 6)).toBe('3 por $ 38.000 × 2');
    expect(d(dosPorUno, 4)).toBe('2x1 × 2');
    expect(d(dosPorUno, 3)).toBe('2x1 + 1 × $ 15.000');
    expect(d(pulseras, 1)).toBe('1 × $ 15.000');
  });
});

describe('validez (PROMO-01.2)', () => {
  it('cada fila debe costar menos que sus unidades a precio establecido', () => {
    const fila = (precio: number): Promocion => ({ ...pulseras, escala: [{ cantidad: 2, precio }] });
    expect(esPromocionValida(15000, fila(29999))).toBe(true);
    expect(esPromocionValida(15000, fila(30000))).toBe(false);
    expect(filasInvalidas(15000, fila(30000))).toEqual([{ cantidad: 2, precio: 30000, maximo: 29999 }]);
    expect(esPromocionValida(15000, fila(0))).toBe(false);
  });

  it('valida cantidades, repetidos y número de filas', () => {
    const conFilas = (escala: { cantidad: number; precio: number }[]): Promocion => ({ ...pulseras, escala });
    expect(esPromocionValida(15000, conFilas([]))).toBe(false);
    expect(esPromocionValida(15000, conFilas([{ cantidad: 1, precio: 10000 }]))).toBe(false);
    expect(esPromocionValida(15000, conFilas([{ cantidad: 100, precio: 10000 }]))).toBe(false);
    expect(esPromocionValida(15000, conFilas([{ cantidad: 2, precio: 20000 }, { cantidad: 2, precio: 25000 }]))).toBe(false);
    const once = Array.from({ length: MAX_FILAS_ESCALA + 1 }, (_, i) => ({ cantidad: i + 2, precio: 10000 }));
    expect(esPromocionValida(15000, conFilas(once))).toBe(false);
    expect(esPromocionValida(15000, conFilas(once.slice(0, MAX_FILAS_ESCALA)))).toBe(true);
  });

  it('lleva N paga M: N de 2 a 10 y M de 1 a N − 1', () => {
    expect(esPromocionValida(15000, { ...dosPorUno, lleva: 10, paga: 9 })).toBe(true);
    expect(esPromocionValida(15000, { ...dosPorUno, lleva: 11, paga: 1 })).toBe(false);
    expect(esPromocionValida(15000, { ...dosPorUno, lleva: 2, paga: 2 })).toBe(false);
    expect(esPromocionValida(15000, { ...dosPorUno, lleva: 2, paga: 0 })).toBe(false);
  });
});

describe('la tabla de casos también corre en pgTAP', () => {
  it('16_promociones.test.sql tiene cada caso', () => {
    const sql = readFileSync(join(__dirname, '../../supabase/tests/16_promociones.test.sql'), 'utf8');
    for (const [promo, precio, cantidad, total, armado] of CASOS_PROMOCION) {
      const fila = `('${promo}', ${precio}, ${cantidad}, ${total}, '${JSON.stringify(armado)}')`;
      expect(sql, fila).toContain(fila);
    }
  });
});
