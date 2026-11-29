import type { ButtonHTMLAttributes } from 'react';

type Variante = 'primario' | 'secundario' | 'peligro' | 'fantasma';

const ESTILOS: Record<Variante, string> = {
  primario: 'bg-marca text-white hover:bg-marca-oscura',
  secundario: 'border border-borde bg-superficie text-texto hover:bg-fondo',
  peligro: 'bg-peligro text-white hover:opacity-90',
  fantasma: 'text-marca-oscura hover:bg-marca-suave',
};

export interface BotonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: Variante;
  cargando?: boolean;
  ancho?: boolean;
}

/** Botón con área táctil mínima de 44 px (VENTA-01.4). */
export function Boton({ variante = 'primario', cargando = false, ancho = false, className = '', disabled, children, type = 'button', ...resto }: BotonProps) {
  return (
    <button
      type={type}
      disabled={disabled || cargando}
      aria-busy={cargando || undefined}
      className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg px-4 py-2 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${ESTILOS[variante]} ${ancho ? 'w-full' : ''} ${className}`}
      {...resto}
    >
      {cargando && <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />}
      {children}
    </button>
  );
}
