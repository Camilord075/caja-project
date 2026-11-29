import { ErrorApi } from './api';

/** Compresión de fotos en el navegador (PROD-03.1, MOV-01.3, NFR-03.2; design.md §8.7). */
export const MAX_LADO = 800;
export const OBJETIVO_BYTES = 150 * 1024;
export const MAX_ENTRADA_BYTES = 10 * 1024 * 1024;
const CALIDADES = [0.8, 0.65, 0.5] as const;
const TIPOS = ['image/webp', 'image/jpeg'] as const;
export type TipoImagenComprimida = (typeof TIPOS)[number];

interface Bitmap {
  width: number;
  height: number;
  close?: () => void;
}
interface Contexto2D {
  fillStyle: string | CanvasGradient | CanvasPattern;
  fillRect(x: number, y: number, w: number, h: number): void;
  drawImage(img: never, x: number, y: number, w: number, h: number): void;
}
interface Lienzo {
  getContext(tipo: '2d'): Contexto2D | null;
  toBlob(cb: (b: Blob | null) => void, tipo?: string, calidad?: number): void;
}

/** Dependencias del navegador, inyectables para las pruebas. */
export interface DependenciasImagen {
  crearBitmap(archivo: File, opciones: { imageOrientation: 'from-image' }): Promise<Bitmap>;
  crearCanvas(ancho: number, alto: number): Lienzo;
}

const delNavegador: DependenciasImagen = {
  crearBitmap: (archivo, opciones) => createImageBitmap(archivo, opciones),
  crearCanvas: (ancho, alto) => {
    const c = document.createElement('canvas');
    c.width = ancho;
    c.height = alto;
    return c as unknown as Lienzo;
  },
};

const aBlob = (lienzo: Lienzo, tipo: string, calidad: number) =>
  new Promise<Blob | null>((resolver) => lienzo.toBlob(resolver, tipo, calidad));

/**
 * Reduce la foto a 800 px de lado máximo y la codifica en WebP (o JPEG si el navegador no sabe WebP),
 * bajando la calidad hasta quedar por debajo de ~150 KB.
 */
export async function comprimirImagen(
  archivo: File,
  deps: DependenciasImagen = delNavegador,
): Promise<{ blob: Blob; tipo: TipoImagenComprimida }> {
  if (!archivo.type.startsWith('image/') || archivo.size > MAX_ENTRADA_BYTES) throw new ErrorApi('IMAGEN_INVALIDA');

  let bitmap: Bitmap;
  try {
    bitmap = await deps.crearBitmap(archivo, { imageOrientation: 'from-image' });
  } catch {
    throw new ErrorApi('IMAGEN_INVALIDA');
  }

  const escala = Math.min(1, MAX_LADO / Math.max(bitmap.width, bitmap.height));
  const ancho = Math.max(1, Math.round(bitmap.width * escala));
  const alto = Math.max(1, Math.round(bitmap.height * escala));
  const lienzo = deps.crearCanvas(ancho, alto);
  const ctx = lienzo.getContext('2d');
  if (!ctx) throw new ErrorApi('IMAGEN_INVALIDA');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, ancho, alto);
  ctx.drawImage(bitmap as never, 0, 0, ancho, alto);
  bitmap.close?.();

  for (const tipo of TIPOS) {
    let mejor: Blob | null = null;
    for (const calidad of CALIDADES) {
      const blob = await aBlob(lienzo, tipo, calidad);
      if (!blob || blob.type !== tipo) break; // el navegador no codifica este tipo
      if (!mejor || blob.size < mejor.size) mejor = blob;
      if (blob.size <= OBJETIVO_BYTES) return { blob, tipo };
    }
    if (mejor) return { blob: mejor, tipo };
  }
  throw new ErrorApi('IMAGEN_INVALIDA');
}
