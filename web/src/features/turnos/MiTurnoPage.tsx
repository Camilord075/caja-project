import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { formatoCOP } from '@caja/shared/cop';
import { TAMANO_PAGINA, type Movimiento, type ResumenTurno, type Venta } from '@caja/shared/tipos';
import { Boton } from '../../components/Boton';
import { ErrorCarga } from '../../components/ErrorCarga';
import { Cargando, Insignia, Vacio } from '../../components/Estados';
import { Paginacion } from '../../components/Paginacion';
import { mensajeDeError } from '../../lib/api';
import { formatoFechaHora, formatoHora } from '../../lib/fechas';
import { useSesion } from '../auth/useSesion';
import { RegistrarMovimientoDialog } from '../movimientos/RegistrarMovimientoDialog';
import { VerRecibo } from '../movimientos/VerRecibo';
import { DetalleVenta } from '../ventas/DetalleVenta';
import { EstadoVenta } from '../ventas/EstadoVenta';
import { SolicitarAnulacionDialog } from '../ventas/SolicitarAnulacionDialog';
import { apiTurnos, clavesTurno } from './api';

/** Total general del turno, sin importar la vista que entregue el servidor (TURNO-03.1). */
function totalesVisibles(r: ResumenTurno) {
  return r.vista === 'limitada' ? { num: r.num_ventas, total: r.total_general } : { num: r.ventas.num, total: r.ventas.total };
}

/** Mi turno: ventas y total general; nunca el esperado ni totales por método mientras está abierto (REP-05.1). */
export function MiTurnoPage() {
  const { cliente, turnoActual } = useSesion();
  const id = turnoActual?.id ?? '';
  const [pagina, setPagina] = useState(1);
  const [detalle, setDetalle] = useState<Venta | null>(null);
  const [registrando, setRegistrando] = useState(false);
  const [anulando, setAnulando] = useState<Venta | null>(null);
  const resumen = useQuery({ queryKey: clavesTurno.resumen(id), queryFn: () => apiTurnos.resumen(cliente, id), enabled: Boolean(id) });
  const ventas = useQuery({ queryKey: clavesTurno.ventas(id, pagina), queryFn: () => apiTurnos.ventas(cliente, id, pagina), enabled: Boolean(id) });
  const movimientos = useQuery({ queryKey: clavesTurno.movimientos(id, 1), queryFn: () => apiTurnos.movimientos(cliente, id, 1), enabled: Boolean(id) });
  const totales = resumen.data ? totalesVisibles(resumen.data) : null;
  if (!turnoActual) return <Cargando />;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Mi turno</h1>
        <div className="flex flex-wrap gap-2">
          <Boton onClick={() => setRegistrando(true)}>Registrar egreso</Boton>
          <Link to="/turno/cerrar" className="inline-flex min-h-11 items-center rounded-lg border border-peligro px-4 font-semibold text-peligro hover:bg-peligro-suave">
          Cerrar turno
          </Link>
        </div>
      </div>

      <div className="rounded-xl bg-superficie p-4 shadow">
        <p className="text-texto-suave">Abierto el {formatoFechaHora(turnoActual.abierto_en)}</p>
        {resumen.isError ? (
          <ErrorCarga mensaje={mensajeDeError(resumen.error)} alReintentar={() => void resumen.refetch()} />
        ) : totales ? (
          <>
            <p className="mt-2 text-sm text-texto-suave">Total vendido</p>
            <p data-testid="total-general" className="text-3xl font-bold">
              {formatoCOP(totales.total)}
            </p>
            <p className="text-texto-suave">
              {totales.num} {totales.num === 1 ? 'venta' : 'ventas'}
            </p>
          </>
        ) : (
          <Cargando />
        )}
      </div>

      <h2 className="text-lg font-bold">Ventas</h2>
      {ventas.isPending ? (
        <Cargando />
      ) : ventas.isError ? (
        <ErrorCarga mensaje={mensajeDeError(ventas.error)} alReintentar={() => void ventas.refetch()} />
      ) : ventas.data.datos.length === 0 ? (
        <Vacio>Aún no hay ventas en este turno.</Vacio>
      ) : (
        <>
          <ul aria-label="Ventas del turno" className="flex flex-col gap-2">
            {ventas.data.datos.map((v) => (
              <li key={v.id} className="flex items-stretch gap-2 rounded-xl bg-superficie p-2 shadow">
                <button
                  type="button"
                  onClick={() => setDetalle(v)}
                  className="flex min-h-11 flex-1 items-center justify-between gap-2 rounded-lg p-1 text-left hover:bg-fondo"
                >
                  <span>
                    <span className="block font-semibold">Venta #{v.numero}</span>
                    <span className="text-sm text-texto-suave">{formatoHora(v.creada_en)}</span>
                  </span>
                  <span className="flex flex-col items-end gap-1">
                    <span className="font-semibold">{formatoCOP(v.total)}</span>
                    {v.estado !== 'activa' && <EstadoVenta estado={v.estado} />}
                  </span>
                </button>
                {v.estado === 'activa' && (
                  <Boton variante="fantasma" className="text-sm" aria-label={`Solicitar anulación de la venta #${v.numero}`} onClick={() => setAnulando(v)}>
                    Anular
                  </Boton>
                )}
              </li>
            ))}
          </ul>
          <Paginacion pagina={pagina} total={ventas.data.total} tamano={TAMANO_PAGINA} alCambiar={setPagina} />
        </>
      )}

      <h2 className="text-lg font-bold">Egresos e ingresos</h2>
      {movimientos.isPending ? (
        <Cargando />
      ) : movimientos.isError ? (
        <ErrorCarga mensaje={mensajeDeError(movimientos.error)} alReintentar={() => void movimientos.refetch()} />
      ) : movimientos.data.datos.length === 0 ? (
        <Vacio>Sin egresos ni ingresos en este turno.</Vacio>
      ) : (
        <ul aria-label="Movimientos del turno" className="flex flex-col gap-2">
          {movimientos.data.datos.map((m) => (
            <FilaMovimiento key={m.id} movimiento={m} />
          ))}
        </ul>
      )}

      {anulando && <SolicitarAnulacionDialog venta={anulando} alCerrar={() => setAnulando(null)} />}
      {registrando && <RegistrarMovimientoDialog alCerrar={() => setRegistrando(false)} />}
      {detalle && <DetalleVenta ventaId={detalle.id} numero={detalle.numero} alCerrar={() => setDetalle(null)} />}
    </section>
  );
}

const ESTADO_MOV = {
  pendiente: { texto: 'Pendiente', tono: 'alerta' },
  aprobado: { texto: 'Aprobado', tono: 'exito' },
  rechazado: { texto: 'Rechazado', tono: 'peligro' },
} as const;

function FilaMovimiento({ movimiento: m }: { movimiento: Movimiento }) {
  return (
    <li className="flex flex-col gap-1 rounded-xl bg-superficie p-3 shadow">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold">
          {m.tipo === 'ingreso' ? 'Ingreso' : 'Egreso'}: {m.concepto}
        </span>
        <span className="font-semibold">
          {m.tipo === 'ingreso' ? '+' : '−'}
          {formatoCOP(m.monto)}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm text-texto-suave">
        <span>{formatoHora(m.creado_en)}</span>
        <Insignia tono={ESTADO_MOV[m.estado].tono}>{ESTADO_MOV[m.estado].texto}</Insignia>
        {m.soporte_path && <VerRecibo movimientoId={m.id} />}
      </div>
      {m.motivo_rechazo && <p className="text-sm text-peligro">Motivo del rechazo: {m.motivo_rechazo}</p>}
    </li>
  );
}
