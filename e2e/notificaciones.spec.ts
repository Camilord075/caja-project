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
