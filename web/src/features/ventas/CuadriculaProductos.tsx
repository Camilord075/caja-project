import { formatoCOP } from '@caja/shared/cop';
import type { Producto } from '@caja/shared/tipos';
import { FotoProducto } from '../productos/FotoProducto';

/**
 * Cuadrícula táctil de productos (VENTA-01.1): se adapta al ancho disponible (2 columnas a 360 px).
 * Un producto que ya está en el carrito se marca con borde de acento y su cantidad.
 */
export function CuadriculaProductos({
  productos,
  cantidades,
  alAgregar,
}: {
  productos: readonly Producto[];
  cantidades: ReadonlyMap<string, number>;
  alAgregar: (p: Producto) => void;
}) {
  return (
    <section aria-label="Productos" className="grid grid-cols-[repeat(auto-fill,minmax(9.25rem,1fr))] gap-2 sm:gap-3">
      {productos.map((p) => {
        const enCarrito = cantidades.get(p.id) ?? 0;
        return (
          <button
            key={p.id}
            type="button"
            aria-label={`Agregar ${p.nombre}, ${formatoCOP(p.precio)}`}
            onClick={() => alAgregar(p)}
            className={`group relative flex min-h-11 flex-col rounded-xl border p-2 text-left transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.97] ${
              enCarrito > 0 ? 'border-marca/50 bg-superficie-2' : 'border-linea bg-superficie hover:border-borde/60 hover:bg-superficie-2'
            }`}
          >
            <FotoProducto nombre={p.nombre} url={p.foto_url} className="aspect-square w-full" />
            <span className="mt-2 line-clamp-2 px-1 text-sm font-medium leading-snug">{p.nombre}</span>
            <span className="cifra mt-auto px-1 pt-1 pb-0.5 text-sm text-texto-suave">{formatoCOP(p.precio)}</span>
            {enCarrito > 0 && (
              <span className="cifra absolute top-3 right-3 flex h-7 min-w-7 items-center justify-center rounded-md bg-marca px-1.5 text-sm font-semibold text-sobre-marca shadow-lg shadow-black/40">
                {enCarrito}
              </span>
            )}
          </button>
        );
      })}
    </section>
  );
}
