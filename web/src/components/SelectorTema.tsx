import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { PREFERENCIAS, type Preferencia } from '../lib/tema';
import { useTema } from '../lib/TemaProvider';

const OPCIONES: Record<Preferencia, { texto: string; icono: ReactNode }> = {
  sistema: {
    texto: 'Sistema',
    icono: (
      <>
        <rect x="2" y="3" width="12" height="8.5" rx="1.5" />
        <path d="M6 14h4M8 11.5V14" />
      </>
    ),
  },
  claro: {
    texto: 'Claro',
    icono: (
      <>
        <circle cx="8" cy="8" r="3" />
        <path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1" />
      </>
    ),
  },
  oscuro: { texto: 'Oscuro', icono: <path d="M13.5 9.5A5.5 5.5 0 0 1 6.5 2.5a5.5 5.5 0 1 0 7 7Z" /> },
};

/**
 * Selector de tema del menú (NFR-14.3, design.md §17.4): radiogroup con "Sistema", "Claro" y "Oscuro".
 * Solo la opción activa entra en el orden de tabulación; las flechas mueven la selección.
 */
export function SelectorTema() {
  const { preferencia, tema, elegir } = useTema();
  const botones = useRef<(HTMLButtonElement | null)[]>([]);
  const idTitulo = useId();

  function mover(e: KeyboardEvent, indice: number) {
    const paso = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!paso) return;
    e.preventDefault();
    const siguiente = (indice + paso + PREFERENCIAS.length) % PREFERENCIAS.length;
    elegir(PREFERENCIAS[siguiente]!);
    botones.current[siguiente]?.focus();
  }

  return (
    <div className="flex flex-col gap-1.5 px-3 py-2">
      <p id={idTitulo} className="text-xs font-medium text-texto-tenue">
        Tema
      </p>
      <div role="radiogroup" aria-labelledby={idTitulo} className="grid grid-cols-3 gap-1 rounded-lg border border-linea bg-superficie-2 p-1">
        {PREFERENCIAS.map((p, i) => {
          const activa = preferencia === p;
          return (
            <button
              key={p}
              ref={(b) => {
                botones.current[i] = b;
              }}
              type="button"
              role="radio"
              aria-checked={activa}
              tabIndex={activa ? 0 : -1}
              onClick={() => elegir(p)}
              onKeyDown={(e) => mover(e, i)}
              className={`flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-md text-xs font-medium transition-colors ${
                activa ? 'bg-marca-suave text-marca-oscura' : 'text-texto-suave hover:bg-superficie-3 hover:text-texto'
              }`}
            >
              <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                {OPCIONES[p].icono}
              </svg>
              {OPCIONES[p].texto}
            </button>
          );
        })}
      </div>
      {preferencia === 'sistema' && (
        <p aria-live="polite" className="text-xs text-texto-tenue">
          Ahora: {tema}
        </p>
      )}
    </div>
  );
}
