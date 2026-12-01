import { expect, test, type Page } from '@playwright/test';
import { crearUsuario, entrar, esperarTitulo } from './ayudas';

/**
 * Tema claro y oscuro de punta a punta (NFR-14, design.md §17.6): sigue al dispositivo, se elige en el menú,
 * se recuerda al recargar sin pasar por el otro tema, y "Sistema" vuelve a seguir al dispositivo.
 */

/** Registra el data-tema que hay en el momento en que aparece <body>: antes de que corra el bundle de la app. */
async function registrarTemaInicial(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { temaInicial?: string | null };
    // Cuando corre este script, <html> todavía no existe: se observa todo el documento.
    new MutationObserver((_, obs) => {
      if (document.body) {
        w.temaInicial = document.documentElement.getAttribute('data-tema');
        obs.disconnect();
      }
    }).observe(document, { childList: true, subtree: true });
  });
}
const temaInicial = (page: Page) => page.evaluate(() => (window as unknown as { temaInicial?: string | null }).temaInicial);
const tema = (page: Page) => page.locator('html').getAttribute('data-tema');
const fondoBody = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

async function abrirMenu(page: Page) {
  const menu = page.getByRole('button', { name: 'Menú' });
  if (await menu.isVisible()) await menu.click();
  return page.getByRole('navigation', { name: 'Menú principal' }).getByRole('radiogroup', { name: 'Tema' });
}
async function cerrarMenu(page: Page) {
  if (await page.getByRole('dialog', { name: 'Menú' }).isVisible()) await page.keyboard.press('Escape');
}

test('sigue al dispositivo antes de pintar (NFR-14.2, NFR-14.5)', async ({ page }) => {
  await registrarTemaInicial(page);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/login');
  await esperarTitulo(page, 'Caja');
  expect(await temaInicial(page)).toBe('claro');
  expect(await tema(page)).toBe('claro');
  expect(await fondoBody(page)).toBe('rgb(246, 245, 250)');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#f6f5fa');

  // El dispositivo cambia con la app abierta: cambia sin recargar.
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'oscuro');
  expect(await fondoBody(page)).toBe('rgb(11, 12, 14)');
});

test('la elección del menú se recuerda al recargar, sin pasar por el otro tema (NFR-14.3..5)', async ({ page }, info) => {
  const usuario = `cajtema${info.project.name}${Date.now().toString(36)}`;
  await crearUsuario(usuario, 'cajero', 'clave1234', false);
  await registrarTemaInicial(page);
  await page.emulateMedia({ colorScheme: 'light' });
  await entrar(page, usuario, 'clave1234');
  await esperarTitulo(page, 'Abrir turno');

  let grupo = await abrirMenu(page);
  await expect(grupo.getByRole('radio', { name: 'Sistema' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('Ahora: claro')).toBeVisible();
  await grupo.getByRole('radio', { name: 'Oscuro' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'oscuro');
  await cerrarMenu(page);

  await page.reload();
  await esperarTitulo(page, 'Abrir turno');
  expect(await temaInicial(page)).toBe('oscuro');
  expect(await tema(page)).toBe('oscuro');

  // Volver a "Sistema" retoma el tema del dispositivo (claro).
  grupo = await abrirMenu(page);
  await expect(grupo.getByRole('radio', { name: 'Oscuro' })).toHaveAttribute('aria-checked', 'true');
  await grupo.getByRole('radio', { name: 'Sistema' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'claro');
  await cerrarMenu(page);
  await page.reload();
  await esperarTitulo(page, 'Abrir turno');
  expect(await temaInicial(page)).toBe('claro');
});
