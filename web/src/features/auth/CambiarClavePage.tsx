import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { mensajeDe } from '@caja/shared/errores';
import { erroresDeCampos, esquemaCambiarClave } from '@caja/shared/esquemas';
import type { RespuestaYo } from '@caja/shared/tipos';
import { useAvisos } from '../../components/Avisos';
import { Boton } from '../../components/Boton';
import { Campo } from '../../components/Campo';
import { ErrorApi, mensajeDeError } from '../../lib/api';
import { CLAVE_YO, apiAuth } from './api';
import { useSesion } from './useSesion';

/** Cambio de contraseña: obligatorio tras clave temporal (AUTH-02.1) o voluntario desde el menú (AUTH-02.5). */
export function CambiarClavePage() {
  const { perfil, cliente, salir } = useSesion();
  const qc = useQueryClient();
  const navegar = useNavigate();
  const { mostrar } = useAvisos();
  const obligatorio = perfil?.debe_cambiar_clave ?? false;

  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErrorGeneral(null);
    const r = esquemaCambiarClave.safeParse({ actual, nueva });
    const nuevosErrores = r.success ? {} : erroresDeCampos(r.error);
    if (!nuevosErrores.nueva && nueva !== confirmacion) nuevosErrores.confirmacion = mensajeDe('CLAVES_NO_COINCIDEN');
    setErrores(nuevosErrores);
    if (!r.success || Object.keys(nuevosErrores).length > 0) return;

    setEnviando(true);
    try {
      const { perfil: actualizado, ...tokens } = await apiAuth.cambiarClave(cliente, actual, nueva);
      // Los tokens anteriores dejan de servir al cambiar la clave.
      if (tokens.refresh_token) cliente.fijarTokens(tokens);
      qc.setQueryData<RespuestaYo>(CLAVE_YO, (previo) => (previo ? { ...previo, perfil: actualizado } : previo));
      mostrar('exito', 'Contraseña actualizada.');
      navegar('/', { replace: true });
    } catch (err) {
      if (err instanceof ErrorApi && err.codigo === 'CLAVE_ACTUAL_INCORRECTA') setErrores({ actual: err.message });
      else if (err instanceof ErrorApi && err.codigo === 'VALIDACION') setErrorGeneral(err.message);
      else setErrorGeneral(mensajeDeError(err));
      setEnviando(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 p-4">
      <h1 className="text-2xl font-semibold">Cambiar contraseña</h1>
      {obligatorio && (
        <p className="rounded-md border border-alerta/40 bg-alerta-suave px-4 py-3 text-alerta">
          Estás usando una contraseña temporal. Debes cambiarla antes de continuar.
        </p>
      )}
      {errorGeneral && (
        <p role="alert" className="rounded-md border border-peligro/40 bg-peligro-suave px-4 py-3 font-medium text-peligro">
          {errorGeneral}
        </p>
      )}
      <form onSubmit={enviar} noValidate className="flex flex-col gap-4 rounded-xl border border-linea bg-superficie p-4">
        {/* Campo oculto para que los gestores de contraseñas asocien el usuario */}
        <input type="text" name="username" autoComplete="username" value={perfil?.usuario ?? ''} readOnly hidden />
        <Campo etiqueta="Contraseña actual" type="password" autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)} error={errores.actual} />
        <Campo
          etiqueta="Nueva contraseña"
          type="password"
          autoComplete="new-password"
          value={nueva}
          onChange={(e) => setNueva(e.target.value)}
          error={errores.nueva}
          ayuda="Mínimo 8 caracteres."
        />
        <Campo
          etiqueta="Repite la nueva contraseña"
          type="password"
          autoComplete="new-password"
          value={confirmacion}
          onChange={(e) => setConfirmacion(e.target.value)}
          error={errores.confirmacion}
        />
        <Boton type="submit" ancho cargando={enviando}>
          Guardar contraseña
        </Boton>
      </form>
      {obligatorio ? (
        <Boton variante="fantasma" onClick={() => void salir()}>
          Cerrar sesión
        </Boton>
      ) : (
        <Link to="/" className="text-center font-medium text-marca-oscura underline">
          Volver
        </Link>
      )}
    </main>
  );
}
