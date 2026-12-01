import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { almacenMemoria } from '../pruebas/servidorFalso';
import { CLAVE_TEMA, COLOR_BARRA, aplicarTema, leerPreferencia, resolverTema, type Preferencia } from './tema';
import { TemaProvider, useTema } from './TemaProvider';

/** matchMedia falso para '(prefers-color-scheme: dark)', con cambio en vivo. */
function sistema(oscuro: boolean) {
  const oyentes = new Set<() => void>();
  const mq = {
    get matches() {
      return oscuro;
    },
    media: '(prefers-color-scheme: dark)',
    addEventListener: (_: string, f: () => void) => oyentes.add(f),
    removeEventListener: (_: string, f: () => void) => oyentes.delete(f),
  };
  vi.stubGlobal('matchMedia', vi.fn(() => mq));
  return {
    cambiar(nuevo: boolean) {
      oscuro = nuevo;
      act(() => oyentes.forEach((f) => f()));
    },
  };
}

const html = () => document.documentElement;
const barra = () => document.querySelector('meta[name="theme-color"]')?.getAttribute('content');

beforeEach(() => {
  delete html().dataset.tema;
  document.head.innerHTML = '<meta name="theme-color" content="#000000">';
  window.localStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('preferencia y resolución (NFR-14.2, NFR-14.4)', () => {
  it('lee la preferencia guardada; lo desconocido o vacío es "sistema"', () => {
    const a = almacenMemoria();
    expect(leerPreferencia(a)).toBe('sistema');
    for (const p of ['claro', 'oscuro', 'sistema'] as const) {
      a.escribir(CLAVE_TEMA, p);
      expect(leerPreferencia(a)).toBe(p);
    }
    a.escribir(CLAVE_TEMA, 'morado');
    expect(leerPreferencia(a)).toBe('sistema');
  });

  it('si el almacenamiento falla, es "sistema"', () => {
    const roto = { leer: () => { throw new Error('bloqueado'); }, escribir: () => {}, borrar: () => {} };
    expect(leerPreferencia(roto)).toBe('sistema');
  });

  it('resuelve "sistema" con el dispositivo y respeta una elección explícita', () => {
    expect(resolverTema('sistema', true)).toBe('oscuro');
    expect(resolverTema('sistema', false)).toBe('claro');
    expect(resolverTema('claro', true)).toBe('claro');
    expect(resolverTema('oscuro', false)).toBe('oscuro');
  });

  it('aplicarTema fija data-tema y el color de la barra del sistema (NFR-14.9)', () => {
    aplicarTema('claro');
    expect(html().dataset.tema).toBe('claro');
    expect(barra()).toBe(COLOR_BARRA.claro);
    aplicarTema('oscuro');
    expect(html().dataset.tema).toBe('oscuro');
    expect(barra()).toBe(COLOR_BARRA.oscuro);
  });

  it('el color de la barra es el fondo de cada tema en index.css', () => {
    const css = readFileSync(join(__dirname, '../index.css'), 'utf8');
    const fondo = (desde: string) => css.slice(css.indexOf(desde)).match(/--color-fondo:\s*(#[0-9a-f]{6})/i)![1];
    expect(COLOR_BARRA.oscuro).toBe(fondo('@theme {'));
    expect(COLOR_BARRA.claro).toBe(fondo(":root[data-tema='claro'] {"));
  });
});

function Sonda() {
  const { preferencia, tema, elegir } = useTema();
  return (
    <div>
      <p>
        {preferencia}:{tema}
      </p>
      {(['sistema', 'claro', 'oscuro'] as Preferencia[]).map((p) => (
        <button key={p} type="button" onClick={() => elegir(p)}>
          {p}
        </button>
      ))}
    </div>
  );
}

describe('TemaProvider', () => {
  it('sin elección sigue al dispositivo y cambia en vivo, sin recargar (NFR-14.2)', () => {
    const disp = sistema(false);
    render(
      <TemaProvider almacen={almacenMemoria()}>
        <Sonda />
      </TemaProvider>,
    );
    expect(screen.getByText('sistema:claro')).toBeInTheDocument();
    expect(html().dataset.tema).toBe('claro');
    disp.cambiar(true);
    expect(screen.getByText('sistema:oscuro')).toBeInTheDocument();
    expect(html().dataset.tema).toBe('oscuro');
  });

  it('una elección explícita ignora al dispositivo y se recuerda (NFR-14.4)', async () => {
    const disp = sistema(false);
    const almacen = almacenMemoria();
    const { unmount } = render(
      <TemaProvider almacen={almacen}>
        <Sonda />
      </TemaProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'oscuro' }));
    expect(html().dataset.tema).toBe('oscuro');
    expect(almacen.leer(CLAVE_TEMA)).toBe('oscuro');
    disp.cambiar(false);
    expect(html().dataset.tema).toBe('oscuro');
    unmount();

    render(
      <TemaProvider almacen={almacen}>
        <Sonda />
      </TemaProvider>,
    );
    expect(screen.getByText('oscuro:oscuro')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'sistema' }));
    expect(html().dataset.tema).toBe('claro');
    expect(almacen.leer(CLAVE_TEMA)).toBe('sistema');
  });

  it('useTema fuera del proveedor da un error claro', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Sonda />)).toThrow(/TemaProvider/);
  });
});

describe('public/tema.js: aplica el tema antes de pintar (NFR-14.5)', () => {
  const codigo = readFileSync(join(__dirname, '../../public/tema.js'), 'utf8');
  const correr = () => new Function(codigo)();

  it.each([
    ['sistema', true],
    ['sistema', false],
    ['claro', true],
    ['oscuro', false],
    [null, false],
    ['morado', true],
  ] as const)('preferencia %s con sistema oscuro=%s: igual que lib/tema.ts', (guardada, oscuro) => {
    sistema(oscuro);
    if (guardada !== null) window.localStorage.setItem(CLAVE_TEMA, guardada);
    correr();
    const esperado = resolverTema(leerPreferencia({ leer: (k) => window.localStorage.getItem(k), escribir: () => {}, borrar: () => {} }), oscuro);
    expect(html().dataset.tema).toBe(esperado);
    expect(barra()).toBe(COLOR_BARRA[esperado]);
  });

  it('si el almacenamiento falla, no lanza errores y usa el sistema', () => {
    sistema(false);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    expect(correr).not.toThrow();
    expect(html().dataset.tema).toBe('claro');
  });

  it('sin matchMedia no lanza errores (queda el oscuro por defecto)', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(correr).not.toThrow();
    expect(html().dataset.tema ?? 'oscuro').toBe('oscuro');
  });
});
