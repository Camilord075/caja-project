import type { ReactNode } from 'react';
import { Boton } from './Boton';
import { Modal } from './Modal';

export interface ConfirmarProps {
  abierto: boolean;
  titulo: string;
  children: ReactNode;
  textoConfirmar?: string;
  peligro?: boolean;
  cargando?: boolean;
  alConfirmar: () => void;
  alCancelar: () => void;
}

export function Confirmar({ abierto, titulo, children, textoConfirmar = 'Confirmar', peligro, cargando, alConfirmar, alCancelar }: ConfirmarProps) {
  return (
    <Modal
      abierto={abierto}
      titulo={titulo}
      alCerrar={alCancelar}
      pie={
        <>
          <Boton variante="secundario" onClick={alCancelar} disabled={cargando}>
            Cancelar
          </Boton>
          <Boton variante={peligro ? 'peligro' : 'primario'} onClick={alConfirmar} cargando={cargando}>
            {textoConfirmar}
          </Boton>
        </>
      }
    >
      <div className="text-base">{children}</div>
    </Modal>
  );
}
