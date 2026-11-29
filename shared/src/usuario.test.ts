import { describe, expect, it } from 'vitest';
import { DOMINIO_INTERNO, USUARIO_REGEX, esUsuarioValido, normalizarUsuario, usuarioACorreo } from './usuario';

describe('normalizarUsuario', () => {
  it('quita espacios de los extremos y pasa a minúsculas', () => {
    expect(normalizarUsuario('  MaRia ')).toBe('maria');
  });
});

describe('usuarioACorreo', () => {
  it('mapea el usuario al correo interno', () => {
    expect(usuarioACorreo(' Maria ')).toBe('maria@negocio.local');
    expect(DOMINIO_INTERNO).toBe('negocio.local');
  });
});

describe('USUARIO_REGEX', () => {
  it.each(['maria', 'cajero1', 'ana.p', 'luis_r', 'j-p', 'abc', 'a'.repeat(30)])('acepta %j', (u) => {
    expect(USUARIO_REGEX.test(u)).toBe(true);
    expect(esUsuarioValido(u)).toBe(true);
  });

  it.each(['ab', 'a'.repeat(31), 'Maria', 'ma ria', 'maría', 'ana@x', '', 'ñandu'])('rechaza %j', (u) => {
    expect(USUARIO_REGEX.test(u)).toBe(false);
  });

  it('esUsuarioValido normaliza antes de validar', () => {
    expect(esUsuarioValido('  Maria ')).toBe(true);
  });
});
