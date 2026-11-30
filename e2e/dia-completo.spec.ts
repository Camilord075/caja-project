import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import { entrar, esperarTitulo, fotoGrande } from './ayudas';

/**
 * Día completo (design.md §11.4, NFR-09.6):
 * superadmin crea cajero y admin → admin crea productos → cajero abre, vende (efectivo, Nequi, mixto),
 * registra un egreso, solicita una anulación y cierra a ciegas → admin aprueba y ve el turno cuadrado.
 */
test.setTimeout(180_000);

async function contexto(browser: Browser, info: TestInfo): Promise<Page> {
  const ctx = await browser.newContext({ ...info.project.use });
  return ctx.newPage();
}

async function cambiarClave(page: Page, actual: string, nueva: string) {
  await esperarTitulo(page, 'Cambiar contraseña');
  await page.getByLabel('Contraseña actual').fill(actual);
  await page.getByLabel('Nueva contraseña', { exact: true }).fill(nueva);
  await page.getByLabel('Repite la nueva contraseña').fill(nueva);
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();
}

async function crearUsuario(page: Page, usuario: string, nombre: string, rol: 'cajero' | 'admin') {
  await page.getByRole('button', { name: 'Nuevo usuario' }).click();
  const d = page.getByRole('dialog', { name: 'Nuevo usuario' });
  await d.getByLabel('Usuario').fill(usuario);
  await d.getByLabel('Nombre').fill(nombre);
  await d.getByLabel('Rol').selectOption(rol);
  await d.getByLabel('Contraseña temporal').fill('temporal1');
  await d.getByRole('button', { name: 'Crear usuario' }).click();
  await expect(d).toBeHidden();
  await expect(page.getByRole('listitem', { name: nombre })).toBeVisible();
}

async function crearProducto(page: Page, nombre: string, precio: number, foto?: string) {
  await page.goto('/admin/productos/nuevo');
  await esperarTitulo(page, 'Nuevo producto');
  await page.getByLabel('Nombre').fill(nombre);
  await page.getByLabel('Categoría').fill('Día completo');
  await page.getByLabel('Precio').fill(String(precio));
  await page.getByLabel('Existencias iniciales').fill('20');
  if (foto) {
    await page.getByLabel('Foto').setInputFiles(foto);
    await expect(page.getByText('Foto lista para subir.')).toBeVisible();
  }
  await page.getByRole('button', { name: 'Guardar producto' }).click();
  await esperarTitulo(page, 'Productos');
}

/** Agrega un producto, abre el cobro y devuelve el diálogo. */
async function cobrar(page: Page, producto: string) {
  await page.getByRole('button', { name: new RegExp(`^Agregar ${producto},`) }).click();
  await page.getByRole('button', { name: 'Cobrar' }).click();
  return page.getByRole('dialog', { name: 'Cobrar' });
}

