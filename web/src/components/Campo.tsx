import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';

export interface CampoProps extends InputHTMLAttributes<HTMLInputElement> {
  etiqueta: string;
  error?: string | null;
  ayuda?: ReactNode;
  /** La etiqueta solo la leen los lectores de pantalla (p. ej., filas bajo un encabezado visible). */
  etiquetaOculta?: boolean;
}

export const claseEntrada =
  'min-h-11 w-full rounded-md border border-linea bg-superficie-2 px-3 py-2 text-base text-texto transition-colors duration-150 hover:border-borde focus:border-foco focus:outline-none aria-[invalid=true]:border-peligro';

/** Campo de texto con etiqueta visible y error anunciado (NFR-05.2). */
export const Campo = forwardRef<HTMLInputElement, CampoProps>(function Campo({ etiqueta, error, ayuda, etiquetaOculta = false, id, className = '', ...resto }, ref) {
  const generado = useId();
  const idCampo = id ?? generado;
  const idAyuda = `${idCampo}-ayuda`;
  const idError = `${idCampo}-error`;
  const descripcion = [error ? idError : null, ayuda ? idAyuda : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={idCampo} className={etiquetaOculta ? 'sr-only' : 'text-sm font-medium text-texto-suave'}>
        {etiqueta}
      </label>
      <input
        ref={ref}
        id={idCampo}
        aria-invalid={error ? true : undefined}
        aria-describedby={descripcion}
        className={`${claseEntrada} ${className}`}
        {...resto}
      />
      {ayuda && (
        <p id={idAyuda} className="text-sm text-texto-suave">
          {ayuda}
        </p>
      )}
      {error && (
        <p id={idError} className="text-sm font-medium text-peligro">
          {error}
        </p>
      )}
    </div>
  );
});
