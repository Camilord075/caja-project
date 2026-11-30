import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// NFR-13: estructura del workflow manual de reinicio. La sintaxis YAML se revisa aparte (ruby -ryaml).
const ruta = fileURLToPath(new URL('../../.github/workflows/reiniciar-datos.yml', import.meta.url));
const wf = readFileSync(ruta, 'utf8');
const bloqueOn = wf.slice(wf.indexOf('\non:'), wf.indexOf('\npermissions:'));
const pos = (s: string) => {
  const i = wf.indexOf(s);
  expect(i, `falta: ${s}`).toBeGreaterThan(-1);
  return i;
};

describe('workflow reiniciar-datos.yml (NFR-13)', () => {
  it('solo se lanza a mano, con confirmación y alcance (NFR-13.1)', () => {
    expect(bloqueOn).toContain('workflow_dispatch:');
    expect(bloqueOn).not.toMatch(/\bpush:|pull_request|schedule:/);
    expect(bloqueOn).toContain('confirmacion:');
    expect(bloqueOn).toMatch(/alcance:[\s\S]*options:[\s\S]*- todo[\s\S]*- solo_archivos/);
  });

  it('el job confirmar no usa secretos y exige REINICIAR (NFR-13.2)', () => {
    const confirmar = wf.slice(pos('  confirmar:'), pos('  reiniciar:'));
    expect(confirmar).not.toContain('secrets.');
    expect(confirmar).toContain("!= 'REINICIAR'");
    expect(confirmar).toContain('exit 1');
  });

  it('el borrado espera la confirmación, pide aprobación y no coincide con despliegues (NFR-13.3)', () => {
    const reiniciar = wf.slice(pos('  reiniciar:'));
    expect(reiniciar).toContain('needs: confirmar');
    expect(reiniciar).toContain('environment: reinicio');
    expect(wf).toMatch(/concurrency:\s*\n\s*group: produccion\s*\n\s*cancel-in-progress: false/);
  });

  it('respalda cifrado antes de borrar y solo sube el archivo cifrado por 7 días (NFR-13.4, NFR-13.5)', () => {
    expect(wf).toContain('set -euo pipefail');
    expect(wf).toContain('--symmetric --cipher-algo AES256');
    expect(wf).toContain('--passphrase-fd 0');
    expect(wf).toContain('retention-days: 7');
    expect(wf).toMatch(/path: respaldo-.*\.tar\.gz\.gpg\n/);
    expect(pos('db dump --linked --data-only --schema public ')).toBeLessThan(pos('upload-artifact'));
    expect(pos('upload-artifact')).toBeLessThan(pos('interno.reiniciar_datos'));
    expect(pos('interno.reiniciar_datos')).toBeLessThan(pos('storage rm --experimental'));
  });

  it("las tablas solo se vacían con alcance 'todo'; los archivos también con 'solo_archivos' (NFR-13.8)", () => {
    const tablas = wf.slice(pos('name: Vaciar tablas'), pos('name: Borrar archivos'));
    expect(tablas).toContain("if: inputs.alcance == 'todo'");
    const archivos = wf.slice(pos('name: Borrar archivos'));
    expect(archivos).not.toContain("if: inputs.alcance == 'todo'");
    expect(archivos).toContain('xargs -r -n 50 npx supabase storage rm --experimental --linked --yes');
    // La ruta se normaliza a ss:///<bucket>/<carpeta>/<archivo>, venga o no con "/" o con el bucket adelante.
    expect(archivos).toContain('ltrimstr("/")');
    expect(archivos).toContain('"ss:///" + .');
    expect(archivos).not.toContain('"ss://" + .');
  });

  it('nunca borra un bucket entero: "storage rm -r ss:///<bucket>" se lleva su configuración', () => {
    const ordenes = wf.split('\n').filter((l) => !l.trim().startsWith('#') && l.includes('storage rm'));
    expect(ordenes.length).toBeGreaterThan(0);
    for (const l of ordenes) expect(l.slice(l.indexOf('storage rm'))).not.toMatch(/\s-r\b|--recursive/);
    expect(wf).toContain("select count(*) from storage.buckets where id in ('productos', 'recibos')");
  });

  it('el actor y la corrida llegan como variables de psql, nunca concatenados en el SQL', () => {
    const tablas = wf.slice(pos('name: Vaciar tablas'), pos('name: Borrar archivos'));
    expect(tablas).toContain("select interno.reiniciar_datos(:'actor', :'corrida');");
    expect(tablas).toContain('-v actor="$ACTOR"');
    expect(tablas).not.toMatch(/reiniciar_datos\([^)]*\$\{\{/);
    expect(tablas).not.toMatch(/psql[^\n]*-c /);
  });

  it('no usa la llave service_role (NFR-06)', () => {
    expect(wf.toLowerCase()).not.toContain('service_role');
  });
});
