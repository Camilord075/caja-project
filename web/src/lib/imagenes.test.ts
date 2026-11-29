import { describe, expect, it, vi } from 'vitest';
import { comprimirImagen, type DependenciasImagen } from './imagenes';

const KB = 1024;

/** Archivo de prueba con el tipo y tamaño (declarado) que se quiera. */
function archivo(tipo = 'image/jpeg', tamano = 3 * 1024 * KB): File {
  return Object.defineProperty(new File(['x'], 'foto.jpg', { type: tipo }), 'size', { value: tamano });
}

/** Canvas falso: toBlob produce blobs del tamaño indicado por (tipo, calidad). */
function deps(ancho: number, alto: number, tamanos: (tipo: string, calidad: number) => { tipo: string; bytes: number } | null) {
  const drawImage = vi.fn();
  const fillRect = vi.fn();
  const lienzos: { width: number; height: number }[] = [];
  const d: DependenciasImagen = {
    crearBitmap: vi.fn(async () => ({ width: ancho, height: alto, close: vi.fn() })),
    crearCanvas: (w, h) => {
      lienzos.push({ width: w, height: h });
      return {
        getContext: () => ({ drawImage, fillRect, fillStyle: '' }),
        toBlob: (cb, tipo, calidad) => {
          const r = tamanos(tipo ?? '', calidad ?? 1);
          cb(r ? new Blob([new Uint8Array(r.bytes)], { type: r.tipo }) : null);
        },
      };
    },
  };
  return { d, drawImage, lienzos };
}

describe('comprimirImagen (PROD-03.1)', () => {
  it('reduce a un lado máximo de 800 px conservando la proporción', async () => {
    const { d, drawImage, lienzos } = deps(4000, 3000, (tipo) => ({ tipo, bytes: 90 * KB }));
    const r = await comprimirImagen(archivo(), d);
    expect(lienzos[0]).toEqual({ width: 800, height: 600 });
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 800, 600);
    expect(r.tipo).toBe('image/webp');
    expect(d.crearBitmap).toHaveBeenCalledWith(expect.any(File), { imageOrientation: 'from-image' });
  });

  it('no agranda imágenes pequeñas', async () => {
    const { d, lienzos } = deps(400, 300, (tipo) => ({ tipo, bytes: 30 * KB }));
    await comprimirImagen(archivo(), d);
    expect(lienzos[0]).toEqual({ width: 400, height: 300 });
  });

  it('baja la calidad hasta quedar por debajo de 150 KB', async () => {
    const tamanos = { 0.8: 300, 0.65: 200, 0.5: 120 } as Record<number, number>;
    const calidades: number[] = [];
    const { d } = deps(800, 800, (tipo, q) => {
      calidades.push(q);
      return { tipo, bytes: (tamanos[q] ?? 999) * KB };
    });
    const r = await comprimirImagen(archivo(), d);
    expect(calidades).toEqual([0.8, 0.65, 0.5]);
    expect(r.blob.size).toBe(120 * KB);
  });

  it('si ninguna calidad baja de 150 KB devuelve la más liviana', async () => {
    const { d } = deps(800, 800, (tipo, q) => ({ tipo, bytes: Math.round(q * 400) * KB }));
    const r = await comprimirImagen(archivo(), d);
    expect(r.blob.size).toBe(200 * KB);
  });

  it('usa JPEG cuando el navegador no codifica WebP (Safari iOS)', async () => {
    const { d } = deps(1000, 500, (tipo) => (tipo === 'image/webp' ? { tipo: 'image/png', bytes: 500 * KB } : { tipo, bytes: 80 * KB }));
    const r = await comprimirImagen(archivo(), d);
    expect(r.tipo).toBe('image/jpeg');
    expect(r.blob.type).toBe('image/jpeg');
  });

  it('rellena de blanco antes de dibujar (las transparencias no quedan negras en JPEG)', async () => {
    const fill = vi.fn();
    const { d } = deps(100, 100, (tipo) => ({ tipo, bytes: KB }));
    const original = d.crearCanvas;
    d.crearCanvas = (w, h) => {
      const c = original(w, h);
      const ctx = c.getContext('2d')!;
      return { ...c, getContext: () => ({ ...ctx, fillRect: fill }) };
    };
    await comprimirImagen(archivo(), d);
    expect(fill).toHaveBeenCalledWith(0, 0, 100, 100);
  });

  it.each([
    ['un archivo que no es imagen', archivo('application/pdf', KB)],
    ['una imagen de más de 10 MB', archivo('image/jpeg', 10 * 1024 * KB + 1)],
  ])('rechaza %s con IMAGEN_INVALIDA (PROD-03.4)', async (_, f) => {
    const { d } = deps(100, 100, (tipo) => ({ tipo, bytes: KB }));
    await expect(comprimirImagen(f, d)).rejects.toMatchObject({ codigo: 'IMAGEN_INVALIDA' });
  });

  it('una imagen que el navegador no puede leer da IMAGEN_INVALIDA', async () => {
    const { d } = deps(100, 100, (tipo) => ({ tipo, bytes: KB }));
    d.crearBitmap = vi.fn(async () => {
      throw new Error('formato no soportado');
    });
    await expect(comprimirImagen(archivo(), d)).rejects.toMatchObject({ codigo: 'IMAGEN_INVALIDA' });
  });
});
