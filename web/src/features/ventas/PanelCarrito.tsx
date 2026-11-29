import { formatoCOP } from '@caja/shared/cop';
import { useCarrito } from './CarritoProvider';

/** Carrito con cantidades editables (VENTA-01.3). */
export function PanelCarrito() {
  const { items, fijarCantidad, quitar, vaciar } = useCarrito();
  const boton = 'inline-flex size-11 items-center justify-center rounded-lg border border-borde text-xl font-bold hover:bg-fondo';

  return (
    <section aria-label="Carrito" className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Carrito</h2>
        {items.length > 0 && (
          <button type="button" onClick={vaciar} className="min-h-11 rounded-lg px-3 font-medium text-peligro hover:bg-peligro-suave">
            Vaciar
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="py-4 text-center text-texto-suave">El carrito está vacío.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-borde/30">
          {items.map((i) => (
            <li key={i.producto_id} className="flex flex-wrap items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{i.nombre}</p>
                <p className="text-sm text-texto-suave">
                  {formatoCOP(i.precio)} · {formatoCOP(i.precio * i.cantidad)}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" className={boton} aria-label={`Quitar uno de ${i.nombre}`} onClick={() => (i.cantidad > 1 ? fijarCantidad(i.producto_id, i.cantidad - 1) : quitar(i.producto_id))}>
                  −
                </button>
                <input
                  aria-label={`Cantidad de ${i.nombre}`}
                  inputMode="numeric"
                  className="h-11 w-14 rounded-lg border border-borde text-center text-base"
                  value={String(i.cantidad)}
                  onChange={(e) => {
                    const digitos = e.target.value.replace(/\D/g, '');
                    if (digitos) fijarCantidad(i.producto_id, Number(digitos));
                  }}
                />
                <button type="button" className={boton} aria-label={`Agregar uno de ${i.nombre}`} onClick={() => fijarCantidad(i.producto_id, i.cantidad + 1)}>
                  +
                </button>
                <button type="button" className={`${boton} border-transparent text-peligro`} aria-label={`Quitar ${i.nombre}`} onClick={() => quitar(i.producto_id)}>
                  <span aria-hidden="true">🗑</span>
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
