/**
 * Tema claro y oscuro (NFR-14, design.md §17.3).
 * La preferencia vive en el dispositivo; "sistema" sigue a prefers-color-scheme.
 * public/tema.js repite esta lógica para aplicarla antes de pintar (la CSP no permite scripts en línea);
 * src/lib/tema.test.tsx comprueba que den lo mismo.
 */
import type { Almacen } from './almacenamiento';

export type Preferencia = 'sistema' | 'claro' | 'oscuro';
export type Tema = 'claro' | 'oscuro';

export const CLAVE_TEMA = 'caja:tema';
export const CONSULTA_OSCURO = '(prefers-color-scheme: dark)';
export const PREFERENCIAS: readonly Preferencia[] = ['sistema', 'claro', 'oscuro'];

/** Color de la barra del sistema: el `--color-fondo` de cada tema en index.css. */
export const COLOR_BARRA: Record<Tema, string> = { oscuro: '#0b0c0e', claro: '#f6f5fa' };

export function leerPreferencia(almacen: Almacen): Preferencia {
  try {
    const valor = almacen.leer(CLAVE_TEMA);
    return valor === 'claro' || valor === 'oscuro' || valor === 'sistema' ? valor : 'sistema';
  } catch {
    return 'sistema';
  }
}

export function resolverTema(preferencia: Preferencia, prefiereOscuro: boolean): Tema {
  if (preferencia === 'sistema') return prefiereOscuro ? 'oscuro' : 'claro';
  return preferencia;
}

export function aplicarTema(tema: Tema): void {
  document.documentElement.dataset.tema = tema;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', COLOR_BARRA[tema]);
}
