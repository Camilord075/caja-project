/**
 * Web Push estándar con Web Crypto, sin dependencias (design.md §19.4, NOTIF-03.3, NOTIF-05.3):
 * - cifrado `aes128gcm` del contenido (RFC 8291 sobre RFC 8188);
 * - firma VAPID con JWT ES256 (RFC 8292).
 * Funciona igual en Cloudflare Workers y en Node 20+.
 */

export interface SuscripcionPush {
  endpoint: string;
  /** Llave pública P-256 del navegador, base64url (65 bytes sin comprimir). */
  p256dh: string;
  /** Secreto de autenticación del navegador, base64url (16 bytes). */
  auth: string;
}

export interface LlavesVapid {
  /** base64url, 65 bytes sin comprimir. */
  publica: string;
  /** base64url, 32 bytes (`d`). */
  privada: string;
  /** `https:` o `mailto:` de contacto para el servicio push. */
  sujeto: string;
}

const texto = new TextEncoder();
/** Bytes respaldados por un ArrayBuffer normal (lo que pide Web Crypto). */
type Bytes = Uint8Array<ArrayBuffer>;

export function b64u(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function desdeB64u(s: string): Bytes {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

function unir(...partes: Uint8Array[]): Bytes {
  const total = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of partes) {
    total.set(p, i);
    i += p.length;
  }
  return total;
}

async function hkdf(ikm: Bytes, sal: Bytes, info: Bytes, bytes: number): Promise<Bytes> {
  const llave = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sal, info }, llave, bytes * 8));
}

function jwkP256(publica: Bytes, d?: string): JsonWebKey {
  return { kty: 'EC', crv: 'P-256', x: b64u(publica.slice(1, 33)), y: b64u(publica.slice(33, 65)), ...(d ? { d } : {}), ext: true };
}

export interface OpcionesCifrado {
  /** Solo para pruebas (vector de RFC 8291): sal fija de 16 bytes. */
  sal?: Bytes;
  /** Solo para pruebas: llave efímera fija del servidor. */
  efimera?: { privada: CryptoKey; publica: Bytes };
}

/** Cifra un mensaje para una suscripción en un único registro `aes128gcm`. */
export async function cifrar(contenido: Bytes, uaPublica: Bytes, auth: Bytes, opciones: OpcionesCifrado = {}): Promise<Bytes> {
  let efimera = opciones.efimera;
  if (!efimera) {
    const par = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    efimera = { privada: par.privateKey, publica: new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey)) };
  }
  const sal = opciones.sal ?? crypto.getRandomValues(new Uint8Array(16));

  const ua = await crypto.subtle.importKey('raw', uaPublica, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: ua }, efimera.privada, 256));

  // RFC 8291 §3.4: IKM = HKDF(auth, ecdh, "WebPush: info" || 0 || ua_public || as_public)
  const ikm = await hkdf(ecdh, auth, unir(texto.encode('WebPush: info\0'), uaPublica, efimera.publica), 32);
  // RFC 8188 §2.2 y §2.3
  const cek = await hkdf(ikm, sal, texto.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(ikm, sal, texto.encode('Content-Encoding: nonce\0'), 12);

  const llave = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // Un solo registro: contenido + delimitador 0x02 (último registro), sin relleno extra.
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, llave, unir(contenido, new Uint8Array([2]))));

  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096);
  return unir(sal, rs, new Uint8Array([efimera.publica.length]), efimera.publica, cifrado);
}

/** Cabecera `Authorization` VAPID para la audiencia (origen del endpoint). Vale 12 horas. */
export async function firmaVapid(vapid: LlavesVapid, audiencia: string, ahora = Date.now()): Promise<string> {
  const publica = desdeB64u(vapid.publica);
  const llave = await crypto.subtle.importKey('jwk', jwkP256(publica, vapid.privada), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const cabecera = b64u(texto.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(texto.encode(JSON.stringify({ aud: audiencia, exp: Math.floor(ahora / 1000) + 12 * 3600, sub: vapid.sujeto })));
  // Web Crypto firma ECDSA en formato r || s (IEEE P1363), el que pide JWS.
  const firma = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, llave, texto.encode(`${cabecera}.${claims}`)));
  return `vapid t=${cabecera}.${claims}.${b64u(firma)}, k=${vapid.publica}`;
}

/** Cabecera `Topic` (≤ 32 caracteres base64url): el id de la solicitud sin guiones. */
export function topicoPush(idSolicitud: string): string {
  return idSolicitud.replace(/-/g, '').slice(0, 32);
}

export interface OpcionesPeticion {
  topico?: string;
  ttl?: number;
  urgencia?: 'very-low' | 'low' | 'normal' | 'high';
  ahora?: number;
}

/** Arma la petición al servicio push del navegador (FCM, Mozilla, Apple…). */
export async function peticionPush(s: SuscripcionPush, contenido: string, vapid: LlavesVapid, o: OpcionesPeticion = {}): Promise<Request> {
  const cuerpo = await cifrar(texto.encode(contenido), desdeB64u(s.p256dh), desdeB64u(s.auth));
  const cabeceras: Record<string, string> = {
    'content-encoding': 'aes128gcm',
    'content-type': 'application/octet-stream',
    ttl: String(o.ttl ?? 86400),
    urgency: o.urgencia ?? 'high',
    authorization: await firmaVapid(vapid, new URL(s.endpoint).origin, o.ahora),
  };
  if (o.topico) cabeceras.topic = o.topico;
  return new Request(s.endpoint, { method: 'POST', headers: cabeceras, body: cuerpo });
}

/** Par nuevo de llaves VAPID (base64url). */
export async function generarLlavesVapid(): Promise<{ publica: string; privada: string }> {
  const par = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const publica = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
  const jwk = await crypto.subtle.exportKey('jwk', par.privateKey);
  return { publica: b64u(publica), privada: jwk.d! };
}
