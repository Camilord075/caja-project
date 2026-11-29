import { execSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { expect, type Page } from '@playwright/test';

let servicio: ReturnType<typeof createClient> | null = null;

/** Cliente con la llave de servicio del Supabase local, solo para preparar datos. */
function clienteServicio() {
  if (!servicio) {
    const estado = JSON.parse(execSync('npx supabase status -o json', { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
    servicio = createClient(estado.API_URL, estado.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  }
  return servicio;
}

/** Crea un usuario directamente (como lo haría el superadmin), opcionalmente con clave temporal. */
export async function crearUsuario(usuario: string, rol: 'cajero' | 'admin' | 'superadmin', clave: string, debeCambiar = true) {
  const sb = clienteServicio();
  const { data, error } = await sb.auth.admin.createUser({
    email: `${usuario}@negocio.local`,
    password: clave,
    email_confirm: true,
    app_metadata: { usuario, nombre: `E2E ${usuario}`, rol },
  });
  if (error) throw error;
  if (!debeCambiar) await sb.from('perfiles').update({ debe_cambiar_clave: false } as never).eq('id', data.user.id);
  return data.user.id;
}

export async function entrar(page: Page, usuario: string, clave: string) {
  await page.goto('/login');
  await page.getByLabel('Usuario').fill(usuario);
  await page.getByLabel('Contraseña', { exact: true }).fill(clave);
  await page.getByRole('button', { name: 'Ingresar' }).click();
}

export async function esperarTitulo(page: Page, titulo: string) {
  await expect(page.getByRole('heading', { level: 1, name: titulo })).toBeVisible();
}
