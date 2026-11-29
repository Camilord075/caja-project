import { expect, test, type Page } from '@playwright/test';
import { crearProducto, crearUsuario, entrar, esperarTitulo } from './ayudas';

/**
 * Precio de rebaja de punta a punta (VENTA-08, REP-02.5, AUD-01, design.md §14.6):
 * 2 unidades a precio establecido + dos rebajas distintas → tres líneas → cobro → detalle, auditoría y tablero.
 */
test.setTimeout(120_000);

const n = (s: string | null) => (s ?? '').replace(/\u00a0/g, ' ');

async function agregarConRebaja(page: Page, producto: string, precio: string) {
  await page.getByRole('button', { name: `Rebaja para ${producto}` }).click();
  const dialogo = page.getByRole('dialog', { name: 'Rebaja' });
  await dialogo.getByLabel('Precio de rebaja').fill(precio);
  await dialogo.getByRole('button', { name: 'Agregar' }).click();
  await expect(dialogo).toBeHidden();
}

test('venta con rebajas por unidad, auditada y en el tablero', async ({ page, browser }, info) => {
  const sufijo = `${info.project.name}${Date.now().toString(36)}`;
  const producto = `Arepa ${sufijo}`;
  await crearProducto(producto, 5000);
  await crearUsuario(`cajreb${sufijo}`, 'cajero', 'clave1234', false);
  await crearUsuario(`admreb${sufijo}`, 'admin', 'clave1234', false);

  // Cajero: abre turno y filtra el producto
  await entrar(page, `cajreb${sufijo}`, 'clave1234');
  await esperarTitulo(page, 'Abrir turno');
  await page.getByLabel('Base en efectivo').fill('0');
  await page.getByRole('button', { name: 'Abrir turno' }).click();
  await esperarTitulo(page, 'Venta');
  await page.getByLabel('Buscar producto').fill(producto);

  // 2 a precio establecido
  const tarjeta = page.getByRole('button', { name: new RegExp(`^Agregar ${producto},`) });
  await tarjeta.click();
  await tarjeta.click();

  // Más del 40 % no se puede agregar (VENTA-08.5)
  await page.getByRole('button', { name: `Rebaja para ${producto}` }).click();
  const dialogo = page.getByRole('dialog', { name: 'Rebaja' });
  await dialogo.getByLabel('Precio de rebaja').fill('2999');
  await expect(dialogo.getByText('Fuera del rango permitido.')).toBeVisible();
  await expect(dialogo.getByRole('button', { name: 'Agregar' })).toBeDisabled();
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();

  // Dos rebajas distintas
  await agregarConRebaja(page, producto, '4000');
  await agregarConRebaja(page, producto, '3500');
  await expect(tarjeta).toContainText('4');

  // Tres líneas en el carrito (VENTA-08.4)
  const verCarrito = page.getByRole('button', { name: /Ver carrito/ });
  const esCelular = await verCarrito.isVisible();
  if (esCelular) await verCarrito.click();
  const carrito = page.getByRole('region', { name: 'Carrito' });
  await expect(carrito.getByRole('listitem')).toHaveCount(3);
  await expect(carrito.getByLabel(`Cantidad de ${producto}`, { exact: true })).toHaveValue('2');
  await expect(carrito.getByLabel(new RegExp(`Cantidad de ${producto} \\(rebaja \\$.4\\.000\\)`))).toHaveValue('1');
  await expect(carrito.getByLabel(new RegExp(`Cantidad de ${producto} \\(rebaja \\$.3\\.500\\)`))).toHaveValue('1');
  if (esCelular) await page.keyboard.press('Escape');
  expect(n(await page.getByTestId('total-venta').textContent())).toContain('17.500');

  // Cobro: muestra lo rebajado y confirma
  await page.getByRole('button', { name: 'Cobrar' }).click();
  const cobro = page.getByRole('dialog', { name: 'Cobrar' });
  await expect(cobro.getByTestId('rebajado-cobro')).toHaveText(/Rebajas −\$\s2\.500/);
  await cobro.getByRole('button', { name: 'Confirmar cobro' }).click();
  await expect(cobro).toBeHidden();
  const aviso = await page.getByText(/Venta #\d+ registrada/).last().textContent();
  const numero = Number(/#(\d+)/.exec(aviso ?? '')![1]);

  // Detalle de la venta
  await page.goto('/mi-turno');
  await esperarTitulo(page, 'Mi turno');
  await page.getByRole('list', { name: 'Ventas del turno' }).getByRole('button', { name: new RegExp(`Venta #${numero}\\b`) }).click();
  const detalle = page.getByRole('dialog', { name: `Venta #${numero}` });
  await expect(detalle.getByRole('list', { name: 'Productos de la venta' }).getByRole('listitem')).toHaveCount(3);
  await expect(detalle.getByText('Rebaja', { exact: true })).toHaveCount(2);
  expect(n(await detalle.getByTestId('total-detalle').textContent())).toBe('$ 17.500');

  // Admin: auditoría y tablero
  const adminCtx = await browser.newContext({ ...info.project.use });
  const adm = await adminCtx.newPage();
  await entrar(adm, `admreb${sufijo}`, 'clave1234');
  await adm.waitForURL((u) => !u.pathname.startsWith('/login'));
  await adm.goto('/admin/auditoria');
  await esperarTitulo(adm, 'Auditoría');
  await adm.getByLabel('Acción').selectOption({ label: 'Venta con rebaja' });
  const fila = adm.getByRole('listitem').filter({ hasText: `Venta #${numero} con rebaja` });
  await expect(fila).toBeVisible();
  expect(n(await fila.textContent())).toContain(`${producto} ×1 a $ 4.000 (antes $ 5.000, −20 %)`);
  expect(n(await fila.textContent())).toContain(`${producto} ×1 a $ 3.500 (antes $ 5.000, −30 %)`);

  await adm.goto('/admin/tablero');
  await esperarTitulo(adm, 'Tablero');
  const kpi = adm.getByTestId('kpi-rebajas');
  await expect(kpi).toBeVisible();
  const unidades = Number(/(\d+) unidad/.exec(n(await kpi.textContent()))?.[1] ?? 0);
  expect(unidades).toBeGreaterThanOrEqual(2);
  await adminCtx.close();
});
