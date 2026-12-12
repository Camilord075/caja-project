import { expect, test, type Page } from '@playwright/test';
import { crearProducto, crearUsuario, entrar } from './ayudas';

/**
 * Notificaciones a los admins de punta a punta (NOTIF-01..04, design.md §19.8):
 * el cajero registra un egreso → la campana del admin lo muestra → al tocarlo, Pendientes lo resalta y enfoca →
 * el admin lo aprueba → la campana dice "Aprobada". Igual con una solicitud de anulación.
 * El push real del sistema operativo no se prueba aquí (Playwright no tiene servicio push): ver specs/verificacion-notificaciones.md.
 */
test.setTimeout(120_000);

const API = 'http://localhost:8787/v1';

async function api(token: string | null, metodo: string, ruta: string, cuerpo?: unknown) {
  const r = await fetch(`${API}${ruta}`, {
    method: metodo,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const texto = await r.text();
  if (!r.ok) throw new Error(`${metodo} ${ruta} → ${r.status} ${texto}`);
  return texto ? JSON.parse(texto) : null;
}

/** Abre la campana, toca la notificación que contiene `texto` y espera Pendientes con esa fila resaltada. */
async function irDesdeLaCampana(adm: Page, texto: string) {
  await adm.reload();
  const campana = adm.getByRole('button', { name: 'Notificaciones, 1 sin leer' });
  await expect(campana).toBeVisible();
  await campana.click();
  const panel = adm.getByRole('dialog', { name: 'Notificaciones' });
  const item = panel.getByRole('listitem').filter({ hasText: texto });
  await expect(item).toContainText('Nueva');
  await expect(item).toContainText('Pendiente');
  await item.getByRole('button').click();
  await expect(panel).toBeHidden();
  await expect(adm).toHaveURL(/\/admin\/pendientes$/);
  const fila = adm.locator('li[data-resaltada]');
  await expect(fila).toHaveCount(1);
  await expect(fila).toContainText(texto);
  await expect(fila).toContainText('Nueva');
  await expect(fila).toBeFocused();
  await expect(fila).toBeInViewport();
  return fila;
}

test('el admin recibe la notificación, llega a la solicitud resaltada y la resuelve', async ({ browser }, info) => {
  const sufijo = `${info.project.name}${Date.now().toString(36)}`;
  const cajero = `cajnot${sufijo}`;
  const admin = `admnot${sufijo}`;
  await crearUsuario(cajero, 'cajero', 'clave1234', false);
  await crearUsuario(admin, 'admin', 'clave1234', false);
  const producto = await crearProducto(`Producto notif ${sufijo}`, 4000, `Notif ${sufijo}`);

  // Turno y una venta del cajero, preparados por la API.
  const token = (await api(null, 'POST', '/auth/login', { usuario: cajero, clave: 'clave1234' })).access_token as string;
  await api(token, 'POST', '/turnos', { base: 0 });
  const venta = await api(token, 'POST', '/ventas', {
    clave: crypto.randomUUID(),
    items: [{ producto_id: producto, cantidad: 1, precio: 4000, subtotal: 4000 }],
    pagos: [{ metodo: 'efectivo', monto: 4000 }],
  });

  const adm = await (await browser.newContext({ ...info.project.use })).newPage();
  await entrar(adm, admin, 'clave1234');
  await adm.waitForURL((u) => !u.pathname.startsWith('/login'));
  await expect(adm.getByRole('button', { name: 'Notificaciones', exact: true })).toBeVisible();

  const caj = await (await browser.newContext({ ...info.project.use })).newPage();
  await entrar(caj, cajero, 'clave1234');
  await caj.waitForURL((u) => !u.pathname.startsWith('/login'));
  // El cajero no tiene campana (NOTIF-02.1).
  await expect(caj.getByRole('button', { name: /^Notificaciones/ })).toHaveCount(0);

  // ---------- Egreso pendiente (NOTIF-01.1) ----------
  const concepto = `Hielo ${sufijo}`;
  await caj.goto('/mi-turno');
  await caj.getByRole('button', { name: 'Registrar egreso' }).click();
  const mov = caj.getByRole('dialog', { name: 'Registrar movimiento' });
  await mov.getByLabel('Concepto').fill(concepto);
  await mov.getByLabel('Monto').fill('3000');
  await mov.getByRole('button', { name: 'Registrar' }).click();
  await expect(caj.getByText('Egreso registrado. Queda pendiente de aprobación.')).toBeVisible();

  let fila = await irDesdeLaCampana(adm, concepto);
  await fila.getByRole('button', { name: 'Aprobar' }).click();
  await expect(adm.getByText(concepto)).toHaveCount(0);

  await adm.getByRole('button', { name: 'Notificaciones', exact: true }).click();
  let panel = adm.getByRole('dialog', { name: 'Notificaciones' });
  await expect(panel.getByRole('listitem').filter({ hasText: concepto })).toContainText(`Aprobada · E2E ${admin}`);
  await adm.keyboard.press('Escape');

  // ---------- Solicitud de anulación (NOTIF-01.2) ----------
  const motivo = `Cobro doble ${sufijo}`;
  await caj.goto('/mi-turno');
  await caj.getByRole('button', { name: `Solicitar anulación de la venta #${venta.numero}` }).click();
  const anul = caj.getByRole('dialog', { name: `Solicitar anulación de la venta #${venta.numero}` });
  await anul.getByLabel('Motivo').fill(motivo);
  await anul.getByRole('button', { name: 'Enviar solicitud' }).click();
  await expect(anul).toBeHidden();

  fila = await irDesdeLaCampana(adm, motivo);
  await expect(fila).toContainText(`Anulación · Venta #${venta.numero}`);
  await fila.getByRole('button', { name: 'Rechazar' }).click();
  const rechazo = adm.getByRole('dialog', { name: 'Rechazar solicitud' });
  await rechazo.getByLabel('Motivo del rechazo').fill('Sí se entregó');
  await rechazo.getByRole('button', { name: 'Rechazar' }).click();
  await expect(adm.getByText(motivo)).toHaveCount(0);

  await adm.getByRole('button', { name: 'Notificaciones', exact: true }).click();
  panel = adm.getByRole('dialog', { name: 'Notificaciones' });
  await expect(panel.getByRole('listitem').filter({ hasText: motivo })).toContainText(`Rechazada · E2E ${admin}`);
});

test('en el celular la marca se ve completa junto a la campana y el tema (NFR-14.3, NOTIF-02.1)', async ({ page }, info) => {
  test.skip(info.project.name !== 'movil', 'Solo la barra del celular');
  const admin = `admbar${Date.now().toString(36)}`;
  await crearUsuario(admin, 'admin', 'clave1234', false);
  await entrar(page, admin, 'clave1234');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  for (const ancho of [390, 360]) {
    await page.setViewportSize({ width: ancho, height: 800 });
    const barra = page.locator('header').first();
    const grupo = barra.getByRole('group', { name: 'Notificaciones y tema' });
    await expect(grupo.getByRole('button', { name: /^Notificaciones/ })).toBeVisible();
    await expect(grupo.getByRole('button', { name: /^Tema:/ })).toBeVisible();
    await expect(barra.getByRole('radiogroup')).toHaveCount(0);
    // La marca no queda tapada: termina antes del grupo, y nada se sale de la barra.
    const marca = (await barra.getByText('Kioski', { exact: true }).boundingBox())!;
    const cajaGrupo = (await grupo.boundingBox())!;
    expect(marca.x + marca.width, `${ancho}px`).toBeLessThanOrEqual(cajaGrupo.x);
    expect(await barra.getByText('Kioski', { exact: true }).evaluate((m) => m.scrollWidth <= m.clientWidth + 1), `marca completa a ${ancho}px`).toBe(true);
    const menu = (await barra.getByRole('button', { name: 'Menú' }).boundingBox())!;
    expect(menu.x + menu.width, `${ancho}px`).toBeLessThanOrEqual(ancho);
    expect(await barra.evaluate((h) => h.scrollWidth <= h.clientWidth)).toBe(true);
  }
});

test('al entrar, el admin ve la invitación a activar las notificaciones y puede posponerla (NOTIF-03.10)', async ({ browser }, info) => {
  const admin = `adminv${info.project.name}${Date.now().toString(36)}`;
  await crearUsuario(admin, 'admin', 'clave1234', false);
  const token = (await api(null, 'POST', '/auth/login', { usuario: admin, clave: 'clave1234' })).access_token as string;
  const { llave_publica } = await api(token, 'GET', '/push/llave');
  test.skip(!llave_publica, 'La API local no tiene llaves VAPID (npm run vapid -w api)');

  // Chromium headless responde siempre "denied"; se simula un dispositivo que aún no decidió ("default"),
  // que es cuando la invitación debe salir. El push real se verifica a mano (specs/verificacion-notificaciones.md).
  const ctx = await browser.newContext({ ...info.project.use });
  await ctx.addInitScript(() => Object.defineProperty(Notification, 'permission', { get: () => 'default' }));
  const page = await ctx.newPage();
  await entrar(page, admin, 'clave1234');
  const invitacion = page.getByRole('dialog', { name: 'Activa las notificaciones' });
  await expect(invitacion).toBeVisible();
  await expect(invitacion.getByRole('button', { name: 'Activar' })).toBeVisible();
  await invitacion.getByRole('button', { name: 'Ahora no' }).click();
  await expect(invitacion).toBeHidden();
  // Pospuesta en este dispositivo: al recargar no vuelve a salir.
  await page.reload();
  await expect(page.getByRole('button', { name: /^Notificaciones/ })).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(invitacion).toHaveCount(0);
  await ctx.close();
});
