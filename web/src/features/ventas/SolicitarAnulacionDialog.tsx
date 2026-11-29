import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { esquemaMotivo } from '@caja/shared/esquemas';
import type { Venta } from '@caja/shared/tipos';
import { useAvisos } from '../../components/Avisos';
import { Boton } from '../../components/Boton';
import { Campo } from '../../components/Campo';
import { Modal } from '../../components/Modal';
import { mensajeDeError } from '../../lib/api';
import { validarFormulario } from '../../lib/formularios';
import { useSesion } from '../auth/useSesion';

/** Solicitud de anulación con motivo obligatorio (ANUL-02.1). */
export function SolicitarAnulacionDialog({ venta, alCerrar }: { venta: Pick<Venta, 'id' | 'numero'>; alCerrar: () => void }) {
  const { cliente } = useSesion();
  const qc = useQueryClient();
  const { mostrar } = useAvisos();
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [general, setGeneral] = useState<string | null>(null);

  const enviar = useMutation({
    mutationFn: (m: string) => cliente.pedir<Venta>('POST', `/ventas/${venta.id}/solicitar-anulacion`, { cuerpo: { motivo: m } }),
    onSuccess: () => {
      for (const clave of [['mi-turno'], ['resumen-turno'], ['mis-solicitudes'], ['pendientes']]) void qc.invalidateQueries({ queryKey: clave });
      mostrar('exito', 'Solicitud enviada. Un administrador la revisará.');
      alCerrar();
    },
    onError: (e) => setGeneral(mensajeDeError(e)),
  });

  function alEnviar(e: FormEvent) {
    e.preventDefault();
    setGeneral(null);
    const r = validarFormulario(esquemaMotivo, { motivo });
    if ('errores' in r) return setError(r.errores.motivo ?? null);
    setError(null);
    enviar.mutate(r.datos.motivo);
  }

  const titulo = `Solicitar anulación de la venta #${venta.numero}`;
  return (
    <Modal
      abierto
      titulo={titulo}
      alCerrar={alCerrar}
      pie={
        <>
          <Boton variante="secundario" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" form="form-anulacion" cargando={enviar.isPending}>
            Enviar solicitud
          </Boton>
        </>
      }
    >
      {general && (
        <p role="alert" className="mb-4 rounded-lg border-l-4 border-peligro bg-peligro-suave px-4 py-3 font-medium text-peligro">
          {general}
        </p>
      )}
      <form id="form-anulacion" onSubmit={alEnviar} noValidate className="flex flex-col gap-3">
        <p className="text-texto-suave">Se anula la venta completa. Un administrador debe aprobarla.</p>
        <Campo etiqueta="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} error={error} maxLength={200} data-autofocus="" />
      </form>
    </Modal>
  );
}
