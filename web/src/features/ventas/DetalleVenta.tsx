import { useQuery } from '@tanstack/react-query';
import { formatoCOP } from '@caja/shared/cop';
import type { Pago, Venta, VentaItem } from '@caja/shared/tipos';
import { ErrorCarga } from '../../components/ErrorCarga';
import { Cargando } from '../../components/Estados';
import { Modal } from '../../components/Modal';
import { mensajeDeError } from '../../lib/api';
import { formatoFechaHora } from '../../lib/fechas';
import { useSesion } from '../auth/useSesion';
import { EstadoVenta } from './EstadoVenta';

export type VentaConDetalle = Venta & { items: VentaItem[]; pagos?: Pago[] };

const METODO: Record<string, string> = { efectivo: 'Efectivo', transferencia: 'Transferencia', datafono: 'Datáfono' };

/** Detalle de una venta: productos y, si se pide y el servidor los entrega, pagos. */
export function DetalleVenta({ ventaId, numero, mostrarPagos = false, alCerrar }: { ventaId: string; numero: number; mostrarPagos?: boolean; alCerrar: () => void }) {
  const { cliente } = useSesion();
  const consulta = useQuery({ queryKey: ['venta', ventaId], queryFn: () => cliente.pedir<VentaConDetalle>('GET', `/ventas/${ventaId}`) });

  return (
    <Modal abierto titulo={`Venta #${numero}`} alCerrar={alCerrar}>
      {consulta.isPending ? (
        <Cargando />
      ) : consulta.isError ? (
        <ErrorCarga mensaje={mensajeDeError(consulta.error)} alReintentar={() => void consulta.refetch()} />
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-texto-suave">
            <span>{formatoFechaHora(consulta.data.creada_en)}</span>
            <EstadoVenta estado={consulta.data.estado} />
          </div>
          <ul className="divide-y divide-linea">
            {consulta.data.items.map((i) => (
              <li key={i.id} className="flex justify-between gap-2 py-2">
                <span>
                  <span className="font-medium">{i.nombre_producto}</span>
                  <span className="cifra block text-sm text-texto-suave">
                    {i.cantidad} × {formatoCOP(i.precio_unitario)}
                  </span>
                </span>
                <span className="cifra font-medium">{formatoCOP(i.subtotal)}</span>
              </li>
            ))}
          </ul>
          <p className="flex justify-between text-lg font-semibold">
            <span>Total</span>
            <span data-testid="total-detalle" className="cifra">{formatoCOP(consulta.data.total)}</span>
          </p>
          {mostrarPagos && consulta.data.pagos && (
            <ul className="rounded-lg border border-linea bg-superficie-2 p-3 text-sm">
              {consulta.data.pagos.map((p) => (
                <li key={p.id} className="flex justify-between">
                  <span>
                    {METODO[p.metodo]}
                    {p.subtipo ? ` (${p.subtipo})` : ''}
                    {p.referencia ? ` · ${p.referencia}` : ''}
                  </span>
                  <span className="cifra">{formatoCOP(p.monto)}</span>
                </li>
              ))}
            </ul>
          )}
          {consulta.data.motivo_solicitud && <p className="text-sm text-texto-suave">Motivo de la solicitud: {consulta.data.motivo_solicitud}</p>}
          {consulta.data.motivo_rechazo && <p className="text-sm text-peligro">Solicitud rechazada: {consulta.data.motivo_rechazo}</p>}
        </div>
      )}
    </Modal>
  );
}
