import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { formatoCOP } from '@caja/shared/cop';
import { esquemaMotivo } from '@caja/shared/esquemas';
import { useAvisos } from '../../components/Avisos';
import { Boton } from '../../components/Boton';
import { Campo } from '../../components/Campo';
import { ErrorCarga } from '../../components/ErrorCarga';
import { Cargando, Insignia, Vacio } from '../../components/Estados';
import { Modal } from '../../components/Modal';
import { ErrorApi, mensajeDeError } from '../../lib/api';
import { formatoFechaHora } from '../../lib/fechas';
import { validarFormulario } from '../../lib/formularios';
import { useSesion } from '../auth/useSesion';
import { VerRecibo } from '../movimientos/VerRecibo';
import { DetalleVenta } from '../ventas/DetalleVenta';
import { apiPendientes, clavesPendientes, type Pendiente } from './api';

const METODO = { efectivo: 'Efectivo', transferencia: 'Transferencia', datafono: 'Datáfono' } as const;

/** Bandeja de pendientes: egresos y anulaciones del más antiguo al más reciente (REP-01). */
export function PendientesPage() {
  const { cliente } = useSesion();
  const qc = useQueryClient();
  const { mostrar } = useAvisos();
  const consulta = useQuery({ queryKey: clavesPendientes.lista, queryFn: () => apiPendientes.lista(cliente) });
  const [rechazando, setRechazando] = useState<Pendiente | null>(null);
  const [viendo, setViendo] = useState<Pendiente | null>(null);

  const resolver = useMutation({
    mutationFn: ({ p, aprobar, motivo }: { p: Pendiente; aprobar: boolean; motivo?: string }) => apiPendientes.resolver(cliente, p, aprobar, motivo),
    onSuccess: (_r, { p, aprobar }) => {
      // REP-01.3: se quita de la lista sin recargar.
      qc.setQueryData<Pendiente[]>(clavesPendientes.lista, (l) => l?.filter((x) => x.id !== p.id));
      void qc.invalidateQueries({ queryKey: clavesPendientes.contador });
      void qc.invalidateQueries({ queryKey: ['turnos'] });
      setRechazando(null);
      mostrar('exito', `${p.tipo === 'egreso' ? 'Egreso' : 'Anulación'} ${aprobar ? 'aprobad' : 'rechazad'}${p.tipo === 'egreso' ? 'o' : 'a'}.`);
    },
    onError: (e) => {
      mostrar('error', mensajeDeError(e));
      if (e instanceof ErrorApi && e.codigo === 'YA_REVISADO') {
        setRechazando(null);
        void qc.invalidateQueries({ queryKey: ['pendientes'] });
      }
    },
  });

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Pendientes</h1>
      {consulta.isPending ? (
        <Cargando />
      ) : consulta.isError ? (
        <ErrorCarga mensaje={mensajeDeError(consulta.error)} alReintentar={() => void consulta.refetch()} />
      ) : consulta.data.length === 0 ? (
        <Vacio>No hay pendientes por revisar.</Vacio>
      ) : (
        <ul className="flex flex-col gap-3">
          {consulta.data.map((p) => (
            <li key={`${p.tipo}-${p.id}`} className="flex flex-col gap-2 rounded-xl border border-linea bg-superficie p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{p.tipo === 'egreso' ? 'Egreso' : `Anulación · Venta #${p.numero_venta}`}</span>
                <span className="cifra text-lg font-semibold">{formatoCOP(p.monto)}</span>
              </div>
              <p>{p.texto}</p>
              <div className="flex flex-wrap items-center gap-2 text-sm text-texto-suave">
                <span>
                  {p.usuario_nombre} · {formatoFechaHora(p.creado_en)}
                  {p.metodo ? ` · ${METODO[p.metodo]}` : ''}
                </span>
                {p.turno_estado === 'abierto' ? (
                  <Insignia tono="marca">Turno abierto</Insignia>
                ) : (
                  <Insignia tono="alerta">Turno cerrado, pendiente de revisión</Insignia>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Boton cargando={resolver.isPending && resolver.variables?.p.id === p.id && resolver.variables.aprobar} onClick={() => resolver.mutate({ p, aprobar: true })}>
                  Aprobar
                </Boton>
                <Boton variante="secundario" onClick={() => setRechazando(p)}>
                  Rechazar
                </Boton>
                {p.tipo === 'egreso' && p.soporte_path && <VerRecibo movimientoId={p.id} />}
                {p.tipo === 'anulacion' && (
                  <Boton variante="fantasma" onClick={() => setViendo(p)}>
                    Ver venta
                  </Boton>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {rechazando && (
        <DialogoRechazo
          cargando={resolver.isPending}
          alCancelar={() => setRechazando(null)}
          alConfirmar={(motivo) => resolver.mutate({ p: rechazando, aprobar: false, motivo })}
        />
      )}
      {viendo && <DetalleVenta ventaId={viendo.id} numero={viendo.numero_venta ?? 0} mostrarPagos alCerrar={() => setViendo(null)} />}
    </section>
  );
}

function DialogoRechazo({ cargando, alCancelar, alConfirmar }: { cargando: boolean; alCancelar: () => void; alConfirmar: (motivo: string) => void }) {
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);

  function enviar(e: FormEvent) {
    e.preventDefault();
    const r = validarFormulario(esquemaMotivo, { motivo });
    if ('errores' in r) return setError(r.errores.motivo ?? null);
    alConfirmar(r.datos.motivo);
  }

  return (
    <Modal
      abierto
      titulo="Rechazar solicitud"
      alCerrar={alCancelar}
      pie={
        <>
          <Boton variante="secundario" onClick={alCancelar}>
            Cancelar
          </Boton>
          <Boton type="submit" form="form-rechazo" variante="peligro" cargando={cargando}>
            Rechazar
          </Boton>
        </>
      }
    >
      <form id="form-rechazo" onSubmit={enviar} noValidate>
        <Campo etiqueta="Motivo del rechazo" value={motivo} onChange={(e) => setMotivo(e.target.value)} error={error} maxLength={200} data-autofocus="" />
      </form>
    </Modal>
  );
}
