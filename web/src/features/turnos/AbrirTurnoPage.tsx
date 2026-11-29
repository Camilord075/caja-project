import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { esquemaAbrirTurno } from '@caja/shared/esquemas';
import { Boton } from '../../components/Boton';
import { CampoMonto } from '../../components/CampoMonto';
import { ErrorApi, mensajeDeError } from '../../lib/api';
import { validarFormulario } from '../../lib/formularios';
import { useSesion } from '../auth/useSesion';
import { apiTurnos } from './api';

/** Apertura del turno con la base en efectivo (TURNO-02). */
export function AbrirTurnoPage() {
  const { cliente, turnoActual, perfil, refrescarPerfil } = useSesion();
  const navegar = useNavigate();
  const [base, setBase] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [general, setGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  if (turnoActual && !enviando) return <Navigate to="/venta" replace />;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setGeneral(null);
    const r = validarFormulario(esquemaAbrirTurno, { base: base ?? undefined });
    if ('errores' in r) return setError(r.errores.base ?? null);
    setError(null);
    setEnviando(true);
    try {
      await apiTurnos.abrir(cliente, r.datos.base);
    } catch (err) {
      // Si ya había un turno abierto (p. ej. desde otro dispositivo), se retoma.
      if (!(err instanceof ErrorApi && err.codigo === 'TURNO_YA_ABIERTO')) {
        setGeneral(mensajeDeError(err));
        setEnviando(false);
        return;
      }
    }
    await refrescarPerfil();
    navegar('/venta', { replace: true });
  }

  return (
    <section className="mx-auto flex max-w-sm flex-col gap-4">
      <h1 className="text-2xl font-semibold">Abrir turno</h1>
      <p className="text-texto-suave">Hola, {perfil?.nombre}. Cuenta el efectivo con el que empiezas y escríbelo.</p>
      {general && (
        <p role="alert" className="rounded-md border border-peligro/40 bg-peligro-suave px-4 py-3 font-medium text-peligro">
          {general}
        </p>
      )}
      <form onSubmit={enviar} noValidate className="flex flex-col gap-4 rounded-xl border border-linea bg-superficie p-4">
        <CampoMonto etiqueta="Base en efectivo" valor={base} alCambiar={setBase} error={error} autoFocus ayuda="Puede ser $ 0." />
        <Boton type="submit" ancho cargando={enviando}>
          Abrir turno
        </Boton>
      </form>
    </section>
  );
}
