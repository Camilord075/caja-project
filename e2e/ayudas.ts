import { execSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { expect, type Page } from '@playwright/test';

let servicio: ReturnType<typeof createClient> | null = null;

/** Cliente con la llave de servicio del Supabase local, solo para preparar datos. */
function clienteServicio() {
  if (!servicio) {
    const estado = JSON.parse(execSync('npx supabase status -o json', { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
    servicio = createClient(estado.API_URL, estado.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  }
  return servicio;
}

/** Crea un usuario directamente (como lo haría el superadmin), opcionalmente con clave temporal. */
export async function crearUsuario(usuario: string, rol: 'cajero' | 'admin' | 'superadmin', clave: string, debeCambiar = true) {
  const sb = clienteServicio();
  const { data, error } = await sb.auth.admin.createUser({
    email: `${usuario}@negocio.local`,
    password: clave,
    email_confirm: true,
    app_metadata: { usuario, nombre: `E2E ${usuario}`, rol },
  });
  if (error) throw error;
  if (!debeCambiar) await sb.from('perfiles').update({ debe_cambiar_clave: false } as never).eq('id', data.user.id);
  return data.user.id;
}

/**
 * Crea un producto activo directamente en la base local, con existencias para poder venderlo (INV-04).
 * La llave de servicio escribe la columna directo: solo para preparar datos de prueba.
 */
export async function crearProducto(nombre: string, precio: number, categoria = 'E2E', existencias = 100) {
  const { data, error } = await clienteServicio().from('productos').insert({ nombre, categoria, precio, existencias } as never).select('id').single();
  if (error) throw error;
  return (data as { id: string }).id;
}

export async function entrar(page: Page, usuario: string, clave: string) {
  await page.goto('/login');
  await page.getByLabel('Usuario').fill(usuario);
  await page.getByLabel('Contraseña', { exact: true }).fill(clave);
  await page.getByRole('button', { name: 'Ingresar' }).click();
}

export async function esperarTitulo(page: Page, titulo: string) {
  await expect(page.getByRole('heading', { level: 1, name: titulo })).toBeVisible();
}

/**
 * Escribe un PNG de 2400×1600 con ruido (difícil de comprimir, varios MB) para probar la compresión real.
 * Se genera en la carpeta de salida de la prueba: no se versiona.
 */
export async function fotoGrande(ruta: string): Promise<string> {
  const { deflateSync } = await import('node:zlib');
  const { writeFileSync } = await import('node:fs');
  const ancho = 2400;
  const alto = 1600;
  const fila = 1 + ancho * 3;
  const crudo = Buffer.alloc(fila * alto);
  let semilla = 12345;
  for (let y = 0; y < alto; y++) {
    for (let x = 0; x < ancho; x++) {
      semilla = (semilla * 1103515245 + 12345) & 0x7fffffff;
      const o = y * fila + 1 + x * 3;
      crudo[o] = (x * 255) / ancho;
      crudo[o + 1] = (y * 255) / alto;
      crudo[o + 2] = semilla & 255;
    }
  }
  const tabla = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let r = 0xffffffff;
    for (const x of b) r = tabla[(r ^ x) & 255]! ^ (r >>> 8);
    return (r ^ 0xffffffff) >>> 0;
  };
  const trozo = (tipo: string, datos: Buffer) => {
    const largo = Buffer.alloc(4);
    largo.writeUInt32BE(datos.length);
    const td = Buffer.concat([Buffer.from(tipo), datos]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([largo, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(ancho, 0);
  ihdr.writeUInt32BE(alto, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  writeFileSync(
    ruta,
    Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', ihdr), trozo('IDAT', deflateSync(crudo)), trozo('IEND', Buffer.alloc(0))]),
  );
  return ruta;
}
