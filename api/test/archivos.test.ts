import { beforeAll, describe, expect, it } from 'vitest';
import { crearUsuario, entrar, imagenFalsa, pedir, pedirBinario, servicio, usuarioUnico } from './ayudas';

let tokenAdmin: string;
let tokenCajero: string;

beforeAll(async () => {
  tokenAdmin = (await entrar(await crearUsuario({ rol: 'admin' }))).access_token;
  tokenCajero = (await entrar(await crearUsuario())).access_token;
});

async function producto() {
  const r = await pedir('POST', '/productos', { token: tokenAdmin, cuerpo: { nombre: usuarioUnico('Foto '), categoria: 'Fotos', precio: 1000 } });
  return r.cuerpo as { id: string };
}

async function existeEnStorage(ruta: string) {
  const [carpeta, archivo] = ruta.split('/');
  const { data } = await servicio().storage.from('productos').list(carpeta);
  return (data ?? []).some((o) => o.name === archivo);
}

const rutaDe = (url: string) => url.split('/object/public/productos/')[1]!;

describe('PUT /productos/:id/foto (PROD-03)', () => {
  it('sube la foto, guarda la ruta y la URL pública responde', async () => {
    const p = await producto();
    const r = await pedirBinario('PUT', `/productos/${p.id}/foto`, tokenAdmin, imagenFalsa('webp'), 'image/webp');
    expect(r.status).toBe(200);
    expect(r.cuerpo.foto_url).toMatch(new RegExp(`/productos/${p.id}/[0-9a-f-]{36}\\.webp$`));
    const descarga = await fetch(r.cuerpo.foto_url);
    expect(descarga.status).toBe(200);
    expect(descarga.headers.get('cache-control')).toContain('max-age=31536000');
  });

  it('acepta JPEG (Safari en iOS) con extensión .jpg', async () => {
    const p = await producto();
    const r = await pedirBinario('PUT', `/productos/${p.id}/foto`, tokenAdmin, imagenFalsa('jpeg'), 'image/jpeg');
    expect(r.status).toBe(200);
    expect(r.cuerpo.foto_url).toMatch(/\.jpg$/);
  });

  it('al reemplazar la foto borra la anterior (PROD-03.3)', async () => {
    const p = await producto();
    const r1 = await pedirBinario('PUT', `/productos/${p.id}/foto`, tokenAdmin, imagenFalsa('webp'), 'image/webp');
    const anterior = rutaDe(r1.cuerpo.foto_url);
    expect(await existeEnStorage(anterior)).toBe(true);
    const r2 = await pedirBinario('PUT', `/productos/${p.id}/foto`, tokenAdmin, imagenFalsa('webp'), 'image/webp');
    expect(rutaDe(r2.cuerpo.foto_url)).not.toBe(anterior);
    expect(await existeEnStorage(anterior)).toBe(false);
    expect(await existeEnStorage(rutaDe(r2.cuerpo.foto_url))).toBe(true);
  });

  it.each([
    ['tipo no permitido', imagenFalsa('webp'), 'image/png'],
    ['más de 1 MiB', imagenFalsa('webp', 1024 * 1024 + 1), 'image/webp'],
    ['vacío', new Uint8Array(0), 'image/webp'],
    ['contenido que no es imagen', new TextEncoder().encode('<script>alert(1)</script>'), 'image/webp'],
  ])('rechaza un archivo con %s → 400 IMAGEN_INVALIDA (PROD-03.4)', async (_, bytes, tipo) => {
    const p = await producto();
    const r = await pedirBinario('PUT', `/productos/${p.id}/foto`, tokenAdmin, bytes, tipo);
    expect(r.status).toBe(400);
    expect(r.cuerpo.codigo).toBe('IMAGEN_INVALIDA');
  });

  it('un cajero no sube fotos y un producto inexistente da 404', async () => {
    const p = await producto();
    expect((await pedirBinario('PUT', `/productos/${p.id}/foto`, tokenCajero, imagenFalsa('webp'), 'image/webp')).status).toBe(403);
    expect((await pedirBinario('PUT', `/productos/${crypto.randomUUID()}/foto`, tokenAdmin, imagenFalsa('webp'), 'image/webp')).status).toBe(404);
  });
});

describe('DELETE /productos/:id/foto (PROD-03.3)', () => {
  it('quita la foto del producto y borra el archivo', async () => {
    const p = await producto();
    const r1 = await pedirBinario('PUT', `/productos/${p.id}/foto`, tokenAdmin, imagenFalsa('webp'), 'image/webp');
    const ruta = rutaDe(r1.cuerpo.foto_url);
    const r = await pedir('DELETE', `/productos/${p.id}/foto`, { token: tokenAdmin });
    expect(r.status).toBe(200);
    expect(r.cuerpo.foto_url).toBeNull();
    expect(await existeEnStorage(ruta)).toBe(false);
  });

  it('sin foto no falla', async () => {
    const p = await producto();
    expect((await pedir('DELETE', `/productos/${p.id}/foto`, { token: tokenAdmin })).status).toBe(200);
  });
});
