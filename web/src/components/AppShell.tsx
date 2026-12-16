import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useMatch } from 'react-router';
import { tieneRol, type Rol } from '@caja/shared/tipos';
import { useSesion } from '../features/auth/useSesion';
import { Campana } from '../features/notificaciones/Campana';
import { EscuchaServiceWorker } from '../features/notificaciones/EscuchaServiceWorker';
import { InvitacionPush } from '../features/notificaciones/InvitacionPush';
import { apiPendientes, clavesPendientes } from '../features/reportes/api';
import { AvisoTurnoAntiguo } from '../features/turnos/AvisoTurnoAntiguo';
import { useEsEscritorio } from '../lib/medios';
import { Confirmar } from './Confirmar';
import { SelectorTema, SelectorTemaCompacto } from './SelectorTema';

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
  { a: '/inventario', texto: 'Inventario', rol: 'cajero' },
  { a: '/admin/pendientes', texto: 'Pendientes', rol: 'admin' },
  { a: '/admin/tablero', texto: 'Tablero', rol: 'admin' },
  { a: '/admin/turnos', texto: 'Turnos', rol: 'admin' },
  { a: '/admin/productos', texto: 'Productos', rol: 'admin' },
  { a: '/admin/exportar', texto: 'Exportar', rol: 'admin' },
  { a: '/admin/auditoria', texto: 'Auditoría', rol: 'admin' },
  { a: '/superadmin/usuarios', texto: 'Usuarios', rol: 'superadmin' },
  { a: '/superadmin/ajustes', texto: 'Ajustes', rol: 'superadmin' },
];

const NOMBRE_ROL: Record<Rol, string> = { cajero: 'Cajero', admin: 'Admin', superadmin: 'Superadmin' };
const ENFOCABLES = 'a[href], button:not([disabled])';

/**
 * Marco de la app: barra lateral fija en escritorio; en el celular, panel que se superpone a la pantalla
 * con fondo oscurecido. Mientras está abierto, lo de atrás queda inerte (sin foco, clics ni desplazamiento).
 */
