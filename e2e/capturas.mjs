// Capturas de pantalla para revisar el diseño (no es una prueba). Uso:
//   node e2e/capturas.mjs <carpeta-salida>
// Requiere la API (8787) y la web (4173) corriendo, y Supabase local con la semilla.
import { chromium, devices } from '@playwright/test';

const salida = process.argv[2] ?? 'capturas';
const BASE = 'http://localhost:4173';

async function entrarYAbrirTurno(page) {
  await page.goto(`${BASE}/login`);
  await page.getByLabel('Usuario').fill('cajero1');
  await page.getByLabel('Contraseña', { exact: true }).fill('clave1234');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  const venta = page.getByRole('heading', { level: 1, name: 'Venta' });
  const abrir = page.getByRole('heading', { level: 1, name: 'Abrir turno' });
  await venta.or(abrir).waitFor();
  if (await abrir.isVisible()) {
    await page.getByLabel('Base en efectivo').fill('50000');
    await page.getByRole('button', { name: 'Abrir turno' }).click();
    await venta.waitFor();
  }
  await page.waitForLoadState('networkidle');
}

async function agregarAlgunos(page) {
  const tarjetas = page.getByRole('region', { name: 'Productos' }).getByRole('button', { name: /^Agregar / });
  await tarjetas.nth(0).click();
  await tarjetas.nth(0).click();
  await tarjetas.nth(2).click();
  await tarjetas.nth(5).click();
}

const navegador = await chromium.launch();

// Escritorio
{
  const ctx = await navegador.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await entrarYAbrirTurno(page);
  await page.screenshot({ path: `${salida}/escritorio-venta-vacia.png` });
  await agregarAlgunos(page);
  await page.screenshot({ path: `${salida}/escritorio-venta-carrito.png` });
  await page.getByRole('button', { name: 'Cobrar' }).click();
  await page.getByRole('dialog', { name: 'Cobrar' }).waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${salida}/escritorio-cobro.png` });
  await page.keyboard.press('Escape');
  await page.goto(`${BASE}/mi-turno`);
  await page.getByRole('heading', { level: 1, name: 'Mi turno' }).waitFor();
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: `${salida}/escritorio-mi-turno.png` });
  await page.goto(`${BASE}/turno/cerrar`);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.screenshot({ path: `${salida}/escritorio-cerrar-turno.png` });
  await ctx.close();
}

// Login y pantallas del admin
{
  const ctx = await navegador.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.getByLabel('Usuario').waitFor();
  await page.screenshot({ path: `${salida}/escritorio-login.png` });
  await page.getByLabel('Usuario').fill('admin1');
  await page.getByLabel('Contraseña', { exact: true }).fill('clave1234');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  for (const [ruta, nombre] of [
    ['/admin/tablero', 'tablero'],
    ['/admin/turnos', 'turnos'],
    ['/admin/pendientes', 'pendientes'],
    ['/admin/productos', 'productos'],
    ['/admin/exportar', 'exportar'],
    ['/admin/auditoria', 'auditoria'],
  ]) {
    await page.goto(`${BASE}${ruta}`);
    await page.getByRole('heading', { level: 1 }).waitFor();
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: `${salida}/admin-${nombre}.png` });
  }
  await ctx.close();
}

// Celular
{
  const ctx = await navegador.newContext({ ...devices['iPhone 13'] });
  const page = await ctx.newPage();
  await entrarYAbrirTurno(page);
  await agregarAlgunos(page);
  await page.screenshot({ path: `${salida}/celular-venta.png` });
  await page.getByRole('button', { name: /Ver carrito/ }).click();
  await page.getByRole('dialog', { name: 'Carrito' }).waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${salida}/celular-carrito.png` });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Menú' }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${salida}/celular-menu.png` });
  await ctx.close();
}

await navegador.close();
console.log(`Capturas en ${salida}`);
