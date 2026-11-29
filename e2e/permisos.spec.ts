import { expect, test } from '@playwright/test';
import { crearUsuario, entrar, esperarTitulo } from './ayudas';

test.describe('acceso por rol (AUTH-02, AUTH-04)', () => {
  test('el cajero entra y, sin turno, llega a abrir turno', async ({ page }) => {
    await entrar(page, 'cajero1', 'clave1234');
    await esperarTitulo(page, 'Abrir turno');
    await expect(page).toHaveURL(/\/turno\/abrir$/);
  });

  test('un cajero que navega a /admin es redirigido a su inicio', async ({ page }) => {
    await entrar(page, 'cajero1', 'clave1234');
    await esperarTitulo(page, 'Abrir turno');
    await page.goto('/admin/tablero');
    await esperarTitulo(page, 'Abrir turno');
    await expect(page).toHaveURL(/\/turno\/abrir$/);
  });

  test('el admin llega a pendientes', async ({ page }) => {
    await entrar(page, 'admin1', 'clave1234');
    await esperarTitulo(page, 'Pendientes');
  });

  test('con clave temporal se obliga a cambiarla antes de usar la app', async ({ page }, info) => {
    const usuario = `e2e${info.project.name.slice(0, 3)}${Date.now().toString(36)}`;
    await crearUsuario(usuario, 'cajero', 'temporal1');
    await entrar(page, usuario, 'temporal1');
    await esperarTitulo(page, 'Cambiar contraseña');

    await page.goto('/mi-turno');
    await esperarTitulo(page, 'Cambiar contraseña');

    await page.getByLabel('Contraseña actual').fill('temporal1');
    await page.getByLabel('Nueva contraseña', { exact: true }).fill('nuevaClave9');
    await page.getByLabel('Repite la nueva contraseña').fill('nuevaClave9');
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();
    await esperarTitulo(page, 'Abrir turno');

    // La clave nueva funciona en un nuevo inicio de sesión
    await page.context().clearCookies();
    await page.evaluate(() => localStorage.clear());
    await entrar(page, usuario, 'nuevaClave9');
    await esperarTitulo(page, 'Abrir turno');
  });
});

test('la app solo habla con la API; de Supabase solo descarga fotos públicas (NFR-11.1, NFR-11.2)', async ({ page }) => {
  const aSupabase: string[] = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.port === '54321') aSupabase.push(url.pathname);
  });
  await entrar(page, 'admin1', 'clave1234');
  await esperarTitulo(page, 'Pendientes');
  for (const ruta of ['/admin/productos', '/admin/tablero', '/admin/turnos', '/admin/auditoria']) {
    await page.goto(ruta);
    await page.waitForLoadState('networkidle');
  }
  expect(aSupabase.every((p) => p.startsWith('/storage/v1/object/public/productos/'))).toBe(true);
});
