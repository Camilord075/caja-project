import { useCobroEnCurso } from '../lib/cobroEnCurso';
import { Boton } from './Boton';

/**
 * Aviso de nueva versión (NFR-02.3). Se oculta mientras hay un cobro abierto, para no recargar la app
 * a mitad de una venta; reaparece al cerrarse el cobro.
 */
export function AvisoActualizacion({ necesitaActualizar, alActualizar }: { necesitaActualizar: boolean; alActualizar: () => void }) {
  const cobro = useCobroEnCurso();
  if (!necesitaActualizar || cobro) return null;
  return (
    <div role="status" className="fixed inset-x-0 top-0 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-b-xl border border-t-0 border-marca/40 bg-superficie-2 px-4 py-3 text-texto shadow-lg shadow-black/15 dark:shadow-black/40">
      <span className="font-medium">Hay una nueva versión de la app.</span>
      <Boton variante="primario" onClick={alActualizar}>
        Actualizar
      </Boton>
    </div>
  );
}
