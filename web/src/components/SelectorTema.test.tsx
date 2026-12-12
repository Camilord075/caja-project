import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { almacenMemoria } from '../pruebas/servidorFalso';
import { CLAVE_TEMA } from '../lib/tema';
import { TemaProvider } from '../lib/TemaProvider';
import { SelectorTema, SelectorTemaCompacto } from './SelectorTema';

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

describe('SelectorTemaCompacto (barra del celular, NFR-14.3 [CAMBIO tras la fase 14])', () => {
  function montarCompacto(almacen = almacenMemoria()) {
    render(
      <TemaProvider almacen={almacen}>
        <SelectorTemaCompacto />
        <button type="button">afuera</button>
      </TemaProvider>,
    );
    return { almacen, boton: () => screen.getByRole('button', { name: /^Tema:/ }) };
  }

  it('un solo botón de 44 px con el tema elegido en su nombre; el menú empieza cerrado', () => {
    const { boton } = montarCompacto();
    expect(boton()).toHaveAccessibleName('Tema: Sistema');
    expect(boton()).toHaveAttribute('title', 'Sistema (ahora claro)');
    expect(boton()).toHaveAttribute('aria-haspopup', 'menu');
    expect(boton()).toHaveAttribute('aria-expanded', 'false');
    expect(boton().className).toMatch(/h-11/);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
  });

  it('abre las tres opciones con la elegida marcada y el foco en ella', async () => {
    const { boton } = montarCompacto();
    await userEvent.click(boton());
    expect(boton()).toHaveAttribute('aria-expanded', 'true');
    const menu = screen.getByRole('menu', { name: 'Tema' });
    const opciones = within(menu).getAllByRole('menuitemradio');
    expect(opciones.map((o) => o.textContent)).toEqual(['Sistemaahora claro', 'Claro', 'Oscuro']);
    expect(within(menu).getByRole('menuitemradio', { name: /Sistema/ })).toHaveAttribute('aria-checked', 'true');
    expect(within(menu).getByRole('menuitemradio', { name: /Sistema/ })).toHaveFocus();
  });

  it('elegir aplica el tema, lo guarda, cierra y devuelve el foco', async () => {
    const { almacen, boton } = montarCompacto();
    await userEvent.click(boton());
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Oscuro' }));
    expect(document.documentElement.dataset.tema).toBe('oscuro');
    expect(almacen.leer(CLAVE_TEMA)).toBe('oscuro');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(boton()).toHaveAccessibleName('Tema: Oscuro');
    expect(boton()).toHaveFocus();
  });

  it('con teclado: flechas mueven el foco, Enter elige', async () => {
    const { boton } = montarCompacto();
    boton().focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitemradio', { name: 'Claro' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(screen.getByRole('menuitemradio', { name: /Sistema/ })).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('menuitemradio', { name: 'Oscuro' })).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}{Enter}');
    expect(document.documentElement.dataset.tema).toBe('claro');
    expect(boton()).toHaveAccessibleName('Tema: Claro');
  });

  it('Esc y tocar fuera cierran sin cambiar el tema', async () => {
    const { boton } = montarCompacto();
    await userEvent.click(boton());
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(boton()).toHaveFocus();
    await userEvent.click(boton());
    await userEvent.click(screen.getByRole('button', { name: 'afuera' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(boton()).toHaveAccessibleName('Tema: Sistema');
  });
});
