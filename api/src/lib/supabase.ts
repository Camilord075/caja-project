import { createClient } from '@supabase/supabase-js';
import type { Database } from '@caja/shared/database';
import type { Bindings, ClienteDb } from '../env';

const opcionesAuth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } as const;

/**
 * Cliente con el JWT del usuario: RLS y auth.uid() aplican en Postgres (design.md A2).
 * Se usa para todas las RPC, los select y Storage.
 */
export function clienteUsuario(env: Bindings, token: string): ClienteDb {
  return createClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: opcionesAuth,
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

/** Cliente anónimo: solo para iniciar sesión y refrescar tokens. */
export function clienteAnon(env: Bindings): ClienteDb {
  return createClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { auth: opcionesAuth });
}

/**
 * Cliente con la llave de servicio. SOLO para usuarios, cambio de clave y leer las suscripciones
 * push de los destinatarios de una solicitud recién creada (lib/notificar.ts), siempre después
 * de verificar al llamador (NFR-11.4 [CAMBIO: NOTIF]).
 */
export function clienteServicio(env: Bindings): ClienteDb {
  return createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: opcionesAuth });
}
