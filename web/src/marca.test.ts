// @vitest-environment node
import { readFileSync } from 'node:fs';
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
