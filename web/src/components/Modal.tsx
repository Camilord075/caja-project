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
  /** 'centro' (por defecto): ventana centrada, pantalla completa en móvil. 'hoja': sube desde abajo. */
  variante?: 'centro' | 'hoja';
  /** Acciones extra en el encabezado, junto al botón Cerrar. */
  acciones?: ReactNode;
}

/**
 * Diálogo accesible (NFR-05.3): atrapa el foco, cierra con Esc y devuelve el foco al disparador.
 * En móvil ocupa toda la pantalla; desde 640 px es una ventana centrada.
 */
export function Modal({ abierto, titulo, alCerrar, children, pie, variante = 'centro', acciones }: ModalProps) {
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
    <div
      className={`fixed inset-0 z-50 flex justify-center bg-black/60 backdrop-blur-sm ${variante === 'hoja' ? 'items-end' : 'items-stretch sm:items-center sm:p-4'}`}
      onMouseDown={(e) => {
        if (variante === 'hoja' && e.target === e.currentTarget) alCerrar();
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        className={
          variante === 'hoja'
            ? 'flex max-h-[85dvh] w-full flex-col rounded-t-2xl border-t border-linea bg-superficie pb-[env(safe-area-inset-bottom)]'
            : 'flex w-full flex-col bg-superficie sm:max-h-[90dvh] sm:max-w-lg sm:rounded-2xl sm:border sm:border-linea'
        }
      >
        <div className="flex items-center justify-between gap-2 border-b border-linea px-4 py-2">
          <h2 id={idTitulo} className="text-lg font-semibold">
            {titulo}
          </h2>
          <div className="flex items-center gap-1">
            {acciones}
            <button
            type="button"
            onClick={alCerrar}
            aria-label="Cerrar"
            className="inline-flex size-11 items-center justify-center rounded-md text-2xl text-texto-suave hover:bg-superficie-2 hover:text-texto"
          >
              <span aria-hidden="true">×</span>
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4">{children}</div>
        {pie && <div className="flex flex-wrap justify-end gap-2 border-t border-linea p-4">{pie}</div>}
      </div>
    </div>,
    document.body,
  );
}
