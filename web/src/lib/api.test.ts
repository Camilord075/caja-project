import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorApi, crearClienteApi } from './api';

const BASE = 'http://api.prueba/v1';
const ahora = () => Math.floor(Date.now() / 1000);

function json(cuerpo: unknown, status = 200, cabeceras: Record<string, string> = {}) {
  return new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json', ...cabeceras } });
}

function memoria() {
  const datos = new Map<string, string>();
  return {
    leer: (k: string) => datos.get(k) ?? null,
    escribir: (k: string, v: string) => void datos.set(k, v),
    borrar: (k: string) => void datos.delete(k),
    datos,
  };
}

let almacen: ReturnType<typeof memoria>;
let alExpirar: ReturnType<typeof vi.fn<() => void>>;

beforeEach(() => {
  almacen = memoria();
  alExpirar = vi.fn<() => void>();
});

function cliente(fetchFalso: typeof fetch) {
  return crearClienteApi({ baseUrl: BASE, fetch: fetchFalso, almacen, alExpirar });
}

describe('peticiones', () => {
  it('agrega el Bearer y serializa el cuerpo JSON', async () => {
    const f = vi.fn<typeof fetch>(async () => json({ ok: true }));
    const api = cliente(f);
    api.fijarTokens({ access_token: 'A1', refresh_token: 'R1', expira_en: ahora() + 3600 });
    await api.pedir('POST', '/turnos', { cuerpo: { base: 1000 } });
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe(`${BASE}/turnos`);
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer A1');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
    expect(init?.body).toBe('{"base":1000}');
  });

  it('arma la query string omitiendo valores vacíos', async () => {
    const f = vi.fn<typeof fetch>(async () => json([]));
    await cliente(f).pedir('GET', '/turnos', { consulta: { desde: '2026-12-01', usuario_id: undefined, pagina: 2 } });
    expect(f.mock.calls[0]![0]).toBe(`${BASE}/turnos?desde=2026-12-01&pagina=2`);
  });

  it('pedirPagina devuelve los datos y el total de X-Total-Count', async () => {
    const f = vi.fn<typeof fetch>(async () => json([{ id: 1 }], 200, { 'X-Total-Count': '37' }));
    expect(await cliente(f).pedirPagina('GET', '/turnos')).toEqual({ datos: [{ id: 1 }], total: 37 });
  });

  it('una respuesta 204 devuelve undefined', async () => {
    const f = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
    expect(await cliente(f).pedir('POST', '/auth/salir')).toBeUndefined();
  });

  it('guarda el refresh token en el almacén y el access token solo en memoria', () => {
    const api = cliente(vi.fn());
    api.fijarTokens({ access_token: 'A1', refresh_token: 'R1', expira_en: ahora() + 3600 });
    expect([...almacen.datos.values()]).toEqual(['R1']);
    api.limpiarTokens();
    expect(almacen.datos.size).toBe(0);
  });
});

describe('errores', () => {
  it('convierte la respuesta de error en ErrorApi con su mensaje en español', async () => {
    const f = vi.fn<typeof fetch>(async () =>
      json({ codigo: 'PAGOS_NO_CUADRAN', mensaje: 'Los pagos no suman el total de la venta.', detalle: { total: 7000 } }, 400),
    );
    const e = await cliente(f).pedir('POST', '/ventas').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErrorApi);
    expect(e).toMatchObject({ codigo: 'PAGOS_NO_CUADRAN', http: 400, message: 'Los pagos no suman el total de la venta.', detalle: { total: 7000 } });
  });

  it('una respuesta que no es JSON da el error genérico', async () => {
    const f = vi.fn<typeof fetch>(async () => new Response('<html>502</html>', { status: 502 }));
    await expect(cliente(f).pedir('GET', '/yo')).rejects.toMatchObject({ codigo: 'INTERNO', message: 'Algo salió mal. Intenta de nuevo.' });
  });

  it('una falla de red da SIN_CONEXION', async () => {
    const f = vi.fn<typeof fetch>(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(cliente(f).pedir('GET', '/yo')).rejects.toMatchObject({ codigo: 'SIN_CONEXION' });
  });
});

