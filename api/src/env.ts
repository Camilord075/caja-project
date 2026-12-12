import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@caja/shared/database';
import type { Perfil } from '@caja/shared/tipos';

/** Variables y secretos del Worker (wrangler.toml + `wrangler secret put`). */
export interface Bindings {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  /** Orígenes de la web separados por coma. */
  ORIGENES_PERMITIDOS: string;
  /** Web Push (§19.4): sin estas llaves no se envía push, pero la campana sigue funcionando. */
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  /** Contacto para los servicios push (https: o mailto:), sin datos personales. */
  VAPID_SUBJECT?: string;
}

export type ClienteDb = SupabaseClient<Database>;

/** Valores que los middleware dejan en el contexto de cada petición. */
export interface Variables {
  token: string;
  db: ClienteDb;
  perfil: Perfil;
}

export interface Entorno {
  Bindings: Bindings;
  Variables: Variables;
}
