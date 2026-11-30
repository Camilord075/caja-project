import { expect, test, type Page } from '@playwright/test';
import { crearUsuario, entrar, esperarTitulo } from './ayudas';

/**
 * Inventario de punta a punta (INV-01..06, design.md §15.8):
 * el admin crea con 3 → entrada +2 → ajuste a 4 → historial; el cajero lo ve en solo lectura;
 * venta hasta el tope (la quinta unidad se rechaza) → "Agotado" → la anulación aprobada devuelve las 4.
 */
test.setTimeout(150_000);

async function filaInventario(page: Page, producto: string) {
  await page.goto('/inventario');
  await esperarTitulo(page, 'Inventario');
  await page.getByLabel('Buscar').fill(producto);
  return page.getByRole('listitem', { name: producto });
}

test('existencias, entradas, ajustes, tope de venta y anulación', async ({ page: adm, browser }, info) => {
  const sufijo = `${info.project.name}${Date.now().toString(36)}`;
  const producto = `Pandebono ${sufijo}`;
  await crearUsuario(`caji${sufijo}`, 'cajero', 'clave1234', false);
  await crearUsuario(`admi${sufijo}`, 'admin', 'clave1234', false);

  // 1. El admin crea el producto con 3 existencias iniciales (INV-01.2)
  await entrar(adm, `admi${sufijo}`, 'clave1234');
  await esperarTitulo(adm, 'Pendientes');
  await adm.goto('/admin/productos/nuevo');
  await esperarTitulo(adm, 'Nuevo producto');
  await adm.getByLabel('Nombre').fill(producto);
  await adm.getByLabel('Categoría').fill('Inventario E2E');
  await adm.getByLabel('Precio').fill('5000');
  await adm.getByLabel('Existencias iniciales').fill('3');
  await adm.getByRole('button', { name: 'Guardar producto' }).click();
  await esperarTitulo(adm, 'Productos');

  // 2. Entrada de 2 y ajuste a 4 (INV-02)
  let fila = await filaInventario(adm, producto);
  await expect(fila.getByTestId('existencias')).toHaveText('3');
  await fila.getByRole('button', { name: `Entrada de ${producto}` }).click();
  const entrada = adm.getByRole('dialog', { name: 'Entrada de inventario' });
  await entrada.getByLabel('Unidades que entran').fill('2');
  await expect(entrada.getByTestId('vista-previa')).toContainText('3 → 5');
  await entrada.getByLabel('Nota (opcional)').fill('Horneada de la tarde');
  await entrada.getByRole('button', { name: 'Guardar' }).click();
  await expect(entrada).toBeHidden();
  await expect(fila.getByTestId('existencias')).toHaveText('5');

  await fila.getByRole('button', { name: `Ajuste de ${producto}` }).click();
  const ajuste = adm.getByRole('dialog', { name: 'Ajuste de inventario' });
  await ajuste.getByLabel('Conteo físico').fill('4');
  await expect(ajuste.getByTestId('diferencia')).toContainText('Faltan 1');
  await ajuste.getByLabel('Motivo').fill('Se quemó uno');
  await ajuste.getByRole('button', { name: 'Guardar' }).click();
  await expect(ajuste).toBeHidden();
  await expect(fila.getByTestId('existencias')).toHaveText('4');

  // 3. Historial del más reciente al más antiguo (INV-03.4)
  await fila.getByRole('button', { name: `Historial de ${producto}` }).click();
  const historial = adm.getByRole('dialog', { name: `Historial · ${producto}` });
  await expect(historial.getByTestId('tipo')).toHaveText(['Ajuste', 'Entrada', 'Entrada']);
  await expect(historial.getByText(/Se quemó uno/)).toBeVisible();
  await adm.keyboard.press('Escape');
  await expect(historial).toBeHidden();

  // 4. El cajero ve el inventario en solo lectura (INV-06.2)
  const ctx = await browser.newContext({ ...info.project.use });
  const caj = await ctx.newPage();
  await entrar(caj, `caji${sufijo}`, 'clave1234');
  await esperarTitulo(caj, 'Abrir turno');
  await caj.getByLabel('Base en efectivo').fill('0');
  await caj.getByRole('button', { name: 'Abrir turno' }).click();
  await esperarTitulo(caj, 'Venta');
  fila = await filaInventario(caj, producto);
  await expect(fila.getByTestId('existencias')).toHaveText('4');
  await expect(fila.getByRole('button')).toHaveCount(0);

  // 5. Venta hasta el tope: 1 fija + 1 rebajada + 2 fijas = 4; la quinta se rechaza (INV-04.1, INV-04.2)
  await caj.goto('/venta');
  await esperarTitulo(caj, 'Venta');
  await caj.getByLabel('Buscar producto').fill(producto);
  const tarjeta = caj.getByRole('button', { name: new RegExp(`^Agregar ${producto},`) });
  await tarjeta.click();
  await caj.getByRole('button', { name: `Rebaja para ${producto}` }).click();
  const rebaja = caj.getByRole('dialog', { name: 'Rebaja' });
  await rebaja.getByLabel('Precio de rebaja').fill('4000');
  await rebaja.getByRole('button', { name: 'Agregar' }).click();
  await expect(rebaja).toBeHidden();
  await tarjeta.click();
  await tarjeta.click();
  await expect(tarjeta).toContainText('4');
  await tarjeta.click();
  await expect(caj.getByRole('alert').getByText(`Solo quedan 4 unidades de «${producto}».`).first()).toBeVisible();
  await expect(tarjeta).toContainText('4');

  await caj.getByRole('button', { name: 'Cobrar' }).click();
  const cobro = caj.getByRole('dialog', { name: 'Cobrar' });
  await cobro.getByRole('button', { name: 'Confirmar cobro' }).click();
  await expect(cobro).toBeHidden();
  const aviso = await caj.getByText(/Venta #\d+ registrada/).last().textContent();
  const numero = Number(/#(\d+)/.exec(aviso ?? '')![1]);

  // 6. Queda agotado (INV-06.1)
  fila = await filaInventario(caj, producto);
  await expect(fila.getByTestId('existencias')).toHaveText('0');
  await expect(fila.getByText('Agotado')).toBeVisible();

  // 7. El cajero solicita la anulación y el admin la aprueba: vuelven las 4 (INV-05.1)
  await caj.goto('/mi-turno');
  await esperarTitulo(caj, 'Mi turno');
  await caj.getByRole('button', { name: `Solicitar anulación de la venta #${numero}` }).click();
  const anul = caj.getByRole('dialog', { name: `Solicitar anulación de la venta #${numero}` });
  await anul.getByLabel('Motivo').fill(`Cliente no recogió ${sufijo}`);
  await anul.getByRole('button', { name: 'Enviar solicitud' }).click();
  await expect(anul).toBeHidden();

  await adm.goto('/admin/pendientes');
  await esperarTitulo(adm, 'Pendientes');
  const item = adm.getByRole('listitem').filter({ hasText: `Cliente no recogió ${sufijo}` });
  await item.getByRole('button', { name: 'Aprobar' }).click();
  await expect(item).toHaveCount(0);

  fila = await filaInventario(adm, producto);
  await expect(fila.getByTestId('existencias')).toHaveText('4');
  await fila.getByRole('button', { name: `Historial de ${producto}` }).click();
  await expect(adm.getByRole('dialog', { name: `Historial · ${producto}` }).getByTestId('tipo').first()).toHaveText(`Anulación venta #${numero}`);

  await ctx.close();
});
