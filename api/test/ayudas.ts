import { createClient } from '@supabase/supabase-js';
import type { Database } from '@caja/shared/database';
import type { Rol } from '@caja/shared/tipos';
import { usuarioACorreo } from '@caja/shared/usuario';
import { crearApp } from '../src/app';
import type { Bindings } from '../src/env';

/** Variables de entorno para las pruebas: las llena global-setup.ts con `supabase status`. */
export function envPrueba(extra: Partial<Bindings> = {}): Bindings {
  return {
    SUPABASE_URL: process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321',
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY ?? 'anon-de-prueba',
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY ?? 'servicio-de-prueba',
    ORIGENES_PERMITIDOS: 'http://localhost:5173,http://localhost:4173',
    ...extra,
  };
}

/** Cliente con la llave de servicio, solo para preparar datos de prueba. */
export function servicio() {
  const env = envPrueba();
  return createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

let contador = 0;
/** Nombre de usuario único por ejecución (cumple ^[a-z0-9._-]{3,30}$). */
export function usuarioUnico(prefijo = 'u'): string {
  contador += 1;
  return `${prefijo}${Date.now().toString(36)}${contador}`.slice(0, 30);
}

export interface UsuarioPrueba {
  id: string;
  usuario: string;
  clave: string;
}

/** Crea un usuario real en el Supabase local (Auth + perfil por el trigger). */
export async function crearUsuario(opciones: {
  rol?: Rol;
  activo?: boolean;
  debeCambiar?: boolean;
  baneado?: boolean;
  clave?: string;
} = {}): Promise<UsuarioPrueba> {
  const { rol = 'cajero', activo = true, debeCambiar = false, baneado = false, clave = 'clave1234' } = opciones;
  const usuario = usuarioUnico(rol.slice(0, 3));
  const sb = servicio();
  const { data, error } = await sb.auth.admin.createUser({
    email: usuarioACorreo(usuario),
    password: clave,
    email_confirm: true,
    app_metadata: { usuario, nombre: `Prueba ${usuario}`, rol },
  });
  if (error || !data.user) throw new Error(`No se pudo crear el usuario de prueba: ${error?.message}`);
  const id = data.user.id;
  const { error: e2 } = await sb.from('perfiles').update({ activo, debe_cambiar_clave: debeCambiar }).eq('id', id);
  if (e2) throw new Error(`No se pudo ajustar el perfil: ${e2.message}`);
  if (baneado) await sb.auth.admin.updateUserById(id, { ban_duration: '876000h' });
  return { id, usuario, clave };
}

export const app = crearApp();

/** Hace una petición JSON a la app con el entorno de prueba. */
export async function pedir(
  metodo: string,
  ruta: string,
  opciones: {
    token?: string;
    cuerpo?: unknown;
    cabeceras?: Record<string, string>;
    /** Variables extra del Worker (por ejemplo, llaves VAPID). */
    env?: Partial<Bindings>;
    /** Contexto de ejecución del Worker (waitUntil); sin él, el trabajo de fondo se espera. */
    ctx?: { waitUntil(p: Promise<unknown>): void; passThroughOnException(): void };
  } = {},
) {
  const headers: Record<string, string> = { ...opciones.cabeceras };
  if (opciones.cuerpo !== undefined) headers['Content-Type'] = 'application/json';
  if (opciones.token) headers.Authorization = `Bearer ${opciones.token}`;
  const r = await app.request(
    `/v1${ruta}`,
    { method: metodo, headers, body: opciones.cuerpo === undefined ? undefined : JSON.stringify(opciones.cuerpo) },
    envPrueba(opciones.env),
    opciones.ctx as never,
  );
  const texto = await r.text();
  return { status: r.status, cuerpo: texto ? JSON.parse(texto) : null, headers: r.headers };
}

/** Inicia sesión por la API y devuelve los tokens. */
export async function entrar(u: UsuarioPrueba) {
  const r = await pedir('POST', '/auth/login', { cuerpo: { usuario: u.usuario, clave: u.clave } });
  if (r.status !== 200) throw new Error(`Login falló (${r.status}): ${JSON.stringify(r.cuerpo)}`);
  return r.cuerpo as { access_token: string; refresh_token: string; expira_en: number };
}

/** Petición con cuerpo binario (fotos). */
export async function pedirBinario(metodo: string, ruta: string, token: string, bytes: Uint8Array, tipo: string) {
  const r = await app.request(
    `/v1${ruta}`,
    { method: metodo, headers: { Authorization: `Bearer ${token}`, 'Content-Type': tipo }, body: new Blob([bytes as BlobPart], { type: tipo }) },
    envPrueba(),
  );
  const texto = await r.text();
  return { status: r.status, cuerpo: texto ? JSON.parse(texto) : null };
}

/** Bytes con la firma de un WebP (RIFF....WEBP) o un JPEG (FF D8 FF), suficientes para las pruebas. */
export function imagenFalsa(tipo: 'webp' | 'jpeg', tamano = 2048): Uint8Array {
  const b = new Uint8Array(tamano).fill(7);
  if (tipo === 'webp') {
    b.set([0x52, 0x49, 0x46, 0x46], 0);
    b.set([0x57, 0x45, 0x42, 0x50], 8);
  } else {
    b.set([0xff, 0xd8, 0xff, 0xe0], 0);
  }
  return b;
}

/** Cliente de Supabase con el JWT de un usuario (para preparar datos llamando RPC como él). */
export function clienteDe(token: string) {
  const env = envPrueba();
  return createClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}
