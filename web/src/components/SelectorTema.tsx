import { useRef, type KeyboardEvent, type ReactNode } from 'react';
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
 * Selector de tema arriba a la derecha (NFR-14.3, design.md §17.4): radiogroup solo con íconos
 * (monitor = Sistema, sol = Claro, luna = Oscuro), con nombre accesible y descripción emergente.
 * Solo la opción activa entra en el orden de tabulación; las flechas mueven la selección.
 */
export function SelectorTema({ className = '' }: { className?: string }) {
  const { preferencia, tema, elegir } = useTema();
  const botones = useRef<(HTMLButtonElement | null)[]>([]);

  function mover(e: KeyboardEvent, indice: number) {
    const paso = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!paso) return;
    e.preventDefault();
    const siguiente = (indice + paso + PREFERENCIAS.length) % PREFERENCIAS.length;
    elegir(PREFERENCIAS[siguiente]!);
    botones.current[siguiente]?.focus();
  }

  return (
    <div role="radiogroup" aria-label="Tema" className={`flex shrink-0 items-center rounded-lg border border-linea bg-superficie-2 ${className}`}>
      {PREFERENCIAS.map((p, i) => {
        const activa = preferencia === p;
        const nombre = OPCIONES[p].texto;
        return (
          <button
            key={p}
            ref={(b) => {
              botones.current[i] = b;
            }}
            type="button"
            role="radio"
            aria-checked={activa}
            aria-label={nombre}
            title={p === 'sistema' ? `${nombre} (ahora ${tema})` : nombre}
            tabIndex={activa ? 0 : -1}
            onClick={() => elegir(p)}
            onKeyDown={(e) => mover(e, i)}
            className={`inline-flex size-11 items-center justify-center rounded-md transition-colors ${
              activa ? 'bg-marca-suave text-marca-oscura' : 'text-texto-tenue hover:bg-superficie-3 hover:text-texto'
            }`}
          >
            <svg aria-hidden="true" viewBox="0 0 16 16" className="size-[1.125rem]" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
              {OPCIONES[p].icono}
            </svg>
          </button>
        );
      })}
    </div>
  );
}