describe('refresco del token (AUTH-06)', () => {
  it('ante 401 TOKEN_EXPIRADO refresca una sola vez para varias peticiones y las reintenta', async () => {
    let refrescos = 0;
    const f = vi.fn<typeof fetch>(async (url, init) => {
      const u = String(url);
      if (u.endsWith('/auth/refrescar')) {
        refrescos += 1;
        await new Promise((r) => setTimeout(r, 10));
        return json({ access_token: 'A2', refresh_token: 'R2', expira_en: ahora() + 3600 });
      }
      const auth = new Headers(init?.headers).get('Authorization');
      return auth === 'Bearer A2'
        ? json({ ruta: u })
        : json({ codigo: 'TOKEN_EXPIRADO', mensaje: 'Tu sesión expiró. Ingresa de nuevo.' }, 401);
    });
    const api = cliente(f);
    api.fijarTokens({ access_token: 'A1', refresh_token: 'R1', expira_en: ahora() + 3600 });

    const resultados = await Promise.all([api.pedir('GET', '/a'), api.pedir('GET', '/b'), api.pedir('GET', '/c')]);

    expect(refrescos).toBe(1);
    expect(resultados).toEqual([{ ruta: `${BASE}/a` }, { ruta: `${BASE}/b` }, { ruta: `${BASE}/c` }]);
    expect(almacen.leer('caja:refresh')).toBe('R2');
    const cuerpoRefresco = f.mock.calls.find(([u]) => String(u).endsWith('/auth/refrescar'))![1]!.body;
    expect(cuerpoRefresco).toBe('{"refresh_token":"R1"}');
  });

  it('si el refresco falla, limpia la sesión, avisa y lanza SESION_EXPIRADA', async () => {
    const f = vi.fn<typeof fetch>(async (url) =>
      String(url).endsWith('/auth/refrescar')
        ? json({ codigo: 'SESION_EXPIRADA', mensaje: 'Tu sesión expiró. Ingresa de nuevo.' }, 401)
        : json({ codigo: 'TOKEN_EXPIRADO', mensaje: '' }, 401),
    );
    const api = cliente(f);
    api.fijarTokens({ access_token: 'A1', refresh_token: 'R1', expira_en: ahora() + 3600 });
    await expect(api.pedir('GET', '/yo')).rejects.toMatchObject({ codigo: 'SESION_EXPIRADA' });
    expect(alExpirar).toHaveBeenCalledOnce();
    expect(almacen.datos.size).toBe(0);
    expect(api.tieneSesion()).toBe(false);
  });

  it('refresca antes de pedir cuando faltan menos de 60 s para que venza', async () => {
    const f = vi.fn<typeof fetch>(async (url) =>
      String(url).endsWith('/auth/refrescar')
        ? json({ access_token: 'A2', refresh_token: 'R2', expira_en: ahora() + 3600 })
        : json({ ok: true }),
    );
    const api = cliente(f);
    api.fijarTokens({ access_token: 'A1', refresh_token: 'R1', expira_en: ahora() + 30 });
    await api.pedir('GET', '/yo');
    expect(f.mock.calls.map(([u]) => String(u))).toEqual([`${BASE}/auth/refrescar`, `${BASE}/yo`]);
    expect(new Headers(f.mock.calls[1]![1]?.headers).get('Authorization')).toBe('Bearer A2');
  });

  it('restaurar() recupera la sesión desde el refresh token guardado', async () => {
    almacen.escribir('caja:refresh', 'R9');
    const f = vi.fn<typeof fetch>(async () => json({ access_token: 'A9', refresh_token: 'R10', expira_en: ahora() + 3600 }));
    const api = cliente(f);
    expect(await api.restaurar()).toBe(true);
    expect(api.tieneSesion()).toBe(true);
    expect(almacen.leer('caja:refresh')).toBe('R10');
  });

  it('restaurar() sin refresh token guardado devuelve false sin pedir nada', async () => {
    const f = vi.fn<typeof fetch>();
    expect(await cliente(f).restaurar()).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
});
