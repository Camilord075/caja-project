import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CATALOGO } from './errores';

// NFR-04: cada código que lanzan las migraciones o la API tiene su mensaje en español en el catálogo.
const raiz = fileURLToPath(new URL('../..', import.meta.url));

function archivos(dir: string, ext: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const ruta = join(dir, n);
    return statSync(ruta).isDirectory() ? archivos(ruta, ext) : ruta.endsWith(ext) ? [ruta] : [];
  });
}

const codigos = (rutas: string[], patron: RegExp) =>
  new Set(rutas.flatMap((r) => [...readFileSync(r, 'utf8').matchAll(patron)].map((m) => m[1]!)));

describe('cobertura del catálogo de errores', () => {
  it('cubre todos los raise exception de las migraciones', () => {
    const enSql = codigos(archivos(join(raiz, 'supabase/migrations'), '.sql'), /raise exception '([A-Z_]+)'/g);
    expect(enSql.size).toBeGreaterThan(20);
    expect([...enSql].filter((c) => !(c in CATALOGO))).toEqual([]);
  });

  it('cubre todos los ErrorApi de la API', () => {
    const enApi = codigos(archivos(join(raiz, 'api/src'), '.ts'), /new ErrorApi\('([A-Z_]+)'/g);
    expect(enApi.size).toBeGreaterThan(5);
    expect([...enApi].filter((c) => !(c in CATALOGO))).toEqual([]);
  });
});
