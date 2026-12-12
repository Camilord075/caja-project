// Genera un par de llaves VAPID para Web Push (design.md §19.4) e imprime cómo subirlas.
// Uso: npm run vapid -w api          → instrucciones
//      node scripts/vapid.mjs --json → solo las llaves (lo usan las pruebas)
// La llave privada nunca se versiona: va como secreto del Worker o en api/.dev.vars (ignorado por git).

const b64u = (bytes) => Buffer.from(bytes).toString('base64url');

const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const publica = b64u(new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey)));
const privada = (await crypto.subtle.exportKey('jwk', par.privateKey)).d;

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ publica, privada }));
} else {
  console.log(`Llaves VAPID nuevas. Guárdalas solo como secretos; no las pegues en el repositorio.

Desarrollo (api/.dev.vars):
  VAPID_PUBLIC_KEY=${publica}
  VAPID_PRIVATE_KEY=${privada}

Producción (una vez, desde api/):
  npx wrangler secret put VAPID_PUBLIC_KEY --env production    # pega: ${publica}
  npx wrangler secret put VAPID_PRIVATE_KEY --env production   # pega la llave privada de arriba

Si cambias las llaves, cada admin debe volver a activar las notificaciones en sus dispositivos.`);
}
