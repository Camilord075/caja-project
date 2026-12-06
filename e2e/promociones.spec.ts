import { expect, test } from '@playwright/test';
import { crearProducto, crearUsuario, entrar, esperarTitulo } from './ayudas';

/**
 * Promociones de punta a punta (PROMO-01..05, design.md §18.7):
 * el admin configura la escala de pulseras y un 2x1 → el cajero vende 4 pulseras ($53.000) y toca una vez el 2x1
 * (2 por $15.000) → el cobro muestra el descuento → el detalle marca las promociones → el tablero suma el descuento.
 */
test.setTimeout(120_000);

const n = (s: string | null) => (s ?? '').replace(/\u00a0/g, ' ');

test('promociones configuradas por el admin y aplicadas en la venta', async ({ page, browser }, info) => {
  const sufijo = `${info.project.name}${Date.now().toString(36)}`;
  const pulsera = `Pulsera ${sufijo}`;
  const gorra = `Gorra ${sufijo}`;
  const idPulsera = await crearProducto(pulsera, 15000, `Promo ${sufijo}`);
  const idGorra = await crearProducto(gorra, 15000, `Promo ${sufijo}`);
  await crearUsuario(`cajpro${sufijo}`, 'cajero', 'clave1234', false);
  await crearUsuario(`admpro${sufijo}`, 'admin', 'clave1234', false);

  // ---------- Admin: escala de pulseras y 2x1 de gorras ----------
  const adminCtx = await browser.newContext({ ...info.project.use });
  const adm = await adminCtx.newPage();
  await entrar(adm, `admpro${sufijo}`, 'clave1234');
  await adm.waitForURL((u) => !u.pathname.startsWith('/login'));

  await adm.goto(`/admin/productos/${idPulsera}?pestana=promocion`);
  const panel = adm.getByRole('tabpanel', { name: 'Promoción' });
  await panel.getByRole('button', { name: 'Precio por cantidad' }).click();
  await panel.getByLabel('Cantidad de la fila 1').fill('2');
  await panel.getByLabel('Precio total de la fila 1').fill('28000');
  await panel.getByRole('button', { name: 'Agregar fila' }).click();
  await panel.getByLabel('Cantidad de la fila 2').fill('3');
  await panel.getByLabel('Precio total de la fila 2').fill('38000');
  // Las filas de la escala quedan alineadas: cantidad, precio y quitar empiezan a la misma altura y con la misma altura.
  for (const fila of [1, 2]) {
    const cajas = await Promise.all(
      [panel.getByLabel(`Cantidad de la fila ${fila}`), panel.getByLabel(`Precio total de la fila ${fila}`), panel.getByRole('button', { name: `Quitar fila ${fila}` })].map((l) =>
        l.boundingBox(),
      ),
    );
    expect(new Set(cajas.map((c) => Math.round(c!.y))).size, `fila ${fila}`).toBe(1);
    expect(new Set(cajas.map((c) => Math.round(c!.height))).size, `fila ${fila}`).toBe(1);
    // Nada se sale del panel en celular.
    const panelCaja = (await panel.boundingBox())!;
    expect(cajas.every((c) => c!.x + c!.width <= panelCaja.x + panelCaja.width + 0.5)).toBe(true);
  }
  const previa = panel.getByRole('table', { name: 'Vista previa' });
  expect(n(await previa.getByRole('row').nth(4).textContent())).toContain('$ 53.000');
  await panel.getByRole('button', { name: 'Guardar promoción' }).click();
  await expect(adm.getByText('Promoción guardada.')).toBeVisible();

  await adm.goto(`/admin/productos/${idGorra}?pestana=promocion`);
  const panel2 = adm.getByRole('tabpanel', { name: 'Promoción' });
  await panel2.getByRole('button', { name: 'Lleva N, paga M' }).click();
  await panel2.getByRole('button', { name: '2x1' }).click();
  await panel2.getByRole('button', { name: 'Guardar promoción' }).click();
  await expect(adm.getByText('Promoción guardada.')).toBeVisible();

  // ---------- Cajero: vende con las promociones ----------
  await entrar(page, `cajpro${sufijo}`, 'clave1234');
  await esperarTitulo(page, 'Abrir turno');
  await page.getByLabel('Base en efectivo').fill('0');
  await page.getByRole('button', { name: 'Abrir turno' }).click();
  await esperarTitulo(page, 'Venta');
  await page.getByLabel('Buscar producto').fill(sufijo);

  const tarjetaPulsera = page.getByRole('button', { name: new RegExp(`^Agregar ${pulsera},`) });
  await expect(tarjetaPulsera).toHaveAccessibleName(/promoción 3 por \$\s38\.000$/);
  for (let k = 0; k < 4; k++) await tarjetaPulsera.click();
  // Un toque en el 2x1 agrega 2 (PROMO-04.2)
  await page.getByRole('button', { name: new RegExp(`^Agregar ${gorra},`) }).click();

  const verCarrito = page.getByRole('button', { name: /Ver carrito/ });
  const esCelular = await verCarrito.isVisible();
  if (esCelular) await verCarrito.click();
  const carrito = page.getByRole('region', { name: 'Carrito' });
  await expect(carrito.getByLabel(`Cantidad de ${gorra}`)).toHaveValue('2');
  await expect(carrito.getByText('Promo', { exact: true })).toHaveCount(2);
  await expect(carrito.getByText(/3 por \$\s38\.000 \+ 1 × \$\s15\.000/)).toBeVisible();
  if (esCelular) await page.keyboard.press('Escape');
  expect(n(await page.getByTestId('total-venta').textContent())).toContain('68.000');

  await page.getByRole('button', { name: 'Cobrar' }).click();
  const cobro = page.getByRole('dialog', { name: 'Cobrar' });
  await expect(cobro.getByTestId('promocionado-cobro')).toHaveText(/Promociones −\$\s22\.000/);
  await cobro.getByRole('button', { name: 'Confirmar cobro' }).click();
  await expect(cobro).toBeHidden();
  const aviso = await page.getByText(/Venta #\d+ registrada/).last().textContent();
  const numero = Number(/#(\d+)/.exec(aviso ?? '')![1]);

  // Detalle de la venta (PROMO-04.7)
  await page.goto('/mi-turno');
  await esperarTitulo(page, 'Mi turno');
  await page.getByRole('list', { name: 'Ventas del turno' }).getByRole('button', { name: new RegExp(`Venta #${numero}\\b`) }).click();
  const detalle = page.getByRole('dialog', { name: `Venta #${numero}` });
  await expect(detalle.getByText('Promo', { exact: true })).toHaveCount(2);
  expect(n(await detalle.getByTestId('total-detalle').textContent())).toBe('$ 68.000');

  // Tablero (PROMO-05.3)
  await adm.goto('/admin/tablero');
  await esperarTitulo(adm, 'Tablero');
  const kpi = adm.getByTestId('kpi-promociones');
  await expect(kpi).toBeVisible();
  const unidades = Number(/(\d+) unidad/.exec(n(await kpi.textContent()))?.[1] ?? 0);
  expect(unidades).toBeGreaterThanOrEqual(6);
  await adminCtx.close();
});
