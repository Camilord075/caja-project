import { ErrorApi } from './errores';

export const MAX_BYTES_IMAGEN = 1024 * 1024;

const TIPOS = { 'image/webp': 'webp', 'image/jpeg': 'jpg' } as const;
export type TipoImagen = keyof typeof TIPOS;

function esWebp(b: Uint8Array) {
  const ascii = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
  return b.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP';
}
const esJpeg = (b: Uint8Array) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

/**
 * Valida una imagen recibida como cuerpo binario (PROD-03.4, MOV-01.3):
 * tipo WebP o JPEG, de 1 byte a 1 MiB y con la firma de bytes que corresponde al tipo.
 */
export async function leerImagen(req: Request): Promise<{ bytes: Uint8Array; tipo: TipoImagen; extension: string }> {
  const tipo = (req.headers.get('Content-Type') ?? '').split(';')[0]!.trim().toLowerCase();
  if (!(tipo in TIPOS)) throw new ErrorApi('IMAGEN_INVALIDA');
  const largo = Number(req.headers.get('Content-Length') ?? 0);
  if (largo > MAX_BYTES_IMAGEN) throw new ErrorApi('IMAGEN_INVALIDA');
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_BYTES_IMAGEN) throw new ErrorApi('IMAGEN_INVALIDA');
  const t = tipo as TipoImagen;
  if (t === 'image/webp' ? !esWebp(bytes) : !esJpeg(bytes)) throw new ErrorApi('IMAGEN_INVALIDA');
  return { bytes, tipo: t, extension: TIPOS[t] };
}

/** Traduce un error de Storage al catálogo. */
export function desdeStorage(err: { statusCode?: string | number; status?: number; message?: string }): ErrorApi {
  const estado = Number(err.statusCode ?? err.status ?? 0);
  if (estado === 403 || /row-level security|unauthorized/i.test(err.message ?? '')) return new ErrorApi('SIN_PERMISO');
  if (estado === 413 || estado === 415) return new ErrorApi('IMAGEN_INVALIDA');
  return new ErrorApi('INTERNO');
}
