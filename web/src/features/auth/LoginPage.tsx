import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { erroresDeCampos, esquemaLogin } from '@caja/shared/esquemas';
import { Boton } from '../../components/Boton';
import { Campo } from '../../components/Campo';
import { SelectorTema } from '../../components/SelectorTema';
import { mensajeDeError } from '../../lib/api';
import { useSesion } from './useSesion';

export function destinoTrasLogin(estado: unknown): string {
  const desde = (estado as { desde?: unknown } | null)?.desde;
  return typeof desde === 'string' && desde.startsWith('/') && !desde.startsWith('/login') ? desde : '/';
}

/** Login con usuario y contraseña (AUTH-01). */
export function LoginPage() {
  const { estado, aviso, entrar } = useSesion();
  const navegar = useNavigate();
  const ubicacion = useLocation();
  const destino = destinoTrasLogin(ubicacion.state);

  const [usuario, setUsuario] = useState('');
  const [clave, setClave] = useState('');
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  if (estado === 'con_sesion' && !enviando) return <Navigate to={destino} replace />;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErrorGeneral(null);
    const r = esquemaLogin.safeParse({ usuario, clave });
    if (!r.success) {
      setErrores(erroresDeCampos(r.error));
      return;
    }
    setErrores({});
    setEnviando(true);
    try {
      await entrar(r.data.usuario, r.data.clave);
      navegar(destino, { replace: true });
    } catch (err) {
      setErrorGeneral(mensajeDeError(err));
      setEnviando(false);
    }
  }

  const mensaje = errorGeneral ?? aviso;

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-4">
      <header className="flex flex-col items-center text-center">
        <img src="/pwa-192x192.png" alt="" width={112} height={112} className="mb-3 size-28 rounded-3xl shadow-lg" />
        <h1 className="text-3xl font-semibold text-marca-oscura">Kioski</h1>
        <p className="text-texto-suave">Ingresa con tu usuario</p>
      </header>

      {mensaje && (
        <p role="alert" className="rounded-md border border-peligro/40 bg-peligro-suave px-4 py-3 font-medium text-peligro">
          {mensaje}
        </p>
      )}

      <form onSubmit={enviar} noValidate className="flex flex-col gap-4 rounded-xl border border-linea bg-superficie p-4">
        <Campo
          etiqueta="Usuario"
          name="usuario"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={usuario}
          onChange={(e) => setUsuario(e.target.value)}
          error={errores.usuario}
        />
        <Campo
          etiqueta="Contraseña"
          name="clave"
          type="password"
          autoComplete="current-password"
          value={clave}
          onChange={(e) => setClave(e.target.value)}
          error={errores.clave}
        />
        <Boton type="submit" ancho cargando={enviando}>
          Ingresar
        </Boton>
      </form>
      {/* NFR-14.3: el tema también se elige antes de ingresar. Va al final para que el primer Tab llegue a "Usuario";
          se ve arriba a la derecha por ser fixed. */}
      <SelectorTema className="fixed top-3 right-3 z-10" />
    </main>
  );
}
