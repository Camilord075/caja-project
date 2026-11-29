// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// NFR-05.1: los pares de color definidos en los tokens cumplen WCAG 2.1 AA.
const css = readFileSync(fileURLToPath(new URL('../index.css', import.meta.url)), 'utf8');
const tokens = Object.fromEntries([...css.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));

function luminancia(hex: string): number {
  const canales = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = canales.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contraste(a: string, b: string): number {
  const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

const color = (nombre: string) => {
  const valor = nombre === 'blanco' ? '#ffffff' : tokens[nombre];
  if (!valor) throw new Error(`Token no encontrado: ${nombre}`);
  return valor;
};

describe('contraste de los tokens de color', () => {
  it.each([
    ['texto', 'fondo'],
    ['texto', 'superficie'],
    ['texto', 'superficie-3'],
    ['texto-suave', 'fondo'],
    ['texto-suave', 'superficie-2'],
    ['texto-suave', 'superficie-3'],
    ['texto-tenue', 'superficie-2'],
    ['texto-tenue', 'superficie-3'],
    ['marca', 'superficie'],
    ['marca', 'superficie-2'],
    ['marca-oscura', 'superficie-3'],
    ['marca-oscura', 'marca-suave'],
    ['sobre-marca', 'marca'],
    ['sobre-marca', 'marca-oscura'],
    ['peligro', 'superficie-2'],
    ['peligro', 'peligro-suave'],
    ['sobre-peligro', 'peligro'],
    ['exito', 'exito-suave'],
    ['alerta', 'alerta-suave'],
  ])('texto %s sobre %s ≥ 4,5:1', (frente, fondo) => {
    expect(contraste(color(frente), color(fondo))).toBeGreaterThanOrEqual(4.5);
  });

  it('el borde de los campos contrasta ≥ 3:1 con las superficies (WCAG 1.4.11)', () => {
    expect(contraste(color('borde'), color('superficie'))).toBeGreaterThanOrEqual(3);
    expect(contraste(color('borde'), color('superficie-2'))).toBeGreaterThanOrEqual(3);
  });
});
