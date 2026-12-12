import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ContenidoPush } from '@caja/shared/tipos';
import { b64u, desdeB64u, generarLlavesVapid, topicoPush } from '../src/lib/webpush';
import { clienteDe, crearUsuario, entrar, pedir, servicio, usuarioUnico } from './ayudas';

// ---------- Servicio push falso (NOTIF-03) ----------
// Intercepta solo https://push.test; Supabase local sigue usando el fetch real.
interface Recibido { endpoint: string; cabeceras: Headers; cuerpo: Uint8Array }
let recibidos: Recibido[] = [];
let respuestaPush: (endpoint: string) => Promise<Response> = async () => new Response(null, { status: 201 });
const fetchReal = globalThis.fetch;
vi.spyOn(globalThis, 'fetch').mockImplementation(async (entrada, init) => {
  const peticion = new Request(entrada as RequestInfo, init);
  if (!peticion.url.startsWith('https://push.test/')) return fetchReal(entrada as RequestInfo, init);
  recibidos.push({ endpoint: peticion.url, cabeceras: peticion.headers, cuerpo: new Uint8Array(await peticion.arrayBuffer()) });
  return respuestaPush(peticion.url);
});
afterEach(() => {
  recibidos = [];
  respuestaPush = async () => new Response(null, { status: 201 });
});

/** Un "navegador" con sus llaves ECDH, capaz de descifrar lo que le llega (RFC 8291). */
async function navegador() {
  const par = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const publica = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const endpoint = `https://push.test/${crypto.randomUUID()}`;
  return {
    endpoint,
    suscripcion: { endpoint, expirationTime: null, keys: { p256dh: b64u(publica), auth: b64u(auth) } },
    async descifrar(cuerpo: Uint8Array): Promise<ContenidoPush> {
      const sal = cuerpo.slice(0, 16);
      const idlen = cuerpo[20]!;
      const asPublica = cuerpo.slice(21, 21 + idlen);
      const cifrado = cuerpo.slice(21 + idlen);
      const as = await crypto.subtle.importKey('raw', asPublica, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
      const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: as }, par.privateKey, 256));
      const hkdf = async (ikm: Uint8Array, s: Uint8Array, info: Uint8Array, n: number) =>
        new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s as BufferSource, info: info as BufferSource },
          await crypto.subtle.importKey('raw', ikm as BufferSource, 'HKDF', false, ['deriveBits']), n * 8));
      const t = new TextEncoder();
      const ikm = await hkdf(ecdh, auth, new Uint8Array([...t.encode('WebPush: info\0'), ...publica, ...asPublica]), 32);
      const cek = await hkdf(ikm, sal, t.encode('Content-Encoding: aes128gcm\0'), 16);
      const nonce = await hkdf(ikm, sal, t.encode('Content-Encoding: nonce\0'), 12);
      const llave = await crypto.subtle.importKey('raw', cek as BufferSource, 'AES-GCM', false, ['decrypt']);
      const claro = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce as BufferSource }, llave, cifrado as BufferSource));
      expect(claro.at(-1)).toBe(2); // delimitador del último registro
      return JSON.parse(new TextDecoder().decode(claro.slice(0, -1)));
    },
  };
}

let vapid: { VAPID_PUBLIC_KEY: string; VAPID_PRIVATE_KEY: string; VAPID_SUBJECT: string };
let cajero: { id: string; token: string };
let admin: { id: string; token: string };
let admin2: { id: string; token: string };
let producto: string;

beforeAll(async () => {
  const llaves = await generarLlavesVapid();
  vapid = { VAPID_PUBLIC_KEY: llaves.publica, VAPID_PRIVATE_KEY: llaves.privada, VAPID_SUBJECT: 'https://caja-project.pages.dev' };
  const c = await crearUsuario();
  cajero = { id: c.id, token: (await entrar(c)).access_token };
  const a = await crearUsuario({ rol: 'admin' });
  admin = { id: a.id, token: (await entrar(a)).access_token };
  const a2 = await crearUsuario({ rol: 'admin' });
  admin2 = { id: a2.id, token: (await entrar(a2)).access_token };
  expect((await pedir('POST', '/turnos', { token: cajero.token, cuerpo: { base: 0 } })).status).toBe(201);
  const { data } = await servicio().from('productos').insert({ nombre: usuarioUnico('Notif '), categoria: 'Pruebas', precio: 4000, existencias: 1000 }).select('id').single();
  producto = data!.id;
});

const egreso = (concepto = 'Bolsa de hielo') => ({ tipo: 'egreso', concepto, monto: 25000, metodo: 'efectivo' });

async function suscribir(token: string) {
  const n = await navegador();
  const r = await pedir('PUT', '/push/suscripcion', { token, cuerpo: n.suscripcion });
  expect(r.status).toBe(204);
  return n;
}