export function AppShell() {
  const { perfil, turnoActual, salir, cliente } = useSesion();
  const esEscritorio = useEsEscritorio();
  const esVenta = useMatch('/venta') !== null;
  const { pathname } = useLocation();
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
  const panel = useRef<HTMLElement>(null);
  const botonMenu = useRef<HTMLButtonElement>(null);
  const cabecera = useRef<HTMLElement>(null);
  const principal = useRef<HTMLElement>(null);
  const cajon = abierto && !esEscritorio;

  // Al navegar o pasar a escritorio, el panel se cierra.
  const [rutaAnterior, setRutaAnterior] = useState(pathname);
  if (rutaAnterior !== pathname) {
    setRutaAnterior(pathname);
    setAbierto(false);
  }

  // Panel superpuesto en el celular: bloquea el desplazamiento, atrapa el foco y cierra con Esc.
  useEffect(() => {
    if (!cajon) return;
    const nodo = panel.current;
    const boton = botonMenu.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // React 18 no maneja la prop `inert`: se aplica directo en el DOM.
    const detras = [cabecera.current, principal.current];
    for (const el of detras) el?.setAttribute('inert', '');
    nodo?.querySelector<HTMLElement>(ENFOCABLES)?.focus();
    function alTeclear(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setAbierto(false);
        return;
      }
      if (e.key !== 'Tab' || !nodo) return;
      const enfocables = [...nodo.querySelectorAll<HTMLElement>(ENFOCABLES)];
      const primero = enfocables[0];
      const ultimo = enfocables[enfocables.length - 1];
      if (!primero || !ultimo) return;
      if (e.shiftKey && document.activeElement === primero) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primero.focus();
      }
    }
    document.addEventListener('keydown', alTeclear);
    return () => {
      document.removeEventListener('keydown', alTeclear);
      document.body.style.overflow = overflow;
      for (const el of detras) el?.removeAttribute('inert');
      boton?.focus();
    };
  }, [cajon]);

  if (!perfil) return null;

  const opciones = OPCIONES_MENU.filter((o) => tieneRol(perfil.rol, o.rol));
  const pendientes = contador.data?.total ?? 0;
  const claseEnlace = ({ isActive }: { isActive: boolean }) =>
    `group relative flex min-h-11 items-center gap-3 rounded-md px-3 text-[0.95rem] font-medium transition-colors duration-150 ${
      isActive ? 'bg-superficie-3 text-texto' : 'text-texto-suave hover:bg-superficie-2 hover:text-texto'
    }`;
  const indicador = (activo: boolean) => (
    <span aria-hidden="true" className={`h-4 w-0.5 rounded-full transition-colors ${activo ? 'bg-marca' : 'bg-transparent'}`} />
  );

  function pedirSalida() {
    if (turnoActual) setConfirmarSalida(true);
    else void salir();
  }

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_1fr]">
      {/* Barra superior (celular) */}
      <header
        ref={cabecera}
        className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-linea bg-fondo/85 px-4 backdrop-blur lg:hidden"
      >
        <Marca />
        <div className="flex items-center gap-2">
        {/* NFR-14.3 y NOTIF-02.1: en el celular, campana (solo admins) y tema van en un mismo grupo compacto. */}
        {!esEscritorio && (
          <div role="group" aria-label="Notificaciones y tema" className="flex shrink-0 items-center rounded-lg border border-linea bg-superficie-2">
            {esAdmin && (
              <>
                <Campana enGrupo />
                <span aria-hidden="true" className="h-6 w-px bg-linea" />
              </>
            )}
            <SelectorTemaCompacto />
          </div>
        )}
        <button
          ref={botonMenu}
          type="button"
          aria-expanded={abierto}
          aria-controls={idMenu}
          onClick={() => setAbierto(true)}
          className="relative inline-flex min-h-11 items-center gap-2 rounded-md border border-linea bg-superficie-2 px-3 text-sm font-medium text-texto hover:bg-superficie-3"
        >
          <span aria-hidden="true" className="flex w-4 flex-col gap-1">
            <span className="h-px bg-current" />
            <span className="h-px bg-current" />
            <span className="h-px bg-current" />
          </span>
          {/* En pantallas muy angostas se oculta la palabra; el botón conserva su nombre accesible. */}
          <span className="max-[379px]:sr-only">Menú</span>
          {esAdmin && pendientes > 0 && <span aria-hidden="true" className="absolute -top-1 -right-1 size-2.5 rounded-full bg-marca" />}
        </button>
        </div>
      </header>

      {/* Fondo del panel en el celular */}
      <div
        aria-hidden="true"
        onClick={() => setAbierto(false)}
        className={`fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity duration-300 lg:hidden ${cajon ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      />

      {/* Menú: barra lateral en escritorio, panel superpuesto en el celular */}
      <aside
        id={idMenu}
        ref={panel}
        aria-label={cajon ? 'Menú' : undefined}
        aria-modal={cajon || undefined}
        role={cajon ? 'dialog' : undefined}
        className={`fixed inset-y-0 left-0 z-50 flex w-[17rem] max-w-[85vw] flex-col border-r border-linea bg-superficie transition-[transform,visibility] duration-300 ease-suave lg:visible lg:sticky lg:top-0 lg:z-auto lg:h-dvh lg:w-auto lg:max-w-none lg:translate-x-0 ${
          abierto ? 'visible translate-x-0' : 'invisible -translate-x-full'
        }`}
      >
        <div className="flex h-14 items-center justify-between gap-2 border-b border-linea px-4 lg:h-16">
          <Marca />
          <button
            type="button"
            onClick={() => setAbierto(false)}
            aria-label="Cerrar menú"
            className="inline-flex size-11 items-center justify-center rounded-md text-xl text-texto-suave hover:bg-superficie-2 hover:text-texto lg:hidden"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>

        <div className="border-b border-linea px-4 py-3">
          <p className="truncate font-medium">{perfil.nombre}</p>
          <p className="text-sm text-texto-tenue">
            {NOMBRE_ROL[perfil.rol]}
            {turnoActual ? ' · turno abierto' : ''}
          </p>
        </div>

        <nav aria-label="Menú principal" className="flex flex-1 flex-col gap-0.5 overflow-y-auto p-2">
          {opciones.map((o) => (
            <NavLink
              key={o.a}
              to={o.a}
              className={claseEnlace}
              onClick={() => setAbierto(false)}
              aria-label={o.a === '/admin/pendientes' && pendientes ? `${o.texto} (${pendientes} pendientes)` : undefined}
            >
              {({ isActive }) => (
                <>
                  {indicador(isActive)}
                  <span className="flex-1">{o.texto}</span>
                  {o.a === '/admin/pendientes' && pendientes > 0 && (
                    <span aria-hidden="true" className="cifra rounded-md bg-marca px-1.5 py-0.5 text-xs font-semibold text-sobre-marca">
                      {pendientes}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          ))}
          <div className="my-2 h-px bg-linea" />
          <NavLink to="/cambiar-clave" className={claseEnlace} onClick={() => setAbierto(false)}>
            {({ isActive }) => (
              <>
                {indicador(isActive)}
                <span className="flex-1">Cambiar contraseña</span>
              </>
            )}
          </NavLink>
          <button
            type="button"
            onClick={pedirSalida}
            className="flex min-h-11 items-center gap-3 rounded-md px-3 text-left text-[0.95rem] font-medium text-peligro hover:bg-peligro-suave"
          >
            <span aria-hidden="true" className="h-4 w-0.5" />
            Cerrar sesión
          </button>
        </nav>
      </aside>

      <div className="min-w-0">
        {/* Escritorio: barra superior con el selector de tema a la derecha (NFR-14.3), alineada con la cabecera del menú */}
        {esEscritorio && (
          <header className="sticky top-0 z-20 flex h-16 items-center justify-end gap-2 border-b border-linea bg-fondo/85 px-6 backdrop-blur">
            {esAdmin && <Campana />}
            <SelectorTema />
          </header>
        )}
        <main ref={principal} className={`min-w-0 ${esVenta ? '' : 'mx-auto w-full max-w-5xl px-4 py-6 lg:px-8 lg:py-8'}`}>
          {!esVenta && <AvisoTurnoAntiguo />}
          <Outlet />
        </main>
      </div>

      {esAdmin && <EscuchaServiceWorker />}
      {esAdmin && <InvitacionPush />}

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

function Marca() {
  return (
    <span className="flex items-center gap-2 font-semibold tracking-tight">
      {/* Logo generado desde public/icono.png al compilar (pwaAssets); decorativo: el texto ya nombra la app. */}
      <img src="/pwa-64x64.png" alt="" width={32} height={32} className="size-8 rounded-lg" />
      Kioski
    </span>
  );
}