async function confirmarCobro(page: Page): Promise<number> {
  const cobro = page.getByRole('dialog', { name: 'Cobrar' });
  await cobro.getByRole('button', { name: 'Confirmar cobro' }).click();
  await expect(cobro).toBeHidden();
  const aviso = await page.getByText(/Venta #\d+ registrada/).last().textContent();
  return Number(/#(\d+)/.exec(aviso ?? '')![1]);
}

test('día completo de caja', async ({ browser }, info) => {
  const sufijo = `${info.project.name.slice(0, 3)}${Date.now().toString(36).slice(-5)}`;
  const cajero = { usuario: `caj${sufijo}`, nombre: `Cajero ${sufijo}` };
  const admin = { usuario: `adm${sufijo}`, nombre: `Admin ${sufijo}` };
  const prod = { efectivo: `Bandeja ${sufijo}`, nequi: `Jugo ${sufijo}`, mixto: `Combo ${sufijo}` };

  // 1. El superadmin crea al cajero y al admin (USR-01)
  const sup = await contexto(browser, info);
  await entrar(sup, 'super', 'clave1234');
  await esperarTitulo(sup, 'Pendientes');
  await sup.goto('/superadmin/usuarios');
  await esperarTitulo(sup, 'Usuarios');
  await crearUsuario(sup, cajero.usuario, cajero.nombre, 'cajero');
  await crearUsuario(sup, admin.usuario, admin.nombre, 'admin');

  // 2. El admin cambia su clave temporal y crea 3 productos, uno con foto (AUTH-02, PROD-01, PROD-03)
  const adm = await contexto(browser, info);
  await entrar(adm, admin.usuario, 'temporal1');
  await cambiarClave(adm, 'temporal1', 'adminClave9');
  await esperarTitulo(adm, 'Pendientes');
  await crearProducto(adm, prod.efectivo, 10000, await fotoGrande(info.outputPath('foto.png')));
  await crearProducto(adm, prod.nequi, 8000);
  await crearProducto(adm, prod.mixto, 15000);

  // 3. El cajero cambia su clave y abre turno con $50.000 (TURNO-02)
  const caj = await contexto(browser, info);
  await entrar(caj, cajero.usuario, 'temporal1');
  await cambiarClave(caj, 'temporal1', 'cajeroClave9');
  await esperarTitulo(caj, 'Abrir turno');
  await caj.getByLabel('Base en efectivo').fill('50000');
  await caj.getByRole('button', { name: 'Abrir turno' }).click();
  await esperarTitulo(caj, 'Venta');

  // 4a. Efectivo: $10.000, recibe $20.000 → cambio $10.000
  let cobro = await cobrar(caj, prod.efectivo);
  await cobro.getByRole('group', { name: 'Billetes' }).getByRole('button', { name: /20\.000/ }).click();
  await expect(cobro.getByTestId('cambio')).toHaveText(/Cambio: \$\s10\.000/);
  const ventaEfectivo = await confirmarCobro(caj);

  // 4b. Transferencia Nequi: $8.000
  cobro = await cobrar(caj, prod.nequi);
  await cobro.getByLabel('Método del pago 1').selectOption('transferencia');
  await cobro.getByLabel('Tipo de transferencia del pago 1').selectOption('nequi');
  await confirmarCobro(caj);

  // 4c. Mixto: $15.000 = $5.000 efectivo + $10.000 datáfono
  cobro = await cobrar(caj, prod.mixto);
  await cobro.getByLabel('Monto del pago 1').fill('5000');
  await cobro.getByRole('button', { name: 'Agregar otro método' }).click();
  await cobro.getByLabel('Método del pago 2').selectOption('datafono');
  await cobro.getByRole('button', { name: 'Exacto' }).click();
  await confirmarCobro(caj);

  // 5. Egreso en efectivo de $3.000: queda pendiente (MOV-02.1)
  await caj.goto('/mi-turno');
  await esperarTitulo(caj, 'Mi turno');
  await caj.getByRole('button', { name: 'Registrar egreso' }).click();
  const mov = caj.getByRole('dialog', { name: 'Registrar movimiento' });
  await mov.getByLabel('Concepto').fill('Compra de hielo');
  await mov.getByLabel('Monto').fill('3000');
  await mov.getByRole('button', { name: 'Registrar' }).click();
  await expect(caj.getByText('Egreso registrado. Queda pendiente de aprobación.')).toBeVisible();

  // 6. Solicita la anulación de la venta en efectivo (ANUL-02.1)
  await caj.getByRole('button', { name: `Solicitar anulación de la venta #${ventaEfectivo}` }).click();
  const anul = caj.getByRole('dialog', { name: `Solicitar anulación de la venta #${ventaEfectivo}` });
  await anul.getByLabel('Motivo').fill('El cliente devolvió el pedido');
  await anul.getByRole('button', { name: 'Enviar solicitud' }).click();
  await expect(anul).toBeHidden();

  // 7. Cierre ciego contando $62.000 (TURNO-03): no vio el esperado antes
  await expect(caj.getByText(/esperado/i)).toHaveCount(0);
  await caj.goto('/turno/cerrar');
  await esperarTitulo(caj, 'Cerrar turno');
  await expect(caj.getByText(/esperado/i)).toHaveCount(0);
  await caj.getByLabel('Efectivo contado').fill('62000');
  await caj.getByRole('button', { name: 'Cerrar turno' }).click();
  await caj.getByRole('dialog', { name: 'Confirmar cierre' }).getByRole('button', { name: 'Sí, cerrar turno' }).click();
  await esperarTitulo(caj, 'Resumen del turno');
  await expect(caj.getByText(/pendiente de revisión/)).toBeVisible();
  const efectivoCierre = caj.getByRole('region', { name: 'Efectivo' });
  await expect(efectivoCierre.getByTestId('esperado')).toContainText('62.000');
  await expect(efectivoCierre.getByText('Cuadrado')).toBeVisible();

  // 8. El admin ve los pendientes en el menú, aprueba el egreso y la anulación (REP-01, MOV-03, ANUL-02.3)
  await adm.goto('/admin/pendientes');
  await esperarTitulo(adm, 'Pendientes');
  const menu = adm.getByRole('button', { name: 'Menú' });
  const enCelular = await menu.isVisible();
  if (enCelular) await menu.click();
  await expect(adm.getByRole('link', { name: /^Pendientes \(\d+ pendientes\)$/ })).toBeVisible();
  // En celular el menú es modal: la pantalla de atrás queda inerte hasta cerrarlo.
  if (enCelular) {
    await adm.keyboard.press('Escape');
    await expect(adm.getByRole('dialog', { name: 'Menú' })).toHaveCount(0);
  }
  for (const texto of ['Compra de hielo', 'El cliente devolvió el pedido']) {
    const item = adm.getByRole('listitem').filter({ hasText: texto });
    await expect(item).toContainText(cajero.nombre);
    await item.getByRole('button', { name: 'Aprobar' }).click();
    await expect(item).toHaveCount(0);
  }

  // 9. El turno queda cerrado: esperado 50.000 + 5.000 − 3.000 = 52.000, contado 62.000 → sobrante 10.000 (TURNO-05)
  await adm.goto('/admin/turnos');
  await esperarTitulo(adm, 'Turnos');
  await adm.getByRole('row', { name: new RegExp(cajero.nombre) }).getByRole('link', { name: cajero.nombre }).click();
  await esperarTitulo(adm, `Turno de ${cajero.nombre}`);
  const efectivo = adm.getByRole('region', { name: 'Efectivo' });
  await expect(efectivo.getByTestId('esperado')).toContainText('52.000');
  await expect(efectivo.getByTestId('contado')).toContainText('62.000');
  await expect(efectivo.getByTestId('diferencia')).toContainText('10.000');
  await expect(efectivo.getByText('Sobrante')).toBeVisible();
  await expect(adm.getByText(/pendiente de revisión/)).toHaveCount(0);
  await expect(adm.getByText(`Venta #${ventaEfectivo}`).locator('..').locator('..')).toContainText('Anulada');

  // Y el cajero ve sus solicitudes resueltas (REP-05.2)
  await caj.goto('/mis-solicitudes');
  await esperarTitulo(caj, 'Mis solicitudes');
  await expect(caj.getByRole('list', { name: 'Solicitudes de anulación' })).toContainText('Aprobada');
  await expect(caj.getByRole('list', { name: 'Egresos registrados' })).toContainText('Aprobado');
});
