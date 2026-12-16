import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { formatoCOP } from '@caja/shared/cop';
import { sinTildes } from '@caja/shared/normalizar';
import type { Producto } from '@caja/shared/tipos';
import { useAvisos } from '../../components/Avisos';
import { Boton } from '../../components/Boton';
import { ErrorCarga } from '../../components/ErrorCarga';
import { Cargando, Vacio } from '../../components/Estados';
import { Modal } from '../../components/Modal';
import { mensajeDeError } from '../../lib/api';
import { useEsEscritorio } from '../../lib/medios';
import { useSesion } from '../auth/useSesion';
import { apiProductos, claves } from '../productos/api';
import { AvisoTurnoAntiguo } from '../turnos/AvisoTurnoAntiguo';
import { useCarrito, type ResultadoTope } from './CarritoProvider';
import { CobrarModal } from './CobrarModal';
import { CuadriculaProductos } from './CuadriculaProductos';
import { DialogoRebaja } from './DialogoRebaja';
import { BotonVaciar, PanelCarrito } from './PanelCarrito';

/**
 * Pantalla principal de venta (VENTA-01, VENTA-05).
 * Escritorio: productos a la izquierda y el carrito como columna fija, con total y Cobrar siempre visibles.
 * Celular: barra fija abajo con total y Cobrar; el carrito se abre como hoja que sube desde abajo.
 */
