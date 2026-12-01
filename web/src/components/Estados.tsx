import type { ReactNode } from 'react';

/** Indicador de carga anunciado a lectores de pantalla. */
export function Cargando({ texto = 'Cargando…' }: { texto?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 p-6 text-texto-suave">
      <span aria-hidden="true" className="size-5 animate-spin rounded-full border-2 border-marca-oscura border-t-transparent" />
      {texto}
    </div>
  );
}

export function Vacio({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-linea p-6 text-center text-texto-suave">{children}</p>;
}

type Tono = 'neutro' | 'exito' | 'alerta' | 'peligro' | 'marca';
const TONOS: Record<Tono, string> = {
  neutro: 'bg-superficie-3 text-texto-suave border-linea',
  exito: 'bg-exito-suave text-exito border-exito',
  alerta: 'bg-alerta-suave text-alerta border-alerta',
  peligro: 'bg-peligro-suave text-peligro border-peligro',
  marca: 'bg-marca-suave text-marca-oscura border-marca',
};

/** Etiqueta de estado: siempre con texto, no solo color (REP-03.3). */
export function Insignia({ tono = 'neutro', children }: { tono?: Tono; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${TONOS[tono]}`}>{children}</span>;
}

