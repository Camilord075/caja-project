import { Navigate, Outlet, type RouteObject } from 'react-router';
import { AppShell } from './components/AppShell';
import { CambiarClavePage } from './features/auth/CambiarClavePage';
import { Inicio, RequiereClaveCambiada, RequiereRol, RequiereSesion } from './features/auth/guardas';
import { LoginPage } from './features/auth/LoginPage';
import { SesionProvider } from './features/auth/SesionProvider';
import { AbrirTurnoPage } from './features/turnos/AbrirTurnoPage';
import { CerrarTurnoPage } from './features/turnos/CerrarTurnoPage';
import { MisSolicitudesPage } from './features/turnos/MisSolicitudesPage';
import { MiTurnoPage } from './features/turnos/MiTurnoPage';
import { ResumenTurnoPage } from './features/turnos/ResumenTurnoPage';
import { RequiereTurno } from './features/turnos/RequiereTurno';
import { VentaPage } from './features/ventas/VentaPage';
import type { ClienteApi } from './lib/api';

/**
 * Rutas y guardas (design.md §8.2):
 * RequiereSesion → RequiereClaveCambiada → RequiereRol(min) → páginas.
 */
export function crearRutas(cliente?: ClienteApi): RouteObject[] {
  return [
    {
      element: (
        <SesionProvider cliente={cliente}>
          <Outlet />
        </SesionProvider>
      ),
      children: [
        { path: '/login', element: <LoginPage /> },
        {
          element: <RequiereSesion />,
          children: [
            {
              element: <RequiereClaveCambiada />,
              children: [
                { path: '/cambiar-clave', element: <CambiarClavePage /> },
                {
                  element: <AppShell />,
                  children: [
                    { path: '/', element: <Inicio /> },
                    // Cajero (y roles superiores)
                    { path: '/turno/abrir', element: <AbrirTurnoPage /> },
                    {
                      element: <RequiereTurno />,
                      children: [
                        { path: '/venta', element: <VentaPage /> },
                        { path: '/mi-turno', element: <MiTurnoPage /> },
                        { path: '/turno/cerrar', element: <CerrarTurnoPage /> },
                      ],
                    },
                    { path: '/mis-solicitudes', element: <MisSolicitudesPage /> },
                    { path: '/turnos/:id/resumen', element: <ResumenTurnoPage /> },
                    // INV-06: todos los roles; la edición solo para admin (también la valida el servidor).
                    {
                      path: '/inventario',
                      lazy: () => import('./features/inventario/InventarioPage').then((m) => ({ Component: m.InventarioPage })),
                    },
                    {
                      element: <RequiereRol minimo="admin" />,
                      children: [
                        {
                          path: '/admin/pendientes',
                          lazy: () => import('./features/reportes/PendientesPage').then((m) => ({ Component: m.PendientesPage })),
                        },
                        {
                          path: '/admin/tablero',
                          lazy: () => import('./features/reportes/TableroPage').then((m) => ({ Component: m.TableroPage })),
                        },
                        {
                          path: '/admin/turnos',
                          lazy: () => import('./features/reportes/TurnosPage').then((m) => ({ Component: m.TurnosPage })),
                        },
                        {
                          path: '/admin/turnos/:id',
                          lazy: () => import('./features/reportes/TurnoDetallePage').then((m) => ({ Component: m.TurnoDetallePage })),
                        },
                        {
                          path: '/admin/productos',
                          lazy: () => import('./features/productos/ProductosPage').then((m) => ({ Component: m.ProductosPage })),
                        },
                        {
                          path: '/admin/productos/nuevo',
                          lazy: () => import('./features/productos/ProductoFormPage').then((m) => ({ Component: m.ProductoFormPage })),
                        },
                        {
                          path: '/admin/productos/:id',
                          lazy: () => import('./features/productos/ProductoFormPage').then((m) => ({ Component: m.ProductoFormPage })),
                        },
                        {
                          path: '/admin/exportar',
                          lazy: () => import('./features/reportes/ExportarPage').then((m) => ({ Component: m.ExportarPage })),
                        },
                        {
                          path: '/admin/auditoria',
                          lazy: () => import('./features/reportes/AuditoriaPage').then((m) => ({ Component: m.AuditoriaPage })),
                        },
                      ],
                    },
                    {
                      element: <RequiereRol minimo="superadmin" />,
                      children: [
                        {
                          path: '/superadmin/usuarios',
                          lazy: () => import('./features/usuarios/UsuariosPage').then((m) => ({ Component: m.UsuariosPage })),
                        },
                        {
                          path: '/superadmin/ajustes',
                          lazy: () => import('./features/ajustes/AjustesPage').then((m) => ({ Component: m.AjustesPage })),
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
        { path: '*', element: <Navigate to="/" replace /> },
      ],
    },
  ];
}
