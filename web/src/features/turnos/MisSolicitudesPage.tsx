import { useQuery } from '@tanstack/react-query';
import { formatoCOP } from '@caja/shared/cop';
import type { Movimiento, Venta } from '@caja/shared/tipos';
import { ErrorCarga } from '../../components/ErrorCarga';
import { Cargando, Insignia, Vacio } from '../../components/Estados';
import { mensajeDeError } from '../../lib/api';
import { formatoFechaHora } from '../../lib/fechas';
import { useSesion } from '../auth/useSesion';

interface MisSolicitudes {
  anulaciones: Venta[];
  egresos: Movimiento[];
}

/** Estado de la solicitud de anulación según el estado de la venta. */
function estadoAnulacion(v: Venta) {
  if (v.estado === 'anulacion_solicitada') return <Insignia tono="alerta">Pendiente</Insignia>;
  if (v.estado === 'anulada') return <Insignia tono="exito">Aprobada</Insignia>;
  return <Insignia tono="peligro">Rechazada</Insignia>;
}

const ESTADO_EGRESO = {
  pendiente: <Insignia tono="alerta">Pendiente</Insignia>,
  aprobado: <Insignia tono="exito">Aprobado</Insignia>,
  rechazado: <Insignia tono="peligro">Rechazado</Insignia>,
};

/** El cajero ve el estado de sus solicitudes, también de turnos ya cerrados (REP-05.2). */
export function MisSolicitudesPage() {
  const { cliente } = useSesion();
  const consulta = useQuery({ queryKey: ['mis-solicitudes'], queryFn: () => cliente.pedir<MisSolicitudes>('GET', '/mis-solicitudes') });

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Mis solicitudes</h1>
      {consulta.isPending ? (
        <Cargando />
      ) : consulta.isError ? (
        <ErrorCarga mensaje={mensajeDeError(consulta.error)} alReintentar={() => void consulta.refetch()} />
      ) : consulta.data.anulaciones.length + consulta.data.egresos.length === 0 ? (
        <Vacio>No tienes solicitudes en los últimos 30 días.</Vacio>
      ) : (
        <>
          <h2 className="text-lg font-semibold">Anulaciones</h2>
          {consulta.data.anulaciones.length === 0 ? (
            <Vacio>Sin solicitudes de anulación.</Vacio>
          ) : (
            <ul aria-label="Solicitudes de anulación" className="flex flex-col gap-2">
              {consulta.data.anulaciones.map((v) => (
                <li key={v.id} className="flex flex-col gap-1 rounded-xl border border-linea bg-superficie p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">Venta #{v.numero}</span>
                    {estadoAnulacion(v)}
                  </div>
                  <p className="text-sm text-texto-suave">
                    {formatoCOP(v.total)} · {v.solicitada_en ? formatoFechaHora(v.solicitada_en) : ''}
                  </p>
                  {v.motivo_solicitud && <p className="text-sm">Motivo: {v.motivo_solicitud}</p>}
                  {v.motivo_rechazo && <p className="text-sm text-peligro">Motivo del rechazo: {v.motivo_rechazo}</p>}
                </li>
              ))}
            </ul>
          )}

          <h2 className="text-lg font-semibold">Egresos</h2>
          {consulta.data.egresos.length === 0 ? (
            <Vacio>Sin egresos registrados.</Vacio>
          ) : (
            <ul aria-label="Egresos registrados" className="flex flex-col gap-2">
              {consulta.data.egresos.map((m) => (
                <li key={m.id} className="flex flex-col gap-1 rounded-xl border border-linea bg-superficie p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{m.concepto}</span>
                    {ESTADO_EGRESO[m.estado]}
                  </div>
                  <p className="text-sm text-texto-suave">
                    {formatoCOP(m.monto)} · {formatoFechaHora(m.creado_en)}
                  </p>
                  {m.motivo_rechazo && <p className="text-sm text-peligro">Motivo del rechazo: {m.motivo_rechazo}</p>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
