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

/** El selector de tema está arriba a la derecha, fuera del menú (NFR-14.3). */
const selector = (page: Page) => page.getByRole('radiogroup', { name: 'Tema' });

/** En el celular el tema es un botón que abre un menú (NFR-14.3 [CAMBIO tras la fase 14]); en escritorio, el radiogroup. */
async function enCelular(page: Page) {
  return page.getByRole('button', { name: /^Tema:/ }).isVisible();
}
async function esperarElegido(page: Page, nombre: string, titulo?: string) {
  if (await enCelular(page)) {
    const boton = page.getByRole('button', { name: `Tema: ${nombre}` });
    await expect(boton).toBeVisible();
    if (titulo) await expect(boton).toHaveAttribute('title', titulo);
    return;
  }
  const opcion = selector(page).getByRole('radio', { name: nombre });
  await expect(opcion).toHaveAttribute('aria-checked', 'true');
  if (titulo) await expect(opcion).toHaveAttribute('title', titulo);
}
async function elegir(page: Page, nombre: string) {
  if (await enCelular(page)) {
    await page.getByRole('button', { name: /^Tema:/ }).click();
    await page.getByRole('menu', { name: 'Tema' }).getByRole('menuitemradio', { name: new RegExp(`^${nombre}`) }).click();
    await expect(page.getByRole('menu', { name: 'Tema' })).toHaveCount(0);
    return;
  }
  await selector(page).getByRole('radio', { name: nombre }).click();
}

test('sigue al dispositivo antes de pintar (NFR-14.2, NFR-14.5)', async ({ page }) => {
  await registrarTemaInicial(page);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/login');
  await esperarTitulo(page, 'Kioski');
  await expect(selector(page)).toBeVisible();
  expect(await temaInicial(page)).toBe('claro');
  expect(await tema(page)).toBe('claro');
  expect(await fondoBody(page)).toBe('rgb(246, 245, 250)');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#f6f5fa');

  // El dispositivo cambia con la app abierta: cambia sin recargar.
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'oscuro');
  expect(await fondoBody(page)).toBe('rgb(11, 12, 14)');
});

test('la elección del selector se recuerda al recargar, sin pasar por el otro tema (NFR-14.3..5)', async ({ page }, info) => {
  const usuario = `cajtema${info.project.name}${Date.now().toString(36)}`;
  await crearUsuario(usuario, 'cajero', 'clave1234', false);
  await registrarTemaInicial(page);
  await page.emulateMedia({ colorScheme: 'light' });
  await entrar(page, usuario, 'clave1234');
  await esperarTitulo(page, 'Abrir turno');

  await esperarElegido(page, 'Sistema', 'Sistema (ahora claro)');
  await elegir(page, 'Oscuro');
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'oscuro');

  await page.reload();
  await esperarTitulo(page, 'Abrir turno');
  expect(await temaInicial(page)).toBe('oscuro');
  expect(await tema(page)).toBe('oscuro');

  // Volver a "Sistema" retoma el tema del dispositivo (claro).
  await esperarElegido(page, 'Oscuro');
  await elegir(page, 'Sistema');
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'claro');
  await page.reload();
  await esperarTitulo(page, 'Abrir turno');
  expect(await temaInicial(page)).toBe('claro');
});
