#!/usr/bin/env node
// Prepara la configuración para desarrollo LOCAL (no se usa en producción):
//   - api/.dev.vars con las llaves de demostración del Supabase local (`npx supabase status`)
//   - web/.env.local con la URL de la API local
// No sobrescribe archivos que ya existan. Ambos están en .gitignore.
import { execSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';

const devVars = new URL('../api/.dev.vars', import.meta.url);
const envWeb = new URL('../web/.env.local', import.meta.url);

if (!existsSync(devVars)) {
  let estado;
  try {
    estado = JSON.parse(execSync('npx supabase status -o json', { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
  } catch {
    console.error('Supabase local no está corriendo. Ejecuta primero: npx supabase start');
    process.exit(1);
  }
  writeFileSync(
    devVars,
    `# Llaves del Supabase LOCAL (de demostración). No usar en producción.\nSUPABASE_URL=${estado.API_URL}\nSUPABASE_ANON_KEY=${estado.ANON_KEY}\nSUPABASE_SERVICE_ROLE_KEY=${estado.SERVICE_ROLE_KEY}\n`,
  );
  console.log('✔ api/.dev.vars creado con las llaves del Supabase local.');
} else {
  console.log('• api/.dev.vars ya existe: no se modificó.');
}

if (!existsSync(envWeb)) {
  writeFileSync(envWeb, 'VITE_API_URL=http://localhost:8787/v1\n');
  console.log('✔ web/.env.local creado.');
} else {
  console.log('• web/.env.local ya existe: no se modificó.');
}
