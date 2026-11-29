import type { EstadoVenta as Estado } from '@caja/shared/tipos';
import { Insignia } from '../../components/Estados';

const TEXTO: Record<Estado, { texto: string; tono: 'exito' | 'alerta' | 'peligro' }> = {
  activa: { texto: 'Activa', tono: 'exito' },
  anulacion_solicitada: { texto: 'Anulación solicitada', tono: 'alerta' },
  anulada: { texto: 'Anulada', tono: 'peligro' },
};

export function EstadoVenta({ estado }: { estado: Estado }) {
  return <Insignia tono={TEXTO[estado].tono}>{TEXTO[estado].texto}</Insignia>;
}
