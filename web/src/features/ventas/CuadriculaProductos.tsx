import { formatoCOP } from '@caja/shared/cop';
import type { Producto } from '@caja/shared/tipos';
import { FotoProducto } from '../productos/FotoProducto';

/** Cuadrícula táctil de productos: 2 columnas a 360 px, más en pantallas anchas (VENTA-01.1). */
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
    <section aria-label="Productos" className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
      {productos.map((p) => {
        const enCarrito = cantidades.get(p.id) ?? 0;
        return (
          <button
            key={p.id}
            type="button"
            aria-label={`Agregar ${p.nombre}, ${formatoCOP(p.precio)}`}
            onClick={() => alAgregar(p)}
            className="relative flex min-h-11 flex-col items-stretch gap-1 rounded-xl border border-borde/30 bg-superficie p-2 text-left shadow-sm active:scale-[0.98] active:bg-marca-suave"
          >
            <FotoProducto nombre={p.nombre} url={p.foto_url} className="aspect-square w-full" />
            <span className="line-clamp-2 text-sm font-semibold leading-tight">{p.nombre}</span>
            <span className="text-sm text-texto-suave">{formatoCOP(p.precio)}</span>
            {enCarrito > 0 && (
              <span className="absolute top-1 right-1 flex min-w-7 items-center justify-center rounded-full bg-marca px-2 py-0.5 text-sm font-bold text-white">
                {enCarrito}
              </span>
            )}
          </button>
        );
      })}
    </section>
  );
}
