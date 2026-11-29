import { formatoCOP } from '@caja/shared/cop';
import { useCarrito } from './CarritoProvider';
import { claveLinea, etiquetaLinea, precioCobrado } from './carrito';

/** Botón para vaciar el carrito; va en el encabezado del panel o de la hoja. */
export function BotonVaciar({ alPulsar }: { alPulsar: () => void }) {
  return (
    <button type="button" onClick={alPulsar} className="min-h-11 rounded-md px-3 text-sm font-medium text-texto-suave transition-colors hover:bg-peligro-suave hover:text-peligro">
      Vaciar
    </button>
  );
}

/**
 * Lista del carrito con cantidades editables (VENTA-01.3). El total y Cobrar van en un pie aparte,
 * siempre visible, que pone la pantalla de venta.
 */
export function PanelCarrito({ conEncabezado = true }: { conEncabezado?: boolean }) {
  const { items, unidades, fijarCantidad, quitar, vaciar } = useCarrito();
  const paso = 'inline-flex size-10 items-center justify-center rounded-md text-lg text-texto-suave transition-colors hover:bg-superficie-3 hover:text-texto';

  return (
    <section aria-label="Carrito" className="flex min-h-0 flex-1 flex-col">
      {conEncabezado && (
        <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-linea px-5">
          <h2 className="flex items-baseline gap-2 text-base font-semibold">
            Carrito
            {unidades > 0 && <span className="cifra text-sm font-normal text-texto-tenue">{unidades}</span>}
          </h2>
          {items.length > 0 && <BotonVaciar alPulsar={vaciar} />}
        </div>
      )}
      {items.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-1 px-6 py-10 text-center">
          <p className="text-texto-suave">El carrito está vacío.</p>
          <p className="text-sm text-texto-tenue">Toca un producto para agregarlo.</p>
        </div>
      ) : (
        <ul className="min-h-0 flex-1 divide-y divide-linea overflow-y-auto px-3">
          {items.map((i) => {
            const clave = claveLinea(i);
            const nombre = etiquetaLinea(i);
            return (
            <li key={clave} className="flex flex-col gap-1.5 px-2 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <p className="min-w-0 truncate font-medium">{nombre}</p>
                <p className="cifra shrink-0 font-medium">{formatoCOP(precioCobrado(i) * i.cantidad)}</p>
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="cifra text-sm text-texto-tenue">{formatoCOP(precioCobrado(i))} c/u</p>
                <div className="flex items-center gap-1">
                  <div className="flex items-center rounded-lg border border-linea bg-superficie-2">
                    <button
                      type="button"
                      className={paso}
                      aria-label={`Quitar uno de ${nombre}`}
                      onClick={() => (i.cantidad > 1 ? fijarCantidad(clave, i.cantidad - 1) : quitar(clave))}
                    >
                      −
                    </button>
                    <input
                      aria-label={`Cantidad de ${nombre}`}
                      inputMode="numeric"
                      className="cifra h-10 w-10 bg-transparent text-center text-base font-medium outline-none focus:text-marca-oscura"
                      value={String(i.cantidad)}
                      onChange={(e) => {
                        const digitos = e.target.value.replace(/\D/g, '');
                        if (digitos) fijarCantidad(clave, Number(digitos));
                      }}
                    />
                    <button type="button" className={paso} aria-label={`Agregar uno de ${nombre}`} onClick={() => fijarCantidad(clave, i.cantidad + 1)}>
                      +
                    </button>
                  </div>
                  <button
                    type="button"
                    className="inline-flex size-10 items-center justify-center rounded-md text-texto-tenue transition-colors hover:bg-peligro-suave hover:text-peligro"
                    aria-label={`Quitar ${nombre}`}
                    onClick={() => quitar(clave)}
                  >
                    <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                      <path d="M4 4l8 8M12 4l-8 8" />
                    </svg>
                  </button>
                </div>
              </div>
            </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
