import { expect, test } from '@playwright/test';
import { crearProducto, crearUsuario, entrar, esperarTitulo } from './ayudas';

/** T9.09: precios largos no se meten debajo del botón Rebaja (VENTA-01.1), en celular de 360 px y en escritorio. */
test('el precio de la tarjeta cabe junto al botón Rebaja', async ({ page }, info) => {
  const sufijo = `${info.project.name}${Date.now().toString(36)}`;
  const precios = [1500, 150000, 1500000];
  for (const p of precios) await crearProducto(`Precio ${p} ${sufijo}`, p);
  await crearUsuario(`cajtar${sufijo}`, 'cajero', 'clave1234', false);

  if (info.project.name === 'movil') await page.setViewportSize({ width: 360, height: 780 });
  await entrar(page, `cajtar${sufijo}`, 'clave1234');
  await esperarTitulo(page, 'Abrir turno');
  await page.getByLabel('Base en efectivo').fill('0');
  await page.getByRole('button', { name: 'Abrir turno' }).click();
  await esperarTitulo(page, 'Venta');
  await page.getByLabel('Buscar producto').fill(sufijo);

  for (const p of precios) {
    const nombre = `Precio ${p} ${sufijo}`;
    const precio = await page.getByRole('button', { name: new RegExp(`^Agregar ${nombre},`) }).getByTestId('precio-tarjeta').boundingBox();
    const rebaja = await page.getByRole('button', { name: `Rebaja para ${nombre}` }).boundingBox();
    expect(precio!.x + precio!.width, `${nombre}: el precio termina antes del botón`).toBeLessThanOrEqual(rebaja!.x);
    expect(precio!.height, `${nombre}: el precio queda en una sola línea`).toBeLessThan(24);
  }
});
