import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { formatoCOP } from '@caja/shared/cop';
import { TAMANO_PAGINA, type ResumenTurno, type Venta } from '@caja/shared/tipos';
import { ErrorCarga } from '../../components/ErrorCarga';
import { Cargando, Vacio } from '../../components/Estados';
import { Paginacion } from '../../components/Paginacion';
import { mensajeDeError } from '../../lib/api';
import { formatoFechaHora, formatoHora } from '../../lib/fechas';
import { useSesion } from '../auth/useSesion';
import { DetalleVenta } from '../ventas/DetalleVenta';
import { EstadoVenta } from '../ventas/EstadoVenta';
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
  const resumen = useQuery({ queryKey: clavesTurno.resumen(id), queryFn: () => apiTurnos.resumen(cliente, id), enabled: Boolean(id) });
  const ventas = useQuery({ queryKey: clavesTurno.ventas(id, pagina), queryFn: () => apiTurnos.ventas(cliente, id, pagina), enabled: Boolean(id) });
  const totales = resumen.data ? totalesVisibles(resumen.data) : null;
  if (!turnoActual) return <Cargando />;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Mi turno</h1>
        <Link to="/turno/cerrar" className="inline-flex min-h-11 items-center rounded-lg border border-peligro px-4 font-semibold text-peligro hover:bg-peligro-suave">
          Cerrar turno
        </Link>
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
              <li key={v.id}>
                <button
                  type="button"
                  onClick={() => setDetalle(v)}
                  className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl bg-superficie p-3 text-left shadow hover:bg-fondo"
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
              </li>
            ))}
          </ul>
          <Paginacion pagina={pagina} total={ventas.data.total} tamano={TAMANO_PAGINA} alCambiar={setPagina} />
        </>
      )}

      {detalle && <DetalleVenta ventaId={detalle.id} numero={detalle.numero} alCerrar={() => setDetalle(null)} />}
    </section>
  );
}
