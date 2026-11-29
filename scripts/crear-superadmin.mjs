#!/usr/bin/env node
/**
 * Crea el superadmin inicial (USR-05.2).
 *
 *   SUPABASE_URL=https://xxxx.supabase.co SUPABASE_SERVICE_ROLE_KEY=... npm run crear-superadmin
 *
 * Las llaves se leen SOLO de variables de entorno de la terminal; nada se guarda en disco.
 * La clave temporal se pide por teclado (no como argumento, para que no quede en el historial).
 * El usuario deberá cambiarla al entrar por primera vez.
 */
import { createInterface } from 'node:readline';
import { stdin, stdout, exit } from 'node:process';

const USUARIO = /^[a-z0-9._-]{3,30}$/;
const DOMINIO = 'negocio.local';

const url = process.env.SUPABASE_URL?.replace(/\/$/, '');
const llave = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !llave) {
  console.error('Faltan variables: define SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en la terminal antes de ejecutar el script.');
  exit(1);
}

// Lee línea por línea (funciona igual escribiendo a mano o con la entrada redirigida).
const rl = createInterface({ input: stdin, terminal: false });
const lineas = rl[Symbol.asyncIterator]();
const preguntar = async (texto) => {
  stdout.write(texto);
  const { value } = await lineas.next();
  return (value ?? '').trim();
};

try {
  const usuario = (await preguntar('Usuario (minúsculas, sin espacios): ')).toLowerCase();
  if (!USUARIO.test(usuario)) throw new Error('El usuario debe tener de 3 a 30 letras minúsculas, números, punto, guion o guion bajo.');
  const nombre = await preguntar('Nombre visible: ');
  if (nombre.length < 1 || nombre.length > 80) throw new Error('Escribe un nombre de 1 a 80 caracteres.');
  const clave = await preguntar('Clave temporal (mínimo 8 caracteres): ');
  if (clave.length < 8) throw new Error('La clave temporal debe tener al menos 8 caracteres.');

  let r;
  try {
    r = await fetch(`${url}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: llave, Authorization: `Bearer ${llave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: `${usuario}@${DOMINIO}`,
      password: clave,
      email_confirm: true,
      app_metadata: { usuario, nombre, rol: 'superadmin' },
    }),
  });
  } catch (e) {
    // Error de red: la URL no existe, está mal escrita o el proyecto no está disponible.
    const causa = e?.cause?.code ?? e?.cause?.message ?? e?.message ?? 'desconocida';
    throw new Error(
      `No se pudo conectar con ${url} (${causa}).\n  Revisa SUPABASE_URL: debe ser la "Project URL" del proyecto, ` +
        `como https://<reference-id>.supabase.co, sin nada después de ".co".`,
      { cause: e },
    );
  }
  const cuerpo = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (cuerpo.error_code === 'email_exists' || cuerpo.code === 'email_exists') throw new Error(`El usuario "${usuario}" ya existe.`);
    throw new Error(`Supabase respondió ${r.status}: ${cuerpo.msg ?? cuerpo.message ?? 'error desconocido'}`);
  }
  console.log(`\n✔ Superadmin "${usuario}" creado. Debe cambiar la clave temporal al entrar por primera vez.`);
} catch (e) {
  console.error(`\n✖ ${e instanceof Error ? e.message : e}`);
  exit(1);
} finally {
  rl.close();
}
