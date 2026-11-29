import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { tieneRol, type Rol } from '@caja/shared/tipos';
import { useSesion } from '../features/auth/useSesion';
import { apiPendientes, clavesPendientes } from '../features/reportes/api';
import { AvisoTurnoAntiguo } from '../features/turnos/AvisoTurnoAntiguo';
import { Confirmar } from './Confirmar';

interface Opcion {
  a: string;
  texto: string;
  rol: Rol;
}

/** Menú armado según el rol (AUTH-04.1). */
export const OPCIONES_MENU: readonly Opcion[] = [
  { a: '/venta', texto: 'Venta', rol: 'cajero' },
  { a: '/mi-turno', texto: 'Mi turno', rol: 'cajero' },
  { a: '/mis-solicitudes', texto: 'Mis solicitudes', rol: 'cajero' },
  { a: '/admin/pendientes', texto: 'Pendientes', rol: 'admin' },
  { a: '/admin/tablero', texto: 'Tablero', rol: 'admin' },
  { a: '/admin/turnos', texto: 'Turnos', rol: 'admin' },
  { a: '/admin/productos', texto: 'Productos', rol: 'admin' },
  { a: '/admin/exportar', texto: 'Exportar', rol: 'admin' },
  { a: '/admin/auditoria', texto: 'Auditoría', rol: 'admin' },
  { a: '/superadmin/usuarios', texto: 'Usuarios', rol: 'superadmin' },
];

const NOMBRE_ROL: Record<Rol, string> = { cajero: 'Cajero', admin: 'Admin', superadmin: 'Superadmin' };

export function AppShell() {
  const { perfil, turnoActual, salir, cliente } = useSesion();
  const esAdmin = perfil ? tieneRol(perfil.rol, 'admin') : false;
  // REP-01.2: contador visible en el menú, actualizado cada 60 s.
  const contador = useQuery({
    queryKey: clavesPendientes.contador,
    queryFn: () => apiPendientes.contador(cliente),
    enabled: esAdmin,
    refetchInterval: 60_000,
  });
  const [abierto, setAbierto] = useState(false);
  const [confirmarSalida, setConfirmarSalida] = useState(false);
  const idMenu = useId();
  if (!perfil) return null;

  const opciones = OPCIONES_MENU.filter((o) => tieneRol(perfil.rol, o.rol));
  const claseEnlace = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-11 items-center rounded-lg px-3 font-medium ${isActive ? 'bg-marca-suave text-marca-oscura' : 'text-texto hover:bg-fondo'}`;

  function pedirSalida() {
    if (turnoActual) setConfirmarSalida(true);
    else void salir();
  }

  return (
    <div className="min-h-dvh lg:flex">
      <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-borde/30 bg-superficie px-4 py-2 lg:hidden">
        <span className="text-lg font-bold text-marca">Caja</span>
        <button
          type="button"
          aria-expanded={abierto}
          aria-controls={idMenu}
          onClick={() => setAbierto((v) => !v)}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-borde px-3 font-medium"
        >
          <span aria-hidden="true">☰</span> Menú
        </button>
      </header>

      <aside
        id={idMenu}
        className={`${abierto ? 'block' : 'hidden'} border-b border-borde/30 bg-superficie p-4 lg:sticky lg:top-0 lg:block lg:h-dvh lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0`}
      >
        <p className="mb-1 hidden text-xl font-bold text-marca lg:block">Caja</p>
        <p className="mb-4 text-sm text-texto-suave">
          {perfil.nombre} · {NOMBRE_ROL[perfil.rol]}
        </p>
        <nav aria-label="Menú principal" className="flex flex-col gap-1">
          {opciones.map((o) => (
            <NavLink
              key={o.a}
              to={o.a}
              className={claseEnlace}
              onClick={() => setAbierto(false)}
              aria-label={o.a === '/admin/pendientes' && contador.data?.total ? `${o.texto} (${contador.data.total} pendientes)` : undefined}
            >
              {o.texto}
              {o.a === '/admin/pendientes' && contador.data && contador.data.total > 0 && (
                <span aria-hidden="true" className="ml-auto rounded-full bg-peligro px-2 py-0.5 text-sm font-bold text-white">
                  {contador.data.total}
                </span>
              )}
            </NavLink>
          ))}
          <hr className="my-2 border-borde/30" />
          <NavLink to="/cambiar-clave" className={claseEnlace} onClick={() => setAbierto(false)}>
            Cambiar contraseña
          </NavLink>
          <button type="button" onClick={pedirSalida} className="flex min-h-11 items-center rounded-lg px-3 text-left font-medium text-peligro hover:bg-peligro-suave">
            Cerrar sesión
          </button>
        </nav>
      </aside>

      <main className="mx-auto w-full max-w-5xl flex-1 p-4">
        <AvisoTurnoAntiguo />
        <Outlet />
      </main>

      <Confirmar
        abierto={confirmarSalida}
        titulo="Cerrar sesión"
        textoConfirmar="Cerrar sesión"
        alCancelar={() => setConfirmarSalida(false)}
        alConfirmar={() => {
          setConfirmarSalida(false);
          void salir();
        }}
      >
        Tu turno sigue abierto. Lo encontrarás igual cuando vuelvas a entrar.
      </Confirmar>
    </div>
  );
}
