import { expect, test } from '@playwright/test';
import { esperarTitulo } from './ayudas';

test('la PWA registra su service worker y expone un manifiesto instalable (NFR-02.1)', async ({ page }) => {
  await page.goto('/login');
  await esperarTitulo(page, 'Kioski');
  const registrado = await page.evaluate(async () => {
    const r = await navigator.serviceWorker.ready;
    return Boolean(r.active);
  });
  expect(registrado).toBe(true);
  const manifiesto = await (await page.request.get('/manifest.webmanifest')).json();
  expect(manifiesto).toMatchObject({ display: 'standalone', lang: 'es-CO', start_url: '/' });
  expect(manifiesto.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
  expect(manifiesto.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true);
});

test('se puede entrar y navegar con teclado en escritorio (NFR-05.3)', async ({ page }, info) => {
  test.skip(info.project.name !== 'escritorio', 'navegación con teclado en escritorio');
  await page.goto('/login');
  await esperarTitulo(page, 'Kioski');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Usuario')).toBeFocused();
  await page.keyboard.type('admin1');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Contraseña')).toBeFocused();
  await page.keyboard.type('clave1234');
  await page.keyboard.press('Enter');
  await esperarTitulo(page, 'Pendientes');

  // Recorre el menú con Tab hasta Productos y entra con Enter
  const productos = page.getByRole('navigation', { name: 'Menú principal' }).getByRole('link', { name: 'Productos' });
  for (let i = 0; i < 20 && !(await productos.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(productos).toBeFocused();
  // El foco se ve: el contorno no es "none"
  expect(await productos.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none');
  await page.keyboard.press('Enter');
  await esperarTitulo(page, 'Productos');
});
