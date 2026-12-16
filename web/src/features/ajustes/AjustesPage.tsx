import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId } from 'react';
import { useAvisos } from '../../components/Avisos';
import { ErrorCarga } from '../../components/ErrorCarga';
import { Cargando } from '../../components/Estados';
import { mensajeDeError } from '../../lib/api';
import { useSesion } from '../auth/useSesion';
import { apiAjustes, clavesAjustes, useAjustes } from './api';

/** Ajustes globales que solo cambia el superadmin (VENTA-09.1..3, design.md §20.5). */
export function AjustesPage() {
  const { cliente } = useSesion();
  const qc = useQueryClient();
  const { mostrar } = useAvisos();
  const consulta = useAjustes();
  const idNombre = useId();
  const idAyuda = useId();

  const guardar = useMutation({
    mutationFn: (permitir_aumento: boolean) => apiAjustes.guardar(cliente, { permitir_aumento }),
    onSuccess: (datos) => {
      qc.setQueryData(clavesAjustes.vigentes, datos);
      void qc.invalidateQueries({ queryKey: clavesAjustes.vigentes });
      mostrar('exito', 'Ajuste guardado.');
    },
    onError: (e) => mostrar('error', mensajeDeError(e)),
  });

  const activo = consulta.data?.permitir_aumento === true;

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Ajustes</h1>
      {consulta.isPending ? (
        <Cargando />
      ) : consulta.isError ? (
        <ErrorCarga mensaje={mensajeDeError(consulta.error)} alReintentar={() => void consulta.refetch()} />
      ) : (
        <div className="flex max-w-2xl items-start justify-between gap-4 rounded-xl border border-linea bg-superficie-2 p-4">
          <div className="flex flex-col gap-1">
            <p id={idNombre} className="font-medium">
              Permitir cobrar por encima del precio establecido
            </p>
            <p id={idAyuda} className="text-sm text-texto-suave">
              Mientras esté prendido, cualquier usuario puede cobrar un producto hasta por el doble de su precio desde el botón Precio. Queda en
              auditoría.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={activo}
            aria-labelledby={idNombre}
            aria-describedby={idAyuda}
            disabled={guardar.isPending}
            onClick={() => guardar.mutate(!activo)}
            className={`relative mt-0.5 inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors disabled:opacity-60 ${
              activo ? 'border-marca-oscura bg-marca' : 'border-linea bg-superficie-3'
            }`}
          >
            <span className={`inline-block size-5 rounded-full bg-white shadow transition-transform ${activo ? 'translate-x-6' : 'translate-x-1'}`} />
          </button>
        </div>
      )}
    </section>
  );
}
