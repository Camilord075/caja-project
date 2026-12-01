// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// NFR-02.1: la app se llama Kioski en el título, al instalarla y en el manifiesto.
const leer = (ruta: string) => readFileSync(join(__dirname, '..', ruta), 'utf8');

describe('nombre de la app: Kioski', () => {
  it('index.html: título y nombre en iOS', () => {
    const html = leer('index.html');
    expect(html).toContain('<title>Kioski</title>');
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="Kioski" />');
  });

  it('manifiesto: name y short_name', () => {
    const config = leer('vite.config.ts');
    expect(config).toContain("name: 'Kioski'");
    expect(config).toContain("short_name: 'Kioski'");
  });

  it('no queda "Caja" como nombre de la app', () => {
    expect(leer('index.html')).not.toMatch(/>Caja<|content="Caja"/);
    expect(leer('vite.config.ts')).not.toMatch(/name: 'Caja'/);
    expect(leer('src/components/AppShell.tsx')).not.toMatch(/^\s*Caja\s*$/m);
  });
});

// El generador de iconos solo advierte si falta la imagen y la compilación sigue: aquí falla.
describe('icono de la app', () => {
  it('pwa-assets.config.ts apunta a public/icono.png, que existe', () => {
    expect(leer('pwa-assets.config.ts')).toContain("images: ['public/icono.png']");
    expect(existsSync(join(__dirname, '..', 'public/icono.png'))).toBe(true);
  });

  it('es cuadrado y sin esquinas blancas: cada sistema aplica su redondeo', async () => {
    // sharp llega con @vite-pwa/assets-generator.
    const { default: sharp } = await import('sharp');
    const { data, info } = await sharp(join(__dirname, '..', 'public/icono.png'))
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(info.width).toBe(info.height);
    const n = info.width - 1;
    for (const [x, y] of [[0, 0], [n, 0], [0, n], [n, n], [20, 20], [n - 20, n - 20]] as const) {
      const i = (y * info.width + x) * info.channels;
      expect(data[i]! + data[i + 1]! + data[i + 2]!, `esquina (${x}, ${y})`).toBeLessThan(150);
    }
  });

  it('la imagen fuente no se precarga en el service worker', () => {
    expect(leer('vite.config.ts')).toMatch(/globIgnores: \[[^\]]*'icono\.png'/);
  });
});
