import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearUsuario, pedir } from './ayudas';

afterEach(() => vi.restoreAllMocks());

describe('logs sin datos sensibles (NFR-11.8, USR-04)', () => {
  it('ni la clave ni los tokens aparecen en los logs del login y del cambio de clave', async () => {
    const lineas: string[] = [];
    const guardar = (...args: unknown[]) => lineas.push(args.map(String).join(' '));
    vi.spyOn(console, 'log').mockImplementation(guardar);
    vi.spyOn(console, 'error').mockImplementation(guardar);
    vi.spyOn(console, 'warn').mockImplementation(guardar);

    const u = await crearUsuario({ clave: 'ClaveSecreta-123' });
    const login = await pedir('POST', '/auth/login', { cuerpo: { usuario: u.usuario, clave: 'ClaveSecreta-123' } });
    expect(login.status).toBe(200);
    await pedir('POST', '/auth/login', { cuerpo: { usuario: u.usuario, clave: 'OtraClaveMala-999' } });
    await pedir('POST', '/auth/cambiar-clave', {
      token: login.cuerpo.access_token,
      cuerpo: { actual: 'ClaveSecreta-123', nueva: 'ClaveNueva-456' },
    });

    const todo = lineas.join('\n');
    expect(lineas.length).toBeGreaterThan(0);
    for (const secreto of ['ClaveSecreta-123', 'OtraClaveMala-999', 'ClaveNueva-456', login.cuerpo.access_token, login.cuerpo.refresh_token]) {
      expect(todo).not.toContain(secreto);
    }
  });
});
