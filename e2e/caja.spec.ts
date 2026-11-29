import { expect, test, type Page } from '@playwright/test';
import { entrar, esperarTitulo } from './ayudas';

// Fase 3 (TURNO, VENTA): turno completo de un cajero con efectivo, transferencia y pago mixto, y cierre ciego.

async function agregar(page: Page, producto: string, veces = 1) {
  const boton = page.getByRole('button', { name: new RegExp(`^Agregar ${producto},`) });
  for (let i = 0; i < veces; i++) await boton.click();
}

async function esperarVentaRegistrada(page: Page) {
  await expect(page.getByRole('dialog', { name: 'Cobrar' })).toBeHidden();
  await expect(page.getByText(/Venta #\d+ registrada/).last()).toBeVisible();
}

test('turno del cajero: abre, vende con tres formas de pago y cierra a ciegas', async ({ page }, info) => {
  const cajero = info.project.name === 'movil' ? 'cajero1' : 'cajero2';
  await entrar(page, cajero, 'clave1234');
  await esperarTitulo(page, 'Abrir turno');
  await page.getByLabel('Base en efectivo').fill('50000');
  await page.getByRole('button', { name: 'Abrir turno' }).click();
  await esperarTitulo(page, 'Venta');

  // 1. Efectivo: 2 arepas = $10.000, paga con $20.000 → cambio $10.000 (VENTA-02.2, VENTA-05)
  const inicio = Date.now();
  await agregar(page, 'Arepa con queso', 2);
  await page.getByRole('button', { name: 'Cobrar' }).click();
  const cobro = page.getByRole('dialog', { name: 'Cobrar' });
  await cobro.getByRole('group', { name: 'Billetes' }).getByRole('button', { name: /20\.000/ }).click();
  await expect(cobro.getByTestId('cambio')).toHaveText(/Cambio: \$\s10\.000/);
  await cobro.getByRole('button', { name: 'Confirmar cobro' }).click();
  await esperarVentaRegistrada(page);
  expect(Date.now() - inicio, 'un cobro típico tarda menos de 15 s').toBeLessThan(15_000);

  // 2. Transferencia Nequi: 2 jugos = $8.000
  await agregar(page, 'Jugo de limón', 2);
  await page.getByRole('button', { name: 'Cobrar' }).click();
  await cobro.getByLabel('Método del pago 1').selectOption('transferencia');
  await cobro.getByLabel('Tipo de transferencia del pago 1').selectOption('nequi');
  await cobro.getByLabel('Referencia del pago 1 (opcional)').fill('NQ-123');
  await cobro.getByRole('button', { name: 'Confirmar cobro' }).click();
  await esperarVentaRegistrada(page);

  // 3. Mixto: $15.000 = $5.000 efectivo + $10.000 datáfono (VENTA-03)
  await agregar(page, 'Torta de chocolate');
  await agregar(page, 'Brownie');
  await agregar(page, 'Tinto');
  await agregar(page, 'Gaseosa 400 ml');
  await page.getByRole('button', { name: 'Cobrar' }).click();
  await expect(cobro.getByTestId('total-cobro')).toHaveText(/15\.000/);
  await cobro.getByLabel('Monto del pago 1').fill('5000');
  await cobro.getByRole('button', { name: 'Agregar otro método' }).click();
  await cobro.getByLabel('Método del pago 2').selectOption('datafono');
  await expect(cobro.getByLabel('Monto del pago 2')).toHaveValue('10.000');
  await cobro.getByRole('button', { name: 'Exacto' }).click();
  await cobro.getByRole('button', { name: 'Confirmar cobro' }).click();
  await esperarVentaRegistrada(page);

  // Mi turno: total general sin esperado (TURNO-03.1)
  await page.goto('/mi-turno');
  await esperarTitulo(page, 'Mi turno');
  await expect(page.getByTestId('total-general')).toHaveText(/33\.000/);
  await expect(page.getByText(/esperado/i)).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Ventas del turno' }).getByRole('listitem')).toHaveCount(3);

  // Cierre ciego: 50.000 + 10.000 + 5.000 = 65.000 esperado
  await page.getByRole('link', { name: 'Cerrar turno' }).click();
  await esperarTitulo(page, 'Cerrar turno');
  await expect(page.getByText(/esperado|65\.000/i)).toHaveCount(0);
  await page.getByLabel('Efectivo contado').fill('65500');
  await page.getByRole('button', { name: 'Cerrar turno' }).click();
  const confirmar = page.getByRole('dialog', { name: 'Confirmar cierre' });
  await expect(confirmar).toContainText(/65\.500/);
  await confirmar.getByRole('button', { name: 'Sí, cerrar turno' }).click();

  await esperarTitulo(page, 'Resumen del turno');
  const efectivo = page.getByRole('region', { name: 'Efectivo' });
  await expect(efectivo.getByTestId('esperado')).toContainText(/65\.000/);
  await expect(efectivo.getByTestId('contado')).toContainText(/65\.500/);
  await expect(efectivo.getByTestId('diferencia')).toContainText(/500/);
  await expect(efectivo.getByText('Sobrante')).toBeVisible();
  const otros = page.getByRole('region', { name: 'Otros medios de pago' });
  await expect(otros).toContainText(/Nequi\s*\$\s8\.000/);
  await expect(otros).toContainText(/Datáfono\s*\$\s10\.000/);

  // Tras cerrar ya no hay turno: el inicio vuelve a abrir turno (TURNO-01)
  await page.getByRole('link', { name: 'Abrir un nuevo turno' }).click();
  await esperarTitulo(page, 'Abrir turno');
});

test.describe('pantallas de caja a 360 px (NFR-02.2, VENTA-01.4)', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('venta y cobro sin scroll horizontal y con botones de al menos 44 px', async ({ page }, info) => {
    test.skip(info.project.name !== 'movil', 'basta con el proyecto móvil');
    const sinScrollHorizontal = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

    await entrar(page, 'cajero1', 'clave1234');
    await esperarTitulo(page, 'Abrir turno');
    await page.getByLabel('Base en efectivo').fill('0');
    await page.getByRole('button', { name: 'Abrir turno' }).click();
    await esperarTitulo(page, 'Venta');
    expect(await sinScrollHorizontal()).toBe(true);

    // Dos columnas de productos a 360 px
    const tarjetas = page.getByRole('region', { name: 'Productos' }).getByRole('button', { name: /^Agregar / });
    const [a, b] = [await tarjetas.nth(0).boundingBox(), await tarjetas.nth(1).boundingBox()];
    expect(a!.y).toBe(b!.y);
    expect(a!.height).toBeGreaterThanOrEqual(44);

    await tarjetas.nth(0).click();
    const cobrar = page.getByRole('button', { name: 'Cobrar' });
    expect((await cobrar.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await cobrar.click();
    const cobro = page.getByRole('dialog', { name: 'Cobrar' });
    await expect(cobro).toBeVisible();
    expect(await sinScrollHorizontal()).toBe(true);
    for (const boton of await cobro.getByRole('button').all()) {
      expect((await boton.boundingBox())!.height, await boton.textContent() ?? '').toBeGreaterThanOrEqual(44);
    }
    await cobro.getByRole('button', { name: 'Confirmar cobro' }).click();
    await expect(cobro).toBeHidden();

    // Cierra el turno para dejar al cajero listo para otras pruebas
    await page.goto('/turno/cerrar');
    await page.getByLabel('Efectivo contado').fill('0');
    await page.getByRole('button', { name: 'Cerrar turno' }).click();
    await page.getByRole('dialog', { name: 'Confirmar cierre' }).getByRole('button', { name: 'Sí, cerrar turno' }).click();
    await esperarTitulo(page, 'Resumen del turno');
    expect(await sinScrollHorizontal()).toBe(true);
  });
});
