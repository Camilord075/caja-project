import { useState } from 'react';
import { esquemaRango } from '@caja/shared/esquemas';
import { mensajeDe } from '@caja/shared/errores';
import { atajosRango, type Rango } from '../lib/fechas';
import { Campo } from './Campo';

const ATAJOS = [
  ['hoy', 'Hoy'],
  ['ayer', 'Ayer'],
  ['semana', 'Últimos 7 días'],
  ['mes', 'Este mes'],
] as const;

/**
 * Selector de rango con atajos (REP-02.4). Solo avisa a `alCambiar` cuando el rango es válido
 * (desde ≤ hasta, máximo 93 días); si no, muestra el error y conserva el último rango válido.
 */
export function RangoFechas({ valor, alCambiar }: { valor: Rango; alCambiar: (r: Rango) => void }) {
  const [borrador, setBorrador] = useState(valor);
  const [error, setError] = useState<string | null>(null);
  const atajos = atajosRango();

  function aplicar(r: Rango) {
    setBorrador(r);
    if (esquemaRango.safeParse(r).success) {
      setError(null);
      alCambiar(r);
    } else {
      setError(mensajeDe('RANGO_INVALIDO'));
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Rangos rápidos">
        {ATAJOS.map(([clave, texto]) => {
          const activo = atajos[clave].desde === valor.desde && atajos[clave].hasta === valor.hasta && !error;
          return (
            <button
              key={clave}
              type="button"
              aria-pressed={activo}
              onClick={() => aplicar(atajos[clave])}
              className={`min-h-11 rounded-md border px-4 font-medium ${activo ? 'border-marca/50 bg-marca-suave text-marca-oscura' : 'border-linea bg-superficie text-texto-suave transition-colors hover:bg-superficie-2 hover:text-texto'}`}
            >
              {texto}
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <Campo etiqueta="Desde" type="date" value={borrador.desde} onChange={(e) => aplicar({ ...borrador, desde: e.target.value })} />
        <Campo etiqueta="Hasta" type="date" value={borrador.hasta} onChange={(e) => aplicar({ ...borrador, hasta: e.target.value })} />
      </div>
      {error && (
        <p role="alert" className="text-sm font-medium text-peligro">
          {error}
        </p>
      )}
    </div>
  );
}
