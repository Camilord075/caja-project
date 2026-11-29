import { execSync } from 'node:child_process';

/** Verifica Supabase local y deja la base de datos limpia (migraciones + semilla). */
export default function globalSetup() {
  try {
    execSync('npx supabase status', { stdio: 'ignore' });
  } catch {
    throw new Error('Supabase local no está corriendo. Ejecuta: npx supabase start');
  }
  execSync('npx supabase db reset', { stdio: 'ignore' });
}
