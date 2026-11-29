import { forwardRef } from 'react';
import { Campo, type CampoProps } from './Campo';

const miles = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });

export interface CampoMontoProps extends Omit<CampoProps, 'value' | 'onChange' | 'type'> {
  valor: number | null;
  alCambiar: (valor: number | null) => void;
}

/**
 * Monto en pesos: teclado numérico en móvil, separadores de miles al escribir
 * y valor entero hacia afuera (NFR-05.4). Solo acepta dígitos.
 */
export const CampoMonto = forwardRef<HTMLInputElement, CampoMontoProps>(function CampoMonto({ valor, alCambiar, ...resto }, ref) {
  return (
    <Campo
      ref={ref}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={valor === null ? '' : miles.format(valor)}
      onChange={(e) => {
        const digitos = e.target.value.replace(/\D/g, '').slice(0, 15);
        alCambiar(digitos === '' ? null : Number(digitos));
      }}
      {...resto}
    />
  );
});
