import type { ButtonHTMLAttributes } from 'react';

type Variante = 'primario' | 'secundario' | 'peligro' | 'fantasma';

const ESTILOS: Record<Variante, string> = {
  primario: 'bg-marca text-sobre-marca hover:bg-marca-oscura',
  secundario: 'border border-linea bg-superficie-2 text-texto hover:border-borde hover:bg-superficie-3',
  peligro: 'bg-peligro text-sobre-peligro hover:brightness-110',
  fantasma: 'text-marca-oscura hover:bg-superficie-2',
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
      className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md px-4 py-2 font-medium transition-[background-color,border-color,transform,filter] duration-150 ease-out active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100 ${ESTILOS[variante]} ${ancho ? 'w-full' : ''} ${className}`}
      {...resto}
    >
      {cargando && <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />}
      {children}
    </button>
  );
}
