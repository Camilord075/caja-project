import { vi } from 'vitest';
import type { Perfil } from '@caja/shared/tipos';
import { crearClienteApi } from '../lib/api';
import type { Almacen } from '../lib/almacenamiento';

export type Manejador = (cuerpo: unknown, init: RequestInit, url: URL) => Response | Promise<Response>;
export type RutasFalsas = Record<string, Manejador>;

export function json(cuerpo: unknown, status = 200, cabeceras: Record<string, string> = {}) {
  return new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), {
    status,
    headers: { 'Content-Type': 'application/json', ...cabeceras },
  });
}

export function error(codigo: string, mensaje: string, status: number, detalle?: unknown) {
  return json({ codigo, mensaje, ...(detalle === undefined ? {} : { detalle }) }, status);
}

export function almacenMemoria(inicial: Record<string, string> = {}): Almacen & { datos: Map<string, string> } {
  const datos = new Map(Object.entries(inicial));
  return {
    datos,
    leer: (k) => datos.get(k) ?? null,
    escribir: (k, v) => void datos.set(k, v),
    borrar: (k) => void datos.delete(k),
  };
}

/** Coincidencia con rutas que tienen parámetros, p. ej. "PUT /productos/:id/foto". */
function buscarConParametros(rutas: RutasFalsas, clave: string): Manejador | undefined {
  const partes = clave.split(/[ /]/);
  for (const [patron, manejador] of Object.entries(rutas)) {
    const p = patron.split(/[ /]/);
    if (p.length === partes.length && p.every((s, i) => s.startsWith(':') || s === partes[i])) return manejador;
  }
  return undefined;
}

/**
 * Servidor falso por "MÉTODO /ruta" (sin query string) para probar pantallas sin red.
 * Las rutas no definidas responden 404.
 */
export function servidorFalso(rutas: RutasFalsas, almacen = almacenMemoria()) {
  const fetchFalso = vi.fn<typeof fetch>(async (entrada, init = {}) => {
    const url = new URL(String(entrada));
    const clave = `${init.method ?? 'GET'} ${url.pathname.replace(/^\/v1/, '')}`;
    const manejador = rutas[clave] ?? buscarConParametros(rutas, clave);
    if (!manejador) return error('NO_ENCONTRADO', `Ruta no simulada: ${clave}`, 404);
    const cuerpo = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    return manejador(cuerpo, init, url);
  });
  const alExpirar = vi.fn();
  const cliente = crearClienteApi({ baseUrl: 'http://api.prueba/v1', fetch: fetchFalso, almacen, alExpirar });
  return { cliente, fetch: fetchFalso, almacen, alExpirar };
}

export const ahora = () => Math.floor(Date.now() / 1000);

export function perfilDePrueba(extra: Partial<Perfil> = {}): Perfil {
  return {
    id: 'a0000000-0000-4000-8000-000000000003',
    usuario: 'cajero1',
    nombre: 'Carlos Cajero',
    rol: 'cajero',
    activo: true,
    debe_cambiar_clave: false,
    creado_en: '2026-12-01T12:00:00Z',
    ...extra,
  };
}

export const tokensDePrueba = () => ({ access_token: 'A1', refresh_token: 'R1', expira_en: ahora() + 3600 });