describe('rutas de notificaciones (NOTIF-02, NOTIF-05.1)', () => {
  it('el admin lista, consulta y marca sus notificaciones', async () => {
    const m = await pedir('POST', '/movimientos', { token: cajero.token, cuerpo: egreso('Rutas de notificaciones') });
    expect(m.status).toBe(201);

    const lista = await pedir('GET', '/notificaciones', { token: admin.token });
    expect(lista.status).toBe(200);
    const n = lista.cuerpo.items.find((x: { movimiento_id: string }) => x.movimiento_id === m.cuerpo.id);
    expect(n).toMatchObject({ tipo: 'egreso_pendiente', titulo: 'Egreso pendiente', leida_en: null, resultado: null });
    expect(n.cuerpo).toMatch(/^\$ 25\.000 · Rutas de notificaciones · /);
    expect(lista.cuerpo.sin_leer).toBeGreaterThanOrEqual(1);

    const una = await pedir('GET', `/notificaciones/${n.id}`, { token: admin.token });
    expect(una.cuerpo.id).toBe(n.id);
    expect((await pedir('GET', `/notificaciones/${n.id}`, { token: admin2.token })).cuerpo.codigo).toBe('NO_ENCONTRADO');
    expect((await pedir('GET', '/notificaciones/no-es-uuid', { token: admin.token })).status).toBe(400);

    const marcar = await pedir('POST', '/notificaciones/leidas', { token: admin.token, cuerpo: { ids: [n.id] } });
    expect(marcar.cuerpo).toEqual({ cambiadas: 1 });
    const todas = await pedir('POST', '/notificaciones/leidas', { token: admin.token, cuerpo: {} });
    expect(todas.status).toBe(200);
    const contador = await pedir('GET', '/pendientes/contador', { token: admin.token });
    expect(contador.cuerpo).toEqual({ total: expect.any(Number), notificaciones: 0 });
  });

  it('el cajero no lee notificaciones ni se suscribe, pero puede borrar su suscripción', async () => {
    expect((await pedir('GET', '/notificaciones', { token: cajero.token })).status).toBe(403);
    expect((await pedir('POST', '/notificaciones/leidas', { token: cajero.token, cuerpo: {} })).status).toBe(403);
    const n = await navegador();
    expect((await pedir('PUT', '/push/suscripcion', { token: cajero.token, cuerpo: n.suscripcion })).status).toBe(403);
    expect((await pedir('DELETE', '/push/suscripcion', { token: cajero.token, cuerpo: { endpoint: n.endpoint } })).status).toBe(204);
  });

  it('valida la suscripción y exige sesión', async () => {
    const n = await navegador();
    expect((await pedir('PUT', '/push/suscripcion', { token: admin.token, cuerpo: { ...n.suscripcion, endpoint: 'http://push.test/x' } })).status).toBe(400);
    expect((await pedir('GET', '/notificaciones')).status).toBe(401);
  });

  it('entrega la llave pública VAPID, o null si no está configurada', async () => {
    expect((await pedir('GET', '/push/llave', { token: admin.token, env: vapid })).cuerpo).toEqual({ llave_publica: vapid.VAPID_PUBLIC_KEY });
    expect((await pedir('GET', '/push/llave', { token: admin.token })).cuerpo).toEqual({ llave_publica: null });
  });
});

