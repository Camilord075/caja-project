import { useId, type SelectHTMLAttributes } from 'react';
import { claseEntrada } from './Campo';

export interface Opcion {
  valor: string;
  texto: string;
}

export interface SelectorProps extends SelectHTMLAttributes<HTMLSelectElement> {
  etiqueta: string;
  opciones: readonly Opcion[];
  error?: string | null;
}

export function Selector({ etiqueta, opciones, error, id, ...resto }: SelectorProps) {
  const generado = useId();
  const idCampo = id ?? generado;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={idCampo} className="text-sm font-medium text-texto-suave">
        {etiqueta}
      </label>
      <select
        id={idCampo}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${idCampo}-error` : undefined}
        className={claseEntrada}
        {...resto}
      >
        {opciones.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.texto}
          </option>
        ))}
      </select>
      {error && (
        <p id={`${idCampo}-error`} className="text-sm font-medium text-peligro">
          {error}
        </p>
      )}
    </div>
  );
}
