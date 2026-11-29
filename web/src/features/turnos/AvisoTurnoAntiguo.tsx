import { useId } from 'react';
import { Link } from 'react-router';
import { diaBogota, formatoFechaHora, hoyBogota } from '../../lib/fechas';
import { useSesion } from '../auth/useSesion';

/** Aviso cuando el turno sigue abierto desde un día anterior (TURNO-07.1). */
export function AvisoTurnoAntiguo() {
  const { turnoActual } = useSesion();
  const idTitulo = useId();
  if (!turnoActual || diaBogota(turnoActual.abierto_en) >= hoyBogota()) return null;
  return (
    <div role="status" aria-labelledby={idTitulo} className="mb-4 rounded-lg border-l-4 border-alerta bg-alerta-suave px-4 py-3 text-alerta">
      <p id={idTitulo} className="font-semibold">
        Turno de un día anterior
      </p>
      <p>
        Tu turno está abierto desde el {formatoFechaHora(turnoActual.abierto_en)}.{' '}
        <Link to="/turno/cerrar" className="font-semibold underline">
          Ciérralo
        </Link>{' '}
        cuando termines.
      </p>
    </div>
  );
}
