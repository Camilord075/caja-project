// Prepara api/.dev.vars con las llaves del Supabase LOCAL (de demostración) si no existe.
// Nunca se usa con llaves de producción. api/.dev.vars está en .gitignore.
import { execSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';

const destino = new URL('../api/.dev.vars', import.meta.url);
if (!existsSync(destino)) {
  const estado = JSON.parse(execSync('npx supabase status -o json', { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
  writeFileSync(
    destino,
    `SUPABASE_URL=${estado.API_URL}\nSUPABASE_ANON_KEY=${estado.ANON_KEY}\nSUPABASE_SERVICE_ROLE_KEY=${estado.SERVICE_ROLE_KEY}\n`,
  );
  console.log('api/.dev.vars creado con las llaves del Supabase local.');
}
