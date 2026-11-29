import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { crearApp } from '../src/app';
import { validar } from '../src/lib/validar';
import { envPrueba } from './ayudas';

const app = crearApp();
const env = envPrueba();

describe('salud y rutas inexistentes', () => {
  it('GET /v1/salud responde ok', async () => {
    const r = await app.request('/v1/salud', {}, env);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true });
  });

  it('una ruta inexistente responde 404 NO_ENCONTRADO en español', async () => {
    const r = await app.request('/v1/no-existe', {}, env);
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ codigo: 'NO_ENCONTRADO', mensaje: 'No se encontró el registro.' });
  });
});

describe('CORS (NFR-11.5)', () => {
  it('permite un origen configurado', async () => {
    const r = await app.request('/v1/salud', { headers: { Origin: 'http://localhost:5173' } }, env);
    expect(r.status).toBe(200);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173');
  });

  it('responde el preflight con los métodos y la cabecera Authorization', async () => {
    const r = await app.request(
      '/v1/salud',
      {
        method: 'OPTIONS',
        headers: {
          Origin: 'http://localhost:5173',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'authorization,content-type',
        },
      },
      env,
    );
    expect(r.status).toBe(204);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173');
    expect(r.headers.get('Access-Control-Allow-Headers')?.toLowerCase()).toContain('authorization');
    expect(r.headers.get('Access-Control-Allow-Methods')).toContain('PATCH');
  });

  it('rechaza un origen no permitido sin cabeceras CORS', async () => {
    const r = await app.request('/v1/salud', { headers: { Origin: 'https://malicioso.example' } }, env);
    expect(r.status).toBe(403);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect((await r.json()).codigo).toBe('SIN_PERMISO');
  });

  it('expone X-Total-Count para la paginación', async () => {
    const r = await app.request('/v1/salud', { headers: { Origin: 'http://localhost:5173' } }, env);
    expect(r.headers.get('Access-Control-Expose-Headers')).toContain('X-Total-Count');
  });
});

describe('validar', () => {
  const esquema = z.object({ nombre: z.string().min(3, { error: 'NOMBRE_INVALIDO' }) });

  it('devuelve los datos tipados si son válidos', () => {
    expect(validar(esquema, { nombre: 'Tinto' })).toEqual({ nombre: 'Tinto' });
  });

  it('lanza VALIDACION con los campos y sus códigos', () => {
    try {
      validar(esquema, { nombre: 'x' });
      expect.unreachable();
    } catch (e) {
      expect(e).toMatchObject({
        codigo: 'VALIDACION',
        http: 400,
        message: 'Escribe un nombre de 1 a 80 caracteres.',
        detalle: { campos: { nombre: 'Escribe un nombre de 1 a 80 caracteres.' }, codigos: { nombre: 'NOMBRE_INVALIDO' } },
      });
    }
  });
});

describe('errores inesperados', () => {
  it('se responden como 500 INTERNO sin filtrar el detalle', async () => {
    const appConFallo = crearApp((a) => {
      a.get('/explota', () => {
        throw new Error('detalle técnico secreto');
      });
    });
    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await appConFallo.request('/v1/explota', {}, env);
    expect(r.status).toBe(500);
    const cuerpo = await r.json();
    expect(cuerpo).toEqual({ codigo: 'INTERNO', mensaje: 'Algo salió mal. Intenta de nuevo.' });
    expect(JSON.stringify(cuerpo)).not.toContain('secreto');
    espia.mockRestore();
  });

  it('un cuerpo JSON mal formado responde 400 DATOS_INVALIDOS', async () => {
    const appEco = crearApp((a) => {
      a.post('/eco', async (c) => c.json(await c.req.json()));
    });
    const r = await appEco.request('/v1/eco', { method: 'POST', body: '{malo', headers: { 'Content-Type': 'application/json' } }, env);
    expect(r.status).toBe(400);
    expect((await r.json()).codigo).toBe('DATOS_INVALIDOS');
  });
});
