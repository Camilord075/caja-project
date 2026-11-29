import { execSync } from 'node:child_process';

/**
 * Lee las llaves del Supabase local (`supabase status`) para las pruebas de integración.
 * Si Supabase no está arriba, las pruebas que lo necesitan fallarán con un mensaje claro.
 */
export default function () {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  try {
    const salida = execSync('npx supabase status -o json', { cwd: '..', stdio: ['ignore', 'pipe', 'ignore'] }).toString();
    const estado = JSON.parse(salida) as Record<string, string>;
    process.env.SUPABASE_URL = estado.API_URL;
    process.env.SUPABASE_ANON_KEY = estado.ANON_KEY;
    process.env.SUPABASE_SERVICE_ROLE_KEY = estado.SERVICE_ROLE_KEY;
  } catch {
    console.warn('⚠ Supabase local no está corriendo (npx supabase start). Las pruebas de integración fallarán.');
  }
}
