import type { CSSProperties } from 'react';
import { formatoCOP } from '@caja/shared/cop';
import { etiquetaPromocion } from '@caja/shared/promociones';
import type { Producto } from '@caja/shared/tipos';
import { FotoProducto } from '../productos/FotoProducto';

/**
 * Tamaño de letra del precio (T9.09): comparte fila con el botón Rebaja, así que baja cuando el precio
 * tiene más caracteres o la tarjeta es angosta. 100cqi = ancho de la tarjeta (el div es el contenedor: un <button>
 * no sirve como contenedor de consulta); --reserva-precio = relleno + espacio del botón (solo ícono en tarjetas
 * angostas, con texto en las anchas); 0,6em = ancho de un carácter en Geist Mono.
 */
export function tamanoPrecio(texto: string): string {
  return `max(0.625rem, min(0.875rem, calc((100cqi - var(--reserva-precio)) / ${(texto.length * 0.6).toFixed(2)})))`;
}

/**
 * Cuadrícula táctil de productos (VENTA-01.1): se adapta al ancho disponible (2 columnas a 360 px).
 * Tocar la tarjeta agrega una unidad a precio establecido; el botón "Rebaja" pide un precio de rebaja (VENTA-08.1, VENTA-08.2).
 * Un producto que ya está en el carrito se marca con borde de acento y el total de sus unidades.
 */
export function CuadriculaProductos({
  productos,
  cantidades,
  alAgregar,
  alRebajar,
  permitirAumento = false,
}: {
  productos: readonly Producto[];
  /** Unidades en el carrito por producto, sumando todas sus líneas. */
  cantidades: ReadonlyMap<string, number>;
  alAgregar: (p: Producto) => void;
  alRebajar: (p: Producto) => void;
  /** Con el aumento permitido, el botón se llama "Precio" y también sube el precio (VENTA-09.4). */
  permitirAumento?: boolean;
}) {
  return (
    <section aria-label="Productos" className="grid grid-cols-[repeat(auto-fill,minmax(9.25rem,1fr))] gap-2 sm:gap-3">
      {productos.map((p) => {
        const enCarrito = cantidades.get(p.id) ?? 0;
        const promo = etiquetaPromocion(p.precio, p.promocion);
        return (
          <div
            key={p.id}
            className={`@container/tarjeta relative rounded-xl border transition-[background-color,border-color] duration-150 ease-out ${
              enCarrito > 0 ? 'border-marca/50 bg-superficie-2' : 'border-linea bg-superficie hover:border-borde/60 hover:bg-superficie-2'
            }`}
          >
            <button
              type="button"
              aria-label={`Agregar ${p.nombre}, ${formatoCOP(p.precio)}${promo ? `, promoción ${promo}` : ''}`}
              onClick={() => alAgregar(p)}
              className="flex h-full min-h-11 w-full flex-col rounded-xl p-2 [--reserva-precio:5rem] @[13rem]/tarjeta:[--reserva-precio:7.75rem] text-left transition-transform duration-150 ease-out active:scale-[0.97]"
            >
              <FotoProducto nombre={p.nombre} url={p.foto_url} className="aspect-square w-full" />
              <span className="mt-2 line-clamp-2 px-1 text-sm font-medium leading-snug">{p.nombre}</span>
              {/* Deja espacio a la derecha para el botón Rebaja, que va encima. */}
              <span
                className="cifra mt-auto flex min-h-11 items-center px-1 pr-12 text-[length:var(--tam-precio)] whitespace-nowrap text-texto-suave @[13rem]/tarjeta:pr-20"
                style={{ '--tam-precio': tamanoPrecio(formatoCOP(p.precio)) } as CSSProperties}
              >
                <span data-testid="precio-tarjeta">{formatoCOP(p.precio)}</span>
              </span>
              {promo && (
                // PROMO-04.1: etiqueta con texto, arriba a la izquierda (el contador va a la derecha).
                <span
                  data-testid="etiqueta-promo"
                  className="cifra absolute top-3 left-3 max-w-[calc(100%-4.5rem)] truncate rounded-md bg-marca px-1.5 py-0.5 text-xs font-semibold text-sobre-marca shadow-lg shadow-black/15 dark:shadow-black/40"
                >
                  {promo}
                </span>
              )}
              {enCarrito > 0 && (
                <span className="cifra absolute top-3 right-3 flex h-7 min-w-7 items-center justify-center rounded-md bg-marca px-1.5 text-sm font-semibold text-sobre-marca shadow-lg shadow-black/15 dark:shadow-black/40">
                  {enCarrito}
                </span>
              )}
            </button>
            <button
              type="button"
              aria-label={permitirAumento ? `Cambiar precio de ${p.nombre}` : `Rebaja para ${p.nombre}`}
              title={permitirAumento ? 'Precio' : 'Rebaja'}
              onClick={() => alRebajar(p)}
              className="absolute right-2 bottom-2 inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-md border border-linea bg-superficie-2 px-2.5 text-xs font-medium text-texto-suave transition-colors hover:border-marca/50 hover:text-marca-oscura"
            >
              <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 @[13rem]/tarjeta:size-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8.6 2H13a1 1 0 0 1 1 1v4.4a1 1 0 0 1-.3.7l-5.6 5.6a1 1 0 0 1-1.4 0L2.3 9.3a1 1 0 0 1 0-1.4l5.6-5.6a1 1 0 0 1 .7-.3Z" />
                <circle cx="11" cy="5" r="1" fill="currentColor" stroke="none" />
              </svg>
              <span className="hidden @[13rem]/tarjeta:inline">{permitirAumento ? 'Precio' : 'Rebaja'}</span>
            </button>
          </div>
        );
      })}
    </section>
  );
}
