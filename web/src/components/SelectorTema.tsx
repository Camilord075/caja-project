import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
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

function Icono({ p, className = 'size-[1.125rem]' }: { p: Preferencia; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      {OPCIONES[p].icono}
    </svg>
  );
}

/**
 * Selector de tema para la barra del celular (NFR-14.3 [CAMBIO tras la fase 14], design.md §17.4):
 * un solo botón con el ícono del tema elegido que abre un menú con Sistema, Claro y Oscuro.
 * Va agrupado con la campana; por eso no lleva borde propio.
 */
export function SelectorTemaCompacto({ className = '' }: { className?: string }) {
  const { preferencia, tema, elegir } = useTema();
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const contenedor = useRef<HTMLDivElement>(null);
  const opciones = useRef<(HTMLButtonElement | null)[]>([]);
  const idMenu = useId();
  const nombre = OPCIONES[preferencia].texto;

  function cerrar(devolverFoco = true) {
    setAbierto(false);
    if (devolverFoco) boton.current?.focus();
  }

  // Al abrir, el foco va a la opción elegida; tocar fuera cierra.
  useEffect(() => {
    if (!abierto) return;
    opciones.current[PREFERENCIAS.indexOf(preferencia)]?.focus();
    function alTocar(e: PointerEvent) {
      if (!contenedor.current?.contains(e.target as Node)) setAbierto(false);
    }
    document.addEventListener('pointerdown', alTocar);
    return () => document.removeEventListener('pointerdown', alTocar);
    // Solo al abrir: elegir cierra el menú.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto]);

  function teclaMenu(e: KeyboardEvent, indice: number) {
    const n = PREFERENCIAS.length;
    const destino =
      e.key === 'ArrowDown' ? (indice + 1) % n : e.key === 'ArrowUp' ? (indice - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null;
    if (destino !== null) {
      e.preventDefault();
      opciones.current[destino]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cerrar();
    } else if (e.key === 'Tab') {
      cerrar(false);
    }
  }

  return (
    <div ref={contenedor} className={`relative ${className}`}>
      <button
        ref={boton}
        type="button"
        aria-label={`Tema: ${nombre}`}
        title={preferencia === 'sistema' ? `${nombre} (ahora ${tema})` : nombre}
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-controls={abierto ? idMenu : undefined}
        onClick={() => setAbierto((a) => !a)}
        className="inline-flex h-11 min-w-11 items-center justify-center gap-0.5 rounded-md px-2 text-marca-oscura transition-colors hover:bg-superficie-3"
      >
        <Icono p={preferencia} />
        <svg aria-hidden="true" viewBox="0 0 16 16" className={`size-3 text-texto-tenue transition-transform ${abierto ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      {abierto && (
        <div
          id={idMenu}
          role="menu"
          aria-label="Tema"
          className="absolute top-full right-0 z-50 mt-2 flex w-48 flex-col gap-0.5 rounded-lg border border-linea bg-superficie p-1 shadow-xl"
        >
          {PREFERENCIAS.map((p, i) => {
            const activa = preferencia === p;
            return (
              <button
                key={p}
                ref={(b) => {
                  opciones.current[i] = b;
                }}
                type="button"
                role="menuitemradio"
                aria-checked={activa}
                tabIndex={-1}
                onClick={() => {
                  elegir(p);
                  cerrar();
                }}
                onKeyDown={(e) => teclaMenu(e, i)}
                className={`flex min-h-11 items-center gap-3 rounded-md px-3 text-left text-sm ${
                  activa ? 'bg-marca-suave font-medium text-marca-oscura' : 'text-texto hover:bg-superficie-2'
                }`}
              >
                <Icono p={p} />
                <span className="flex flex-col">
                  {OPCIONES[p].texto}
                  {p === 'sistema' && <span className="text-xs text-texto-tenue">ahora {tema}</span>}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
