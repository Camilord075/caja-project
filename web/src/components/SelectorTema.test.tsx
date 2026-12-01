import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { almacenMemoria } from '../pruebas/servidorFalso';
import { CLAVE_TEMA } from '../lib/tema';
import { TemaProvider } from '../lib/TemaProvider';
import { SelectorTema } from './SelectorTema';

let oyentes: Set<() => void>;
let oscuro: boolean;

beforeEach(() => {
  oyentes = new Set();
  oscuro = false;
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      get matches() {
        return oscuro;
      },
      addEventListener: (_: string, f: () => void) => oyentes.add(f),
      removeEventListener: (_: string, f: () => void) => oyentes.delete(f),
    })),
  );
  delete document.documentElement.dataset.tema;
});
afterEach(() => vi.unstubAllGlobals());

function montar(almacen = almacenMemoria()) {
  render(
    <TemaProvider almacen={almacen}>
      <SelectorTema />
    </TemaProvider>,
  );
  const grupo = screen.getByRole('radiogroup', { name: 'Tema' });
  return { almacen, grupo, opcion: (n: string) => within(grupo).getByRole('radio', { name: n }) };
}

describe('SelectorTema (NFR-14.3)', () => {
  it('tres opciones solo con ícono, con nombre accesible y descripción; "Sistema" por defecto', () => {
    const { grupo, opcion } = montar();
    const radios = within(grupo).getAllByRole('radio');
    expect(radios.map((r) => r.getAttribute('aria-label'))).toEqual(['Sistema', 'Claro', 'Oscuro']);
    for (const r of radios) expect(r.textContent).toBe('');
    expect(opcion('Sistema')).toHaveAttribute('aria-checked', 'true');
    expect(opcion('Claro')).toHaveAttribute('aria-checked', 'false');
    expect(opcion('Claro')).toHaveAttribute('title', 'Claro');
    expect(opcion('Sistema')).toHaveAttribute('title', 'Sistema (ahora claro)');
    act(() => {
      oscuro = true;
      oyentes.forEach((f) => f());
    });
    expect(opcion('Sistema')).toHaveAttribute('title', 'Sistema (ahora oscuro)');
  });

  it('elegir cambia data-tema de inmediato y lo guarda en el dispositivo', async () => {
    const { almacen, opcion } = montar();
    await userEvent.click(opcion('Oscuro'));
    expect(document.documentElement.dataset.tema).toBe('oscuro');
    expect(opcion('Oscuro')).toHaveAttribute('aria-checked', 'true');
    expect(almacen.leer(CLAVE_TEMA)).toBe('oscuro');
  });

  it('las flechas mueven la selección (radiogroup accesible)', async () => {
    const { opcion } = montar();
    opcion('Sistema').focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(opcion('Claro')).toHaveAttribute('aria-checked', 'true');
    expect(opcion('Claro')).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}{ArrowRight}');
    expect(opcion('Sistema')).toHaveAttribute('aria-checked', 'true');
    await userEvent.keyboard('{ArrowLeft}');
    expect(opcion('Oscuro')).toHaveAttribute('aria-checked', 'true');
    expect(document.documentElement.dataset.tema).toBe('oscuro');
  });

  it('solo la opción activa entra en el orden de tabulación', () => {
    const { opcion } = montar();
    expect(opcion('Sistema')).toHaveAttribute('tabindex', '0');
    expect(opcion('Claro')).toHaveAttribute('tabindex', '-1');
  });

  it('cada opción mide al menos 44 × 44 px', () => {
    const { grupo } = montar();
    for (const r of within(grupo).getAllByRole('radio')) expect(r.className).toMatch(/size-11/);
  });
});
