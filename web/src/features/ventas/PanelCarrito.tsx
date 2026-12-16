import { formatoCOP } from '@caja/shared/cop';
import { describirArmado, paquetesPromocion } from '@caja/shared/promociones';
import { esPrecioEspecialValido, precioMaximoAumento, precioMinimoRebaja } from '@caja/shared/rebajas';
import { useAvisos } from '../../components/Avisos';
import { Insignia } from '../../components/Estados';
import { useCarrito } from './CarritoProvider';
import { claveLinea, esAumento, etiquetaLinea, lineaInvalida, precioCobrado, promocionDeLinea, subtotalLinea, textoQuedan } from './carrito';

/** Botón para vaciar el carrito; va en el encabezado del panel o de la hoja. */
export function BotonVaciar({ alPulsar }: { alPulsar: () => void }) {
  return (
    <button type="button" onClick={alPulsar} className="min-h-11 rounded-md px-3 text-sm font-medium text-texto-suave transition-colors hover:bg-peligro-suave hover:text-peligro">
      Vaciar
    </button>
  );
}

/**
 * Lista del carrito por líneas (VENTA-01.3, VENTA-08.4): cada línea es un producto con un precio cobrado.
 * Las líneas rebajadas llevan insignia y el precio establecido tachado (VENTA-08.8); si una rebaja quedó
 * fuera de rango, la línea lo dice (VENTA-08.10). El total y Cobrar van en un pie aparte que pone la pantalla de venta.
 */
export function PanelCarrito({ conEncabezado = true }: { conEncabezado?: boolean }) {
  const { items, unidades, fijarCantidad, quitar, vaciar, excedentes, permitirAumento } = useCarrito();
  const { mostrar } = useAvisos();
  // INV-04.2: subir la cantidad no pasa del tope; se avisa en lugar de cambiarla.
  const fijar = (clave: string, n: number) => {
    const r = fijarCantidad(clave, n);
    if (!r.ok) mostrar('error', r.mensaje);
  };
  // INV-04.5: el aviso de existencias va en la primera línea de cada producto que se pasó.
  const primeraLinea = new Map<string, string>();
  for (const i of items) if (!primeraLinea.has(i.producto_id)) primeraLinea.set(i.producto_id, claveLinea(i));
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
            const invalida = lineaInvalida(i, permitirAumento);
            const aumento = esAumento(i);
            const excedente = primeraLinea.get(i.producto_id) === clave ? excedentes.find((e) => e.producto_id === i.producto_id) : undefined;
            // PROMO-04.5: con paquete aplicado, total tachado y cómo se armó; sin paquete, la pista del siguiente.
            const promo = promocionDeLinea(i);
            const aplicada = promo?.aplicada === true;
            const siguiente = promo && !aplicada ? paquetesPromocion(i.precio_lista, i.promocion).reverse().find((pq) => pq.cantidad > i.cantidad) : undefined;
            return (
              <li key={clave} className="flex flex-col gap-1.5 px-2 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="flex min-w-0 items-center gap-2 font-medium">
                    <span className="truncate">{i.nombre}</span>
                    {i.rebaja !== null && <Insignia tono={invalida ? 'peligro' : 'marca'}>{aumento ? 'Aumento' : 'Rebaja'}</Insignia>}
                    {aplicada && <Insignia tono="marca">Promo</Insignia>}
                  </p>
                  <p data-testid="subtotal-linea" className="cifra shrink-0 font-medium">
                    {formatoCOP(subtotalLinea(i))}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2">
                  {aplicada ? (
                    <p className="cifra flex flex-wrap items-baseline gap-x-1.5 text-sm text-texto-tenue">
                      <del className="line-through text-texto-tenue/80">
                        <span className="sr-only">antes </span>
                        {formatoCOP(i.precio_lista * i.cantidad)}
                      </del>
                      <span data-testid="armado" className="text-marca-oscura">
                        {describirArmado(i.promocion, promo.armado)}
                      </span>
                    </p>
                  ) : (
                  <p className="cifra flex flex-wrap items-baseline gap-x-1.5 text-sm text-texto-tenue">
                    {i.rebaja !== null && (
                      <del className="line-through text-texto-tenue/80">
                        <span className="sr-only">antes </span>
                        {formatoCOP(i.precio_lista)}
                      </del>
                    )}
                    <span className={i.rebaja !== null ? 'text-marca-oscura' : undefined}>{formatoCOP(precioCobrado(i))}</span>
                    <span>c/u</span>
                  </p>
                  )}
                  <div className="flex items-center gap-1">
                    <div className="flex items-center rounded-lg border border-linea bg-superficie-2">
                      <button
                        type="button"
                        className={paso}
                        aria-label={`Quitar uno de ${nombre}`}
                        onClick={() => (i.cantidad > 1 ? fijar(clave, i.cantidad - 1) : quitar(clave))}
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
                          if (digitos) fijar(clave, Number(digitos));
                        }}
                      />
                      <button type="button" className={paso} aria-label={`Agregar uno de ${nombre}`} onClick={() => fijar(clave, i.cantidad + 1)}>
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
                {siguiente && (
                  <p className="cifra text-sm text-marca-oscura">
                    Lleva {siguiente.cantidad} por {formatoCOP(siguiente.precio)}
                  </p>
                )}
                {excedente && (
                  <p role="alert" className="text-sm font-medium text-peligro">
                    {textoQuedan(excedente.nombre, excedente.disponible)}. Ajusta la cantidad.
                  </p>
                )}
                {invalida && (
                  <p role="alert" className="text-sm font-medium text-peligro">
                    {/* VENTA-09.8: el aumento dejó de estar permitido; si no, el precio especial quedó fuera del rango vigente. */}
                    {aumento && !permitirAumento && esPrecioEspecialValido(i.precio_lista, i.rebaja!, true)
                      ? 'Ya no se permite cobrar por encima del precio establecido. Quítala.'
                      : `${aumento ? 'Este precio ya no es válido' : 'Esta rebaja ya no es válida'}: debe estar entre ${formatoCOP(
                          precioMinimoRebaja(i.precio_lista),
                        )} y ${formatoCOP(permitirAumento ? precioMaximoAumento(i.precio_lista) : i.precio_lista - 1)}. ${
                          aumento ? 'Quítalo y agrégalo de nuevo.' : 'Quítala y agrégala de nuevo.'
                        }`}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
