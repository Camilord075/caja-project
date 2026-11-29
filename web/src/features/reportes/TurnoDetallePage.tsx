import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { formatoCOP } from '@caja/shared/cop';
import { esquemaMotivo } from '@caja/shared/esquemas';
import { TAMANO_PAGINA, type Venta } from '@caja/shared/tipos';
import { useAvisos } from '../../components/Avisos';
import { Boton } from '../../components/Boton';
import { Campo } from '../../components/Campo';
import { ErrorCarga } from '../../components/ErrorCarga';
import { Cargando, Vacio } from '../../components/Estados';
import { Modal } from '../../components/Modal';
import { Paginacion } from '../../components/Paginacion';
import { mensajeDeError } from '../../lib/api';
import { formatoHora } from '../../lib/fechas';
import { validarFormulario } from '../../lib/formularios';
import { useSesion } from '../auth/useSesion';
import { FilaMovimiento } from '../movimientos/FilaMovimiento';
import { apiTurnos, clavesTurno } from '../turnos/api';
import { ResumenTurno } from '../turnos/ResumenTurno';
import { DetalleVenta } from '../ventas/DetalleVenta';
import { EstadoVenta } from '../ventas/EstadoVenta';

/** Detalle de un turno para el admin: resumen, ventas con pagos y movimientos (REP-03.2). */
export function TurnoDetallePage() {
  const { id = '' } = useParams();
  const { cliente } = useSesion();
  const [pagina, setPagina] = useState(1);
  const [viendo, setViendo] = useState<Venta | null>(null);
  const [anulando, setAnulando] = useState<Venta | null>(null);
  const resumen = useQuery({ queryKey: clavesTurno.resumen(id), queryFn: () => apiTurnos.resumen(cliente, id) });
  const ventas = useQuery({ queryKey: clavesTurno.ventas(id, pagina), queryFn: () => apiTurnos.ventas(cliente, id, pagina) });
  const movimientos = useQuery({ queryKey: clavesTurno.movimientos(id, 1), queryFn: () => apiTurnos.movimientos(cliente, id, 1) });

  const completo = resumen.data?.vista === 'completa' ? resumen.data : null;
  const sePuedeAnular = completo ? completo.estado !== 'cerrado' : false;

  return (
    <section className="flex flex-col gap-4">
      <Link to="/admin/turnos" className="self-start font-medium text-marca-oscura underline">
        ← Turnos
      </Link>
      <h1 className="text-2xl font-semibold">{completo ? `Turno de ${completo.usuario.nombre}` : 'Turno'}</h1>

      {resumen.isPending ? (
        <Cargando />
      ) : resumen.isError ? (
        <ErrorCarga mensaje={mensajeDeError(resumen.error)} alReintentar={() => void resumen.refetch()} />
      ) : completo ? (
        <ResumenTurno resumen={completo} />
      ) : null}

      <h2 className="text-lg font-semibold">Ventas</h2>
      {ventas.isPending ? (
        <Cargando />
      ) : ventas.isError ? (
        <ErrorCarga mensaje={mensajeDeError(ventas.error)} />
      ) : ventas.data.datos.length === 0 ? (
        <Vacio>Sin ventas.</Vacio>
      ) : (
        <>
          <ul className="flex flex-col gap-2">
            {ventas.data.datos.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-linea bg-superficie p-3">
                <span>
                  <span className="block font-semibold">Venta #{v.numero}</span>
                  <span className="text-sm text-texto-suave">
                    {formatoHora(v.creada_en)} · {formatoCOP(v.total)}
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  {v.estado !== 'activa' && <EstadoVenta estado={v.estado} />}
                  <Boton variante="secundario" onClick={() => setViendo(v)}>
                    Ver
                  </Boton>
                  {sePuedeAnular && v.estado === 'activa' && (
                    <Boton variante="fantasma" className="text-peligro" aria-label={`Anular la venta #${v.numero}`} onClick={() => setAnulando(v)}>
                      Anular
                    </Boton>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <Paginacion pagina={pagina} total={ventas.data.total} tamano={TAMANO_PAGINA} alCambiar={setPagina} />
        </>
      )}

      <h2 className="text-lg font-semibold">Egresos e ingresos</h2>
      {movimientos.isPending ? (
        <Cargando />
      ) : movimientos.isError ? (
        <ErrorCarga mensaje={mensajeDeError(movimientos.error)} />
      ) : movimientos.data.datos.length === 0 ? (
        <Vacio>Sin egresos ni ingresos.</Vacio>
      ) : (
        <ul aria-label="Movimientos del turno" className="flex flex-col gap-2">
          {movimientos.data.datos.map((m) => (
            <FilaMovimiento key={m.id} movimiento={m} />
          ))}
        </ul>
      )}

      {viendo && <DetalleVenta ventaId={viendo.id} numero={viendo.numero} mostrarPagos alCerrar={() => setViendo(null)} />}
      {anulando && <AnularVentaDialog venta={anulando} turnoId={id} alCerrar={() => setAnulando(null)} />}
    </section>
  );
}

/** Anulación directa del admin, con motivo (ANUL-02.3). */
function AnularVentaDialog({ venta, turnoId, alCerrar }: { venta: Venta; turnoId: string; alCerrar: () => void }) {
  const { cliente } = useSesion();
  const qc = useQueryClient();
  const { mostrar } = useAvisos();
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const anular = useMutation({
    mutationFn: (m: string) => cliente.pedir<Venta>('POST', `/ventas/${venta.id}/anular`, { cuerpo: { motivo: m } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: clavesTurno.delTurno(turnoId) });
      void qc.invalidateQueries({ queryKey: clavesTurno.resumen(turnoId) });
      void qc.invalidateQueries({ queryKey: ['turnos'] });
      mostrar('exito', `Venta #${venta.numero} anulada.`);
      alCerrar();
    },
    onError: (e) => setError(mensajeDeError(e)),
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    const r = validarFormulario(esquemaMotivo, { motivo });
    if ('errores' in r) return setError(r.errores.motivo ?? null);
    anular.mutate(r.datos.motivo);
  }

  const titulo = `Anular la venta #${venta.numero}`;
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
          <Boton type="submit" form="form-anular" variante="peligro" cargando={anular.isPending}>
            Anular venta
          </Boton>
        </>
      }
    >
      <form id="form-anular" onSubmit={enviar} noValidate className="flex flex-col gap-3">
        <p>
          Se anula la venta completa por {formatoCOP(venta.total)}. Si el turno ya cerró, se recalcula su cuadre.
        </p>
        <Campo etiqueta="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} error={error} maxLength={200} data-autofocus="" />
      </form>
    </Modal>
  );
}