describe('envío push al registrar solicitudes (NOTIF-03)', () => {
  it('un egreso de cajero llega cifrado a cada dispositivo de los admins', async () => {
    const n1 = await suscribir(admin.token);
    const n2 = await suscribir(admin2.token);
    const m = await pedir('POST', '/movimientos', { token: cajero.token, cuerpo: egreso('Push del egreso'), env: vapid });
    expect(m.status).toBe(201);

    for (const n of [n1, n2]) {
      const r = recibidos.find((x) => x.endpoint === n.endpoint);
      expect(r, 'llegó al dispositivo').toBeDefined();
      expect(r!.cabeceras.get('ttl')).toBe('86400');
      expect(r!.cabeceras.get('urgency')).toBe('high');
      expect(r!.cabeceras.get('topic')).toBe(topicoPush(m.cuerpo.id));
      expect(r!.cabeceras.get('authorization')).toMatch(new RegExp(`^vapid t=.+, k=${vapid.VAPID_PUBLIC_KEY}$`));
      const contenido = await n.descifrar(r!.cuerpo);
      expect(contenido).toMatchObject({ titulo: 'Egreso pendiente', tag: `egreso_pendiente-${m.cuerpo.id}` });
      expect(contenido.cuerpo).toMatch(/^\$ 25\.000 · Push del egreso · /);
      expect(contenido.url).toBe(`/admin/pendientes?notificacion=${contenido.notificacion_id}`);
    }
    // Cada admin recibe su propia notificación.
    const ids = await Promise.all([n1, n2].map(async (n) => (await n.descifrar(recibidos.find((x) => x.endpoint === n.endpoint)!.cuerpo)).notificacion_id));
    expect(new Set(ids).size).toBe(2);

    const { data } = await servicio().from('notificaciones').select('push_enviado_en').eq('movimiento_id', m.cuerpo.id);
    expect(data!.every((x) => x.push_enviado_en !== null)).toBe(true);
  });

  it('una solicitud de anulación también se envía', async () => {
    const n = await suscribir(admin.token);
    const { data } = await clienteDe(cajero.token).rpc('registrar_venta', {
      p_clave: crypto.randomUUID(),
      p_items: [{ producto_id: producto, cantidad: 1, precio: 4000 }],
      p_pagos: [{ metodo: 'efectivo', monto: 4000 }],
    });
    const venta = (data as { venta_id: string; numero: number });
    const r = await pedir('POST', `/ventas/${venta.venta_id}/solicitar-anulacion`, { token: cajero.token, cuerpo: { motivo: 'Cobro doble' }, env: vapid });
    expect(r.status).toBe(200);
    const llegado = recibidos.find((x) => x.endpoint === n.endpoint);
    const contenido = await n.descifrar(llegado!.cuerpo);
    expect(contenido).toMatchObject({ titulo: 'Solicitud de anulación', tag: `anulacion_solicitada-${venta.venta_id}` });
    expect(contenido.cuerpo).toBe(`Venta #${venta.numero} · $ 4.000 · Cobro doble · Prueba ${(await servicio().from('perfiles').select('usuario').eq('id', cajero.id).single()).data!.usuario}`);
  });

  it('el egreso de un admin no se envía', async () => {
    const n = await suscribir(admin2.token);
    expect((await pedir('POST', '/turnos', { token: admin.token, cuerpo: { base: 0 } })).status).toBe(201);
    expect((await pedir('POST', '/movimientos', { token: admin.token, cuerpo: egreso('Egreso de admin'), env: vapid })).status).toBe(201);
    expect(recibidos.find((x) => x.endpoint === n.endpoint)).toBeUndefined();
  });

  it('un 410 borra la suscripción; un 500 no cambia la respuesta', async () => {
    const vencida = await suscribir(admin.token);
    const fallida = await suscribir(admin2.token);
    respuestaPush = async (endpoint) => new Response(null, { status: endpoint === vencida.endpoint ? 410 : endpoint === fallida.endpoint ? 500 : 201 });
    const errores = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const m = await pedir('POST', '/movimientos', { token: cajero.token, cuerpo: egreso('Con fallas'), env: vapid });
    expect(m.status).toBe(201);
    const { data } = await servicio().from('suscripciones_push').select('endpoint').in('endpoint', [vencida.endpoint, fallida.endpoint]);
    expect(data!.map((x) => x.endpoint)).toEqual([fallida.endpoint]);
    // El log dice el estado y el host, nunca el endpoint ni las llaves (NOTIF-05.4).
    const logs = errores.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logs).toContain('push_fallido');
    expect(logs).toContain('push.test');
    expect(logs).not.toContain(fallida.endpoint);
    expect(logs).not.toContain(fallida.suscripcion.keys.p256dh);
    errores.mockRestore();
  });

  it('no espera al servicio push: la respuesta sale antes (waitUntil)', async () => {
    const n = await suscribir(admin.token);
    const soltar: (() => void)[] = [];
    respuestaPush = () => new Promise((r) => soltar.push(() => r(new Response(null, { status: 201 }))));
    const pendientes: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => pendientes.push(p), passThroughOnException: () => {} };
    const m = await pedir('POST', '/movimientos', { token: cajero.token, cuerpo: egreso('Push lento'), env: vapid, ctx });
    expect(m.status).toBe(201);
    expect(pendientes).toHaveLength(1);
    await vi.waitFor(() => expect(recibidos.find((x) => x.endpoint === n.endpoint)).toBeDefined());
    respuestaPush = async () => new Response(null, { status: 201 });
    soltar.forEach((f) => f());
    await Promise.all(pendientes);
  });

  it('no reenvía lo ya enviado y sin VAPID no envía nada', async () => {
    const n = await suscribir(admin.token);
    const m = await pedir('POST', '/movimientos', { token: cajero.token, cuerpo: egreso('Sin llaves') });
    expect(m.status).toBe(201);
    expect(recibidos.find((x) => x.endpoint === n.endpoint)).toBeUndefined();

    const { enviarPendientes } = await import('../src/lib/notificar');
    const { envPrueba } = await import('./ayudas');
    await enviarPendientes(envPrueba(vapid), { movimiento_id: m.cuerpo.id });
    expect(recibidos.filter((x) => x.endpoint === n.endpoint)).toHaveLength(1);
    await enviarPendientes(envPrueba(vapid), { movimiento_id: m.cuerpo.id });
    expect(recibidos.filter((x) => x.endpoint === n.endpoint)).toHaveLength(1);
  });

  it('cerrar sesión en un dispositivo borra solo esa suscripción', async () => {
    const a = await suscribir(admin.token);
    const b = await suscribir(admin.token);
    expect((await pedir('DELETE', '/push/suscripcion', { token: admin.token, cuerpo: { endpoint: a.endpoint } })).status).toBe(204);
    const { data } = await servicio().from('suscripciones_push').select('endpoint').in('endpoint', [a.endpoint, b.endpoint]);
    expect(data!.map((x) => x.endpoint)).toEqual([b.endpoint]);
    expect(desdeB64u(b.suscripcion.keys.p256dh)).toHaveLength(65);
  });
});
