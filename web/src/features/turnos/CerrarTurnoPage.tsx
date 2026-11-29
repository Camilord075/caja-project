import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { formatoCOP } from '@caja/shared/cop';
import { esquemaCerrarTurno } from '@caja/shared/esquemas';
import { Boton } from '../../components/Boton';
import { CampoMonto } from '../../components/CampoMonto';
import { Confirmar } from '../../components/Confirmar';
import { mensajeDeError } from '../../lib/api';
import { validarFormulario } from '../../lib/formularios';
import { useSesion } from '../auth/useSesion';
import { apiTurnos, clavesTurno } from './api';

/**
 * Cierre ciego (TURNO-03): solo se pide el efectivo contado. El esperado no se consulta
 * ni se muestra hasta que el servidor cierra el turno.
 */
export function CerrarTurnoPage() {
  const { cliente, turnoActual } = useSesion();
  const qc = useQueryClient();
  const navegar = useNavigate();
  const [contado, setContado] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [general, setGeneral] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [cerrando, setCerrando] = useState(false);

  function pedirConfirmacion(e: FormEvent) {
    e.preventDefault();
    const r = validarFormulario(esquemaCerrarTurno, { contado: contado ?? undefined });
    if ('errores' in r) return setError(r.errores.contado ?? null);
    setError(null);
    setConfirmando(true);
  }

  async function cerrar() {
    if (!turnoActual || contado === null) return;
    setCerrando(true);
    setGeneral(null);
    try {
      const resumen = await apiTurnos.cerrar(cliente, turnoActual.id, contado);
      qc.setQueryData(clavesTurno.resumen(turnoActual.id), resumen);
      // El perfil (turno_actual) lo refresca ResumenTurnoPage al montarse: si se refrescara aquí,
      // RequiereTurno vería el turno cerrado y redirigiría a "Abrir turno" ganándole a esta navegación.
      navegar(`/turnos/${turnoActual.id}/resumen`, { replace: true });
    } catch (err) {
      setGeneral(mensajeDeError(err));
      setConfirmando(false);
      setCerrando(false);
    }
  }

  return (
    <section className="mx-auto flex max-w-sm flex-col gap-4">
      <h1 className="text-2xl font-semibold">Cerrar turno</h1>
      <p className="text-texto-suave">Cuenta todo el efectivo de la caja, incluida la base, y escribe el total. Verás el cuadre cuando cierres.</p>
      {general && (
        <p role="alert" className="rounded-md border border-peligro/40 bg-peligro-suave px-4 py-3 font-medium text-peligro">
          {general}
        </p>
      )}
      <form onSubmit={pedirConfirmacion} noValidate className="flex flex-col gap-4 rounded-xl border border-linea bg-superficie p-4">
        <CampoMonto etiqueta="Efectivo contado" valor={contado} alCambiar={setContado} error={error} autoFocus />
        <Boton type="submit" variante="peligro" ancho>
          Cerrar turno
        </Boton>
      </form>
      <Link to="/mi-turno" className="text-center font-medium text-marca-oscura underline">
        Volver a mi turno
      </Link>

      <Confirmar
        abierto={confirmando}
        titulo="Confirmar cierre"
        textoConfirmar="Sí, cerrar turno"
        peligro
        cargando={cerrando}
        alCancelar={() => setConfirmando(false)}
        alConfirmar={() => void cerrar()}
      >
        <p className="text-lg">¿Confirmas que contaste {formatoCOP(contado ?? 0)}?</p>
        <p className="mt-2 text-texto-suave">El cierre no se puede deshacer.</p>
      </Confirmar>
    </section>
  );
}
