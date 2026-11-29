import { formatoCOP } from '@caja/shared/cop';
import type { Movimiento } from '@caja/shared/tipos';
import { Insignia } from '../../components/Estados';
import { formatoHora } from '../../lib/fechas';
import { VerRecibo } from './VerRecibo';

const ESTADO_MOV = {
  pendiente: { texto: 'Pendiente', tono: 'alerta' },
  aprobado: { texto: 'Aprobado', tono: 'exito' },
  rechazado: { texto: 'Rechazado', tono: 'peligro' },
} as const;

export function FilaMovimiento({ movimiento: m }: { movimiento: Movimiento }) {
  return (
    <li className="flex flex-col gap-1 rounded-xl border border-linea bg-superficie p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="cifra font-semibold">
          {m.tipo === 'ingreso' ? 'Ingreso' : 'Egreso'}: {m.concepto}
        </span>
        <span className="cifra font-semibold">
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
