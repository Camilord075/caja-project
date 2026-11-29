import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const ENFOCABLES = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface ModalProps {
  abierto: boolean;
  titulo: string;
  alCerrar: () => void;
  children: ReactNode;
  /** Pie fijo (botones de acción). */
  pie?: ReactNode;
}

/**
 * Diálogo accesible (NFR-05.3): atrapa el foco, cierra con Esc y devuelve el foco al disparador.
 * En móvil ocupa toda la pantalla; desde 640 px es una ventana centrada.
 */
export function Modal({ abierto, titulo, alCerrar, children, pie }: ModalProps) {
  const idTitulo = useId();
  const ref = useRef<HTMLDivElement>(null);
  const alCerrarRef = useRef(alCerrar);
  useLayoutEffect(() => {
    alCerrarRef.current = alCerrar;
  });

  useEffect(() => {
    if (!abierto) return;
    const anterior = document.activeElement as HTMLElement | null;
    const nodo = ref.current;
    // Foco inicial: el elemento marcado con data-autofocus o, si no hay, el primero enfocable.
    (nodo?.querySelector<HTMLElement>('[data-autofocus]') ?? nodo?.querySelector<HTMLElement>(ENFOCABLES))?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function alTeclear(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        alCerrarRef.current();
        return;
      }
      if (e.key !== 'Tab' || !nodo) return;
      const enfocables = [...nodo.querySelectorAll<HTMLElement>(ENFOCABLES)];
      const primero = enfocables[0];
      const ultimo = enfocables[enfocables.length - 1];
      if (!primero || !ultimo) return;
      if (e.shiftKey && document.activeElement === primero) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primero.focus();
      }
    }

    document.addEventListener('keydown', alTeclear);
    return () => {
      document.removeEventListener('keydown', alTeclear);
      document.body.style.overflow = overflow;
      anterior?.focus();
    };
  }, [abierto]);

  if (!abierto) return null;

  return createPortal(
    <div className="fixed inset-0 z-40 flex items-stretch justify-center bg-black/50 sm:items-center sm:p-4">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        className="flex w-full flex-col bg-superficie shadow-xl sm:max-h-[90dvh] sm:max-w-lg sm:rounded-xl"
      >
        <div className="flex items-center justify-between gap-2 border-b border-borde/30 px-4 py-2">
          <h2 id={idTitulo} className="text-lg font-bold">
            {titulo}
          </h2>
          <button
            type="button"
            onClick={alCerrar}
            aria-label="Cerrar"
            className="inline-flex size-11 items-center justify-center rounded-lg text-2xl text-texto-suave hover:bg-fondo"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4">{children}</div>
        {pie && <div className="flex flex-wrap justify-end gap-2 border-t border-borde/30 p-4">{pie}</div>}
      </div>
    </div>,
    document.body,
  );
}