export function VentaPage() {
  const { cliente } = useSesion();
  const carrito = useCarrito();
  const esEscritorio = useEsEscritorio();
  const { mostrar } = useAvisos();
  const consulta = useQuery({ queryKey: claves.venta, queryFn: () => apiProductos.listar(cliente), staleTime: 5 * 60_000 });
  // INV-04: el tope del carrito sigue las existencias de la última lista de productos.
  const { actualizarExistencias } = carrito;
  useEffect(() => {
    if (consulta.data) actualizarExistencias(consulta.data);
  }, [consulta.data, actualizarExistencias]);
  const avisarTope = (r: ResultadoTope) => {
    if (!r.ok) mostrar('error', r.mensaje);
    else if (r.aviso) mostrar('error', r.aviso);
  };
  const [busqueda, setBusqueda] = useState('');
  const [categoria, setCategoria] = useState<string | null>(null);
  const [verCarrito, setVerCarrito] = useState(false);
  const [cobrando, setCobrando] = useState(false);

  const categorias = useMemo(() => [...new Set((consulta.data ?? []).map((p) => p.categoria))].sort((a, b) => a.localeCompare(b, 'es')), [consulta.data]);
  const visibles = useMemo(() => {
    const texto = sinTildes(busqueda.trim());
    return (consulta.data ?? []).filter((p) => (!categoria || p.categoria === categoria) && (!texto || sinTildes(p.nombre).includes(texto)));
  }, [consulta.data, busqueda, categoria]);
  // Unidades por producto sumando sus líneas (precio establecido y rebajas).
  const cantidades = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of carrito.items) m.set(i.producto_id, (m.get(i.producto_id) ?? 0) + i.cantidad);
    return m;
  }, [carrito.items]);
  const [rebajando, setRebajando] = useState<Producto | null>(null);
  const vacio = carrito.items.length === 0;
  // VENTA-08.10: no se cobra con una rebaja fuera de rango.
  const bloqueado = vacio || carrito.hayInvalidas;

  function cobrar() {
    setVerCarrito(false);
    setCobrando(true);
  }

  const chip = (activo: boolean) =>
    `min-h-11 shrink-0 rounded-md border px-4 text-sm font-medium transition-colors duration-150 ${
      activo ? 'border-marca/50 bg-marca-suave text-marca-oscura' : 'border-linea bg-superficie text-texto-suave hover:bg-superficie-2 hover:text-texto'
    }`;

  const unidadesTexto = `${carrito.unidades} ${carrito.unidades === 1 ? 'producto' : 'productos'}`;

  return (
    <div className="lg:grid lg:h-[calc(100dvh-4rem)] lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_24rem]">
      {/* Productos */}
      <div className="min-w-0 px-4 pt-5 pb-32 lg:overflow-y-auto lg:px-8 lg:pt-8 lg:pb-10">
        <AvisoTurnoAntiguo />
        <div className="flex flex-col gap-4">
          <h1 className="text-2xl font-semibold">Venta</h1>

          <div className="relative">
            <label htmlFor="buscar-producto" className="sr-only">
              Buscar producto
            </label>
            <svg aria-hidden="true" viewBox="0 0 16 16" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-texto-tenue" fill="none" stroke="currentColor" strokeWidth="1.5">
              <circle cx="7" cy="7" r="4.5" />
              <path d="M10.5 10.5L14 14" strokeLinecap="round" />
            </svg>
            <input
              id="buscar-producto"
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar producto"
              className="min-h-11 w-full rounded-md border border-linea bg-superficie px-3 pl-9 text-base text-texto transition-colors hover:border-borde focus:border-foco focus:outline-none"
            />
          </div>

          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0" role="group" aria-label="Categorías">
            <button type="button" aria-pressed={categoria === null} className={chip(categoria === null)} onClick={() => setCategoria(null)}>
              Todas
            </button>
            {categorias.map((c) => (
              <button key={c} type="button" aria-pressed={categoria === c} className={chip(categoria === c)} onClick={() => setCategoria(c)}>
                {c}
              </button>
            ))}
          </div>

          {consulta.isPending ? (
            <Cargando texto="Cargando productos…" />
          ) : consulta.isError ? (
            <ErrorCarga mensaje={mensajeDeError(consulta.error)} alReintentar={() => void consulta.refetch()} />
          ) : visibles.length === 0 ? (
            <Vacio>No hay productos que coincidan.</Vacio>
          ) : (
            <CuadriculaProductos
              productos={visibles}
              cantidades={cantidades}
              alAgregar={(p) => avisarTope(carrito.agregar(p))}
              permitirAumento={carrito.permitirAumento}
              alRebajar={(p) => {
                // INV-04.2: si ya no cabe otra unidad, no se abre el diálogo.
                const r = carrito.puedeAgregar(p);
                if (r.ok) setRebajando(p);
                else avisarTope(r);
              }}
            />
          )}
        </div>
      </div>

      {esEscritorio ? (
        /* Carrito: columna fija de toda la altura, separada por capa y borde */
        <aside className="flex h-[calc(100dvh-4rem)] flex-col border-l border-linea bg-superficie lg:sticky lg:top-16">
          <PanelCarrito />
          <div className="shrink-0 border-t border-linea bg-superficie p-5">
            <div className="mb-4 flex items-baseline justify-between gap-3">
              <span className="text-sm text-texto-suave">{unidadesTexto}</span>
              <span data-testid="total-venta" className="cifra text-3xl font-semibold tracking-tight">
                {formatoCOP(carrito.total)}
              </span>
            </div>
            <Boton ancho className="min-h-13 text-lg" disabled={bloqueado} onClick={cobrar}>
              Cobrar
            </Boton>
          </div>
        </aside>
      ) : (
        <>
          {/* Celular: barra fija con total y Cobrar */}
          <div className="fixed inset-x-0 bottom-0 z-30 border-t border-linea bg-superficie/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={verCarrito}
                onClick={() => setVerCarrito(true)}
                className="flex min-h-12 flex-1 flex-col items-start justify-center rounded-md px-1 text-left"
              >
                <span className="text-xs text-texto-tenue">{unidadesTexto} · Ver carrito</span>
                <span data-testid="total-venta" className="cifra text-xl font-semibold tracking-tight">
                  {formatoCOP(carrito.total)}
                </span>
              </button>
              <Boton className="min-h-12 px-7 text-lg" disabled={bloqueado} onClick={cobrar}>
                Cobrar
              </Boton>
            </div>
          </div>

          <Modal
            abierto={verCarrito}
            titulo="Carrito"
            variante="hoja"
            alCerrar={() => setVerCarrito(false)}
            acciones={vacio ? undefined : <BotonVaciar alPulsar={carrito.vaciar} />}
            pie={
              <div className="flex w-full items-center gap-3">
                <span className="cifra flex-1 text-2xl font-semibold">{formatoCOP(carrito.total)}</span>
                <Boton className="min-h-12 px-7 text-lg" disabled={bloqueado} onClick={cobrar}>
                  Cobrar
                </Boton>
              </div>
            }
          >
            <PanelCarrito conEncabezado={false} />
          </Modal>
        </>
      )}

      <DialogoRebaja
        producto={rebajando}
        permitirAumento={carrito.permitirAumento}
        alCerrar={() => setRebajando(null)}
        alAgregar={(rebaja) => {
          if (rebajando) avisarTope(carrito.agregar(rebajando, rebaja));
          setRebajando(null);
        }}
      />
      <CobrarModal abierto={cobrando} alCerrar={() => setCobrando(false)} />
    </div>
  );
}
