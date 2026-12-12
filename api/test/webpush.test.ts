import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { b64u, cifrar, desdeB64u, firmaVapid, generarLlavesVapid, peticionPush, topicoPush } from '../src/lib/webpush';

// RFC 8291, apéndice A: mismo mensaje, llaves y sal → mismo cuerpo byte a byte.
const RFC = {
  texto: 'When I grow up, I want to be a watermelon',
  asPrivada: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  asPublica: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  uaPublica: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  sal: 'DGv6ra1nlYgDCS1FRnbzlw',
  cuerpo:
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

async function llaveEcdh(publica: string, privada: string) {
  const p = desdeB64u(publica);
  return crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', d: privada, x: b64u(p.slice(1, 33)), y: b64u(p.slice(33, 65)), ext: true },
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits'],
  );
}

describe('cifrado aes128gcm (RFC 8291)', () => {
  it('coincide con el vector del apéndice A', async () => {
    const privada = await llaveEcdh(RFC.asPublica, RFC.asPrivada);
    const cuerpo = await cifrar(new TextEncoder().encode(RFC.texto), desdeB64u(RFC.uaPublica), desdeB64u(RFC.auth), {
      sal: desdeB64u(RFC.sal),
      efimera: { privada, publica: desdeB64u(RFC.asPublica) },
    });
    expect(b64u(cuerpo)).toBe(RFC.cuerpo);
  });

  it('sin opciones usa sal y llave efímera nuevas en cada mensaje', async () => {
    const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const uaPublica = new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey));
    const auth = crypto.getRandomValues(new Uint8Array(16));
    const a = await cifrar(new TextEncoder().encode('hola'), uaPublica, auth);
    const b = await cifrar(new TextEncoder().encode('hola'), uaPublica, auth);
    expect(b64u(a.slice(0, 16))).not.toBe(b64u(b.slice(0, 16)));
    // sal(16) + rs(4) + idlen(1) + llave(65) + texto(4) + delimitador(1) + etiqueta(16)
    expect(a.length).toBe(16 + 4 + 1 + 65 + 4 + 1 + 16);
  });
});

describe('VAPID (RFC 8292)', () => {
  it('firma un JWT ES256 verificable con la llave pública', async () => {
    const llaves = await generarLlavesVapid();
    const ahora = Date.UTC(2026, 11, 12, 12);
    const cabecera = await firmaVapid({ ...llaves, sujeto: 'https://caja-project.pages.dev' }, 'https://fcm.googleapis.com', ahora);
    const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(cabecera) ?? [];
    expect(k).toBe(llaves.publica);
    const [h, c, f] = jwt!.split('.');
    expect(JSON.parse(new TextDecoder().decode(desdeB64u(h!)))).toEqual({ typ: 'JWT', alg: 'ES256' });
    const claims = JSON.parse(new TextDecoder().decode(desdeB64u(c!)));
    expect(claims).toEqual({ aud: 'https://fcm.googleapis.com', exp: ahora / 1000 + 12 * 3600, sub: 'https://caja-project.pages.dev' });
    expect(claims.exp - ahora / 1000).toBeLessThanOrEqual(24 * 3600);
    const publica = await crypto.subtle.importKey('raw', desdeB64u(llaves.publica), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const valida = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publica, desdeB64u(f!), new TextEncoder().encode(`${h}.${c}`));
    expect(valida).toBe(true);
  });

  it('las llaves tienen el tamaño del estándar', async () => {
    const { publica, privada } = await generarLlavesVapid();
    expect(desdeB64u(publica)).toHaveLength(65);
    expect(desdeB64u(publica)[0]).toBe(4);
    expect(desdeB64u(privada)).toHaveLength(32);
  });
});

describe('petición push', () => {
  it('lleva las cabeceras del estándar', async () => {
    const vapid = { ...(await generarLlavesVapid()), sujeto: 'https://caja-project.pages.dev' };
    const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const p256dh = b64u(new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey)));
    const auth = b64u(crypto.getRandomValues(new Uint8Array(16)));
    const id = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
    const r = await peticionPush({ endpoint: 'https://push.test/abc/123', p256dh, auth }, '{"titulo":"x"}', vapid, { topico: topicoPush(id) });
    expect(r.method).toBe('POST');
    expect(r.url).toBe('https://push.test/abc/123');
    expect(r.headers.get('content-encoding')).toBe('aes128gcm');
    expect(r.headers.get('content-type')).toBe('application/octet-stream');
    expect(r.headers.get('ttl')).toBe('86400');
    expect(r.headers.get('urgency')).toBe('high');
    expect(r.headers.get('authorization')).toMatch(/^vapid t=.+, k=/);
    const topico = r.headers.get('topic')!;
    expect(topico).toMatch(/^[A-Za-z0-9_-]{1,32}$/);
    expect(topico).toBe(topicoPush(id));
    // La audiencia del JWT es el origen del endpoint.
    const jwt = /t=([^,]+)/.exec(r.headers.get('authorization')!)![1]!;
    expect(JSON.parse(new TextDecoder().decode(desdeB64u(jwt.split('.')[1]!))).aud).toBe('https://push.test');
  });
});

describe('npm run vapid', () => {
  it('genera un par que firma y verifica', async () => {
    const script = fileURLToPath(new URL('../scripts/vapid.mjs', import.meta.url));
    const salida = execFileSync(process.execPath, [script, '--json']).toString();
    const llaves = JSON.parse(salida) as { publica: string; privada: string };
    const cabecera = await firmaVapid({ ...llaves, sujeto: 'https://caja-project.pages.dev' }, 'https://push.test');
    const [, jwt] = /^vapid t=([^,]+),/.exec(cabecera) ?? [];
    const [h, c, f] = jwt!.split('.');
    const publica = await crypto.subtle.importKey('raw', desdeB64u(llaves.publica), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publica, desdeB64u(f!), new TextEncoder().encode(`${h}.${c}`))).toBe(true);
  });
});
