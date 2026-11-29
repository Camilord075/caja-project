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
