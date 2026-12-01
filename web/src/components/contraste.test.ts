// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// NFR-05.1, NFR-14.8: los pares de color cumplen WCAG 2.1 AA en el tema oscuro (@theme) y en el claro.
const css = readFileSync(fileURLToPath(new URL('../index.css', import.meta.url)), 'utf8');

function bloque(inicio: string): string {
  const i = css.indexOf(inicio);
  if (i < 0) throw new Error(`No se encontró el bloque ${inicio}`);
  return css.slice(i, css.indexOf('}', i));
}

const tokensDe = (texto: string) =>
  Object.fromEntries([...texto.matchAll(/--color-([\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));

const TEMAS = {
  oscuro: tokensDe(bloque('@theme {')),
  claro: tokensDe(bloque(":root[data-tema='claro'] {")),
};

function luminancia(hex: string): number {
  const canales = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = canales.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contraste(a: string, b: string): number {
  const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

const PARES_TEXTO: [string, string][] = [
  ['texto', 'fondo'],
  ['texto', 'superficie'],
  ['texto', 'superficie-3'],
  ['texto-suave', 'fondo'],
  ['texto-suave', 'superficie-2'],
  ['texto-suave', 'superficie-3'],
  ['texto-tenue', 'superficie-2'],
  ['texto-tenue', 'superficie-3'],
  ['marca-oscura', 'superficie'],
  ['marca-oscura', 'superficie-2'],
  ['marca-oscura', 'superficie-3'],
  ['marca-oscura', 'marca-suave'],
  ['sobre-marca', 'marca'],
  ['sobre-marca', 'marca-hover'],
  ['peligro', 'superficie-2'],
  ['peligro', 'peligro-suave'],
  ['sobre-peligro', 'peligro'],
  ['exito', 'superficie'],
  ['exito', 'exito-suave'],
  ['alerta', 'superficie'],
  ['alerta', 'alerta-suave'],
];

describe.each(Object.entries(TEMAS))('tema %s', (_nombre, tokens) => {
  const color = (nombre: string) => {
    const valor = tokens[nombre];
    if (!valor || !/^#[0-9a-f]{6}$/i.test(valor)) throw new Error(`Token sin color hexadecimal: ${nombre}`);
    return valor;
  };

  it.each(PARES_TEXTO)('texto %s sobre %s ≥ 4,5:1', (frente, fondo) => {
    expect(contraste(color(frente), color(fondo))).toBeGreaterThanOrEqual(4.5);
  });

  it('el borde de los campos contrasta ≥ 3:1 con las superficies (WCAG 1.4.11)', () => {
    expect(contraste(color('borde'), color('superficie'))).toBeGreaterThanOrEqual(3);
    expect(contraste(color('borde'), color('superficie-2'))).toBeGreaterThanOrEqual(3);
  });

  it('el foco se ve ≥ 3:1 sobre el fondo y las superficies (WCAG 2.4.11)', () => {
    for (const fondo of ['fondo', 'superficie', 'superficie-2']) expect(contraste(color('foco'), color(fondo))).toBeGreaterThanOrEqual(3);
  });
});

describe('los dos temas', () => {
  it('el claro redefine todos los tokens de color del oscuro (ninguno queda con el valor del otro tema)', () => {
    expect(Object.keys(TEMAS.claro).sort()).toEqual(Object.keys(TEMAS.oscuro).sort());
  });

  it('el acento es morado pastel, no el menta anterior (NFR-14.6)', () => {
    expect(TEMAS.oscuro.marca).toBe('#b6a3f2');
    expect(TEMAS.claro.marca).toBe('#c3b1f6');
    expect(css).not.toMatch(/#3dd6b5|#7ae9d1/i);
  });
});
