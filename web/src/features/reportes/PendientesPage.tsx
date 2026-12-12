import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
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
import { apiNotificaciones, clavesNotificaciones } from '../notificaciones/api';
import { VerRecibo } from '../movimientos/VerRecibo';
import { DetalleVenta } from '../ventas/DetalleVenta';
import { apiPendientes, clavesPendientes, type Pendiente } from './api';

const METODO = { efectivo: 'Efectivo', transferencia: 'Transferencia', datafono: 'Datáfono' } as const;

type Resaltado = { tipo: Pendiente['tipo']; id: string };
const idFila = (r: Resaltado) => `pendiente-${r.tipo}-${r.id}`;

/**
 * Bandeja de pendientes: egresos y anulaciones del más antiguo al más reciente (REP-01).
 * Con `?notificacion=<id>` (toque en una notificación) resalta esa solicitud (NOTIF-04).
 */
export function PendientesPage() {
  const { cliente } = useSesion();
  const qc = useQueryClient();
  const { mostrar } = useAvisos();
  const consulta = useQuery({ queryKey: clavesPendientes.lista, queryFn: () => apiPendientes.lista(cliente) });
  const [rechazando, setRechazando] = useState<Pendiente | null>(null);
  const [viendo, setViendo] = useState<Pendiente | null>(null);
  const [parametros, setParametros] = useSearchParams();
  const idNotificacion = parametros.get('notificacion');
  const procesada = useRef<string | null>(null);
  const [resaltado, setResaltado] = useState<Resaltado | null>(null);
  const enfocado = useRef<string | null>(null);

  // NOTIF-04.1, NOTIF-04.4: se consulta la notificación, se marca leída y sale de la URL (recargar no la repite).
  useEffect(() => {
    if (!idNotificacion || procesada.current === idNotificacion) return;
    procesada.current = idNotificacion;
    setParametros(
      (p) => {
        p.delete('notificacion');
        return p;
      },
      { replace: true },
    );
    void (async () => {
      try {
        const n = await apiNotificaciones.una(cliente, idNotificacion);
        void apiNotificaciones
          .marcarLeidas(cliente, [idNotificacion])
          .then(() => {
            void qc.invalidateQueries({ queryKey: clavesPendientes.contador });
            void qc.invalidateQueries({ queryKey: clavesNotificaciones.todas });
          })
          .catch(() => undefined);
        if (n.resultado) {
          const quien = n.resuelta_por_nombre ? ` por ${n.resuelta_por_nombre}` : '';
          mostrar('info', `Esta solicitud ya fue revisada${quien}: ${n.resultado}.`);
          return;
        }
        const objetivo: Resaltado = n.tipo === 'egreso_pendiente' ? { tipo: 'egreso', id: n.movimiento_id! } : { tipo: 'anulacion', id: n.venta_id! };
        setResaltado(objetivo);
        // Si la bandeja en caché aún no la trae, se refresca una vez.
        const lista = qc.getQueryData<Pendiente[]>(clavesPendientes.lista);
        if (lista && !lista.some((p) => p.tipo === objetivo.tipo && p.id === objetivo.id)) void qc.invalidateQueries({ queryKey: clavesPendientes.lista });
      } catch (e) {
        mostrar('info', e instanceof ErrorApi && e.codigo === 'NO_ENCONTRADO' ? 'La notificación ya no existe.' : mensajeDeError(e));
      }
    })();
  }, [idNotificacion, cliente, qc, mostrar, setParametros]);

  // La fila resaltada se centra en pantalla y recibe el foco, una sola vez.
  useEffect(() => {
    if (!resaltado || !consulta.data) return;
    const id = idFila(resaltado);
    if (enfocado.current === id) return;
    const fila = document.getElementById(id);
    if (!fila) return;
    enfocado.current = id;
    fila.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    fila.focus({ preventScroll: true });
  }, [resaltado, consulta.data]);

  const resolver = useMutation({
    mutationFn: ({ p, aprobar, motivo }: { p: Pendiente; aprobar: boolean; motivo?: string }) => apiPendientes.resolver(cliente, p, aprobar, motivo),
    onSuccess: (_r, { p, aprobar }) => {
      // REP-01.3: se quita de la lista sin recargar.
      qc.setQueryData<Pendiente[]>(clavesPendientes.lista, (l) => l?.filter((x) => x.id !== p.id));
      if (resaltado?.id === p.id) setResaltado(null); // NOTIF-04.6
      void qc.invalidateQueries({ queryKey: clavesNotificaciones.todas });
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
          {consulta.data.map((p) => {
            const destacada = resaltado?.tipo === p.tipo && resaltado.id === p.id;
            const id = idFila({ tipo: p.tipo, id: p.id });
            return (
              <li
                key={`${p.tipo}-${p.id}`}
                id={id}
                tabIndex={destacada ? -1 : undefined}
                aria-describedby={destacada ? `${id}-nueva` : undefined}
                data-resaltada={destacada || undefined}
                className={`flex scroll-mt-24 flex-col gap-2 rounded-xl border bg-superficie p-4 outline-none ${
                  destacada ? 'border-marca ring-2 ring-marca' : 'border-linea'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex flex-wrap items-center gap-2 font-semibold">
                    {p.tipo === 'egreso' ? 'Egreso' : `Anulación · Venta #${p.numero_venta}`}
                    {destacada && (
                      <span id={`${id}-nueva`}>
                        <Insignia tono="marca">Nueva</Insignia>
                      </span>
                    )}
                  </span>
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
            );
          })}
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
