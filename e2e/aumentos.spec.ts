import { expect, test } from '@playwright/test';
import { crearProducto, crearUsuario, entrar, esperarTitulo } from './ayudas';

/**
 * Cobrar por encima del precio establecido de punta a punta (VENTA-09, REP-02.7, design.md §20.6):
 * el superadmin prende el ajuste → el cajero cobra $20.000 por un producto de $18.000 → detalle, tablero y auditoría →
 * el superadmin lo apaga y el botón vuelve a decir "Rebaja".
 * Las E2E corren en serie: el ajuste prendido no afecta a las demás, y se apaga siempre al terminar.
 */
test.setTimeout(120_000);

const API = 'http://localhost:8787/v1';
const n = (s: string | null) => (s ?? '').replace(/\u00a0/g, ' ');

async function apagarPorApi(usuario: string) {
  const login = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ usuario, clave: 'clave1234' }),
  });
  const { access_token } = (await login.json()) as { access_token: string };
  await fetch(`${API}/ajustes`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${access_token}` },
    body: JSON.stringify({ permitir_aumento: false }),
  });
}

test('el superadmin permite cobrar por encima del precio y el cajero lo usa', async ({ page, browser }, info) => {
  const sufijo = `${info.project.name}${Date.now().toString(36)}`;
  const producto = `Pulsera ${sufijo}`;
  const superadmin = `supaum${sufijo}`;
  await crearProducto(producto, 18000);
  await crearUsuario(`cajaum${sufijo}`, 'cajero', 'clave1234', false);
  await crearUsuario(superadmin, 'superadmin', 'clave1234', false);

  const supCtx = await browser.newContext({ ...info.project.use });
  const sup = await supCtx.newPage();
  try {
    // ---------- Superadmin: prende el ajuste (VENTA-09.2) ----------
    await entrar(sup, superadmin, 'clave1234');
    await sup.waitForURL((u) => !u.pathname.startsWith('/login'));
    await sup.goto('/superadmin/ajustes');
    await esperarTitulo(sup, 'Ajustes');
    const interruptor = sup.getByRole('switch', { name: 'Permitir cobrar por encima del precio establecido' });
    await expect(interruptor).toHaveAttribute('aria-checked', 'false');
    await interruptor.click();
    await expect(sup.getByText('Ajuste guardado.')).toBeVisible();
    await expect(interruptor).toHaveAttribute('aria-checked', 'true');

    // ---------- Cajero: cobra $20.000 (VENTA-09.4..7) ----------
    await entrar(page, `cajaum${sufijo}`, 'clave1234');
    await esperarTitulo(page, 'Abrir turno');
    await page.getByLabel('Base en efectivo').fill('0');
    await page.getByRole('button', { name: 'Abrir turno' }).click();
    await esperarTitulo(page, 'Venta');
    await page.getByLabel('Buscar producto').fill(producto);

    await page.getByRole('button', { name: `Cambiar precio de ${producto}` }).click();
    const dialogo = page.getByRole('dialog', { name: 'Cambiar precio' });
    // Más del doble no se puede agregar.
    await dialogo.getByLabel('Precio a cobrar').fill('36001');
    await expect(dialogo.getByText('Fuera del rango permitido.')).toBeVisible();
    await expect(dialogo.getByRole('button', { name: 'Agregar' })).toBeDisabled();
    await dialogo.getByLabel('Precio a cobrar').fill('20000');
    await expect(dialogo.getByTestId('rebaja-calculada')).toHaveText(/Aumento de \$\s2\.000 \(11,1 %\)/);
    await dialogo.getByRole('button', { name: 'Agregar' }).click();
    await expect(dialogo).toBeHidden();

    const verCarrito = page.getByRole('button', { name: /Ver carrito/ });
    const esCelular = await verCarrito.isVisible();
    if (esCelular) await verCarrito.click();
    const carrito = page.getByRole('region', { name: 'Carrito' });
    const linea = carrito.getByRole('listitem');
    await expect(linea).toHaveCount(1);
    await expect(linea.getByText('Aumento', { exact: true })).toBeVisible();
    await expect(carrito.getByLabel(new RegExp(`Cantidad de ${producto} \\(precio \\$.20\\.000\\)`))).toHaveValue('1');
    if (esCelular) await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Cobrar' }).click();
    const cobro = page.getByRole('dialog', { name: 'Cobrar' });
    await expect(cobro.getByTestId('total-cobro')).toHaveText(/\$\s20\.000/);
    await expect(cobro.getByTestId('aumentado-cobro')).toHaveText(/Aumentos \+\$\s2\.000/);
    await cobro.getByRole('button', { name: 'Confirmar cobro' }).click();
    await expect(cobro).toBeHidden();
    const aviso = await page.getByText(/Venta #\d+ registrada/).last().textContent();
    const numero = Number(/#(\d+)/.exec(aviso ?? '')![1]);

    await page.goto('/mi-turno');
    await esperarTitulo(page, 'Mi turno');
    await page.getByRole('list', { name: 'Ventas del turno' }).getByRole('button', { name: new RegExp(`Venta #${numero}\\b`) }).click();
    const detalle = page.getByRole('dialog', { name: `Venta #${numero}` });
    await expect(detalle.getByText('Aumento', { exact: true })).toBeVisible();
    expect(n(await detalle.getByTestId('total-detalle').textContent())).toBe('$ 20.000');
    await page.keyboard.press('Escape');

    // ---------- Superadmin: auditoría y tablero (VENTA-09.9, REP-02.7) ----------
    await sup.goto('/admin/auditoria');
    await esperarTitulo(sup, 'Auditoría');
    await sup.getByLabel('Acción').selectOption({ label: 'Venta con aumento' });
    const fila = sup.getByRole('listitem').filter({ hasText: `Venta #${numero} con aumento` });
    await expect(fila).toBeVisible();
    expect(n(await fila.textContent())).toContain(`${producto} ×1 a $ 20.000 (antes $ 18.000, +11,1 %)`);

    await sup.goto('/admin/tablero');
    await esperarTitulo(sup, 'Tablero');
    const kpi = sup.getByTestId('kpi-aumentos');
    await expect(kpi).toBeVisible();
    expect(Number(/(\d+) unidad/.exec(n(await kpi.textContent()))?.[1] ?? 0)).toBeGreaterThanOrEqual(1);

    // ---------- Superadmin: lo apaga y el cajero vuelve a ver "Rebaja" ----------
    await sup.goto('/superadmin/ajustes');
    await esperarTitulo(sup, 'Ajustes');
    await interruptor.click();
    await expect(interruptor).toHaveAttribute('aria-checked', 'false');
    await page.goto('/venta');
    await esperarTitulo(page, 'Venta');
    await page.getByLabel('Buscar producto').fill(producto);
    await expect(page.getByRole('button', { name: `Rebaja para ${producto}` })).toBeVisible();
    await expect(page.getByRole('button', { name: `Cambiar precio de ${producto}` })).toHaveCount(0);
  } finally {
    await apagarPorApi(superadmin);
    await supCtx.close();
  }
});
