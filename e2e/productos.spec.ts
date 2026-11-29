import { expect, test } from '@playwright/test';
import { entrar, esperarTitulo, fotoGrande } from './ayudas';

// PROD-01, PROD-03: compresión real en el navegador (canvas) y subida a Storage.

test('el admin crea un producto con foto comprimida y lo ve en el catálogo', async ({ page }, info) => {
  const foto0 = await fotoGrande(info.outputPath('foto-grande.png'));
  const nombre = `Producto E2E ${info.project.name} ${Date.now().toString(36)}`;
  await entrar(page, 'admin1', 'clave1234');
  await esperarTitulo(page, 'Pendientes');
  await page.goto('/admin/productos/nuevo');
  await esperarTitulo(page, 'Nuevo producto');

  await page.getByLabel('Nombre').fill(nombre);
  await page.getByLabel('Categoría').fill('Pruebas E2E');
  await page.getByLabel('Precio').fill('7500');
  await page.getByLabel('Foto').setInputFiles(foto0);
  await expect(page.getByText('Foto lista para subir.')).toBeVisible();
  await page.getByRole('button', { name: 'Guardar producto' }).click();

  await esperarTitulo(page, 'Productos');
  const fila = page.getByRole('listitem', { name: nombre });
  await expect(fila).toContainText('$ 7.500');
  const foto = fila.getByRole('img', { name: `Foto de ${nombre}` });
  await expect(foto).toBeVisible();

  const src = await foto.getAttribute('src');
  expect(src).toMatch(/\/storage\/v1\/object\/public\/productos\/.+\.(webp|jpg)$/);
  const respuesta = await page.request.get(src!);
  expect(respuesta.ok()).toBe(true);
  const bytes = (await respuesta.body()).length;
  expect(bytes).toBeLessThan(150 * 1024);
  const dimensiones = await foto.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]);
  expect(Math.max(...dimensiones)).toBeLessThanOrEqual(800);
});
