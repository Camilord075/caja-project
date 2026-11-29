import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { formatoCOP } from '@caja/shared/cop';
import { sinTildes } from '@caja/shared/normalizar';
import { Boton } from '../../components/Boton';
import { Campo } from '../../components/Campo';
import { ErrorCarga } from '../../components/ErrorCarga';
import { Cargando, Vacio } from '../../components/Estados';
import { mensajeDeError } from '../../lib/api';
import { useSesion } from '../auth/useSesion';
import { apiProductos, claves } from '../productos/api';
import { useCarrito } from './CarritoProvider';
import { CobrarModal } from './CobrarModal';
import { CuadriculaProductos } from './CuadriculaProductos';
import { PanelCarrito } from './PanelCarrito';

/** Pantalla principal de venta (VENTA-01, VENTA-05). */
export function VentaPage() {
  const { cliente } = useSesion();
  const carrito = useCarrito();
  const consulta = useQuery({ queryKey: claves.venta, queryFn: () => apiProductos.listar(cliente), staleTime: 5 * 60_000 });
  const [busqueda, setBusqueda] = useState('');
  const [categoria, setCategoria] = useState<string | null>(null);
  const [verCarrito, setVerCarrito] = useState(false);
  const [cobrando, setCobrando] = useState(false);

  const categorias = useMemo(() => [...new Set((consulta.data ?? []).map((p) => p.categoria))].sort((a, b) => a.localeCompare(b, 'es')), [consulta.data]);
  const visibles = useMemo(() => {
    const texto = sinTildes(busqueda.trim());
    return (consulta.data ?? []).filter((p) => (!categoria || p.categoria === categoria) && (!texto || sinTildes(p.nombre).includes(texto)));
  }, [consulta.data, busqueda, categoria]);
  const cantidades = useMemo(() => new Map(carrito.items.map((i) => [i.producto_id, i.cantidad])), [carrito.items]);

  const chip = (activo: boolean) =>
    `min-h-11 shrink-0 rounded-full border px-4 font-medium ${activo ? 'border-marca bg-marca text-white' : 'border-borde bg-superficie text-texto'}`;

  return (
    <div className="flex flex-col gap-3 pb-28 lg:grid lg:grid-cols-[1fr_22rem] lg:items-start lg:gap-6 lg:pb-0">
      <div className="flex min-w-0 flex-col gap-3">
        <h1 className="text-2xl font-bold">Venta</h1>
        <Campo etiqueta="Buscar producto" type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Ej.: empanada" />
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Categorías">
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
          <CuadriculaProductos productos={visibles} cantidades={cantidades} alAgregar={carrito.agregar} />
        )}
      </div>

      {/* Carrito: columna fija en pantallas anchas; en móvil se despliega desde la barra inferior. */}
      <aside className={`${verCarrito ? 'block' : 'hidden'} rounded-xl bg-superficie p-4 shadow lg:sticky lg:top-4 lg:block`}>
        <PanelCarrito />
      </aside>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-borde/30 bg-superficie p-3 shadow-[0_-2px_8px_rgba(0,0,0,0.08)] lg:static lg:col-start-2 lg:rounded-xl lg:border-0 lg:shadow">
        <div className="mx-auto flex max-w-5xl items-center gap-3">
          <button
            type="button"
            className="flex min-h-11 flex-1 flex-col items-start rounded-lg px-2 text-left lg:pointer-events-none"
            aria-expanded={verCarrito}
            onClick={() => setVerCarrito((v) => !v)}
          >
            <span className="text-sm text-texto-suave">
              {carrito.unidades} {carrito.unidades === 1 ? 'producto' : 'productos'} <span className="lg:hidden">· {verCarrito ? 'ocultar' : 'ver'} carrito</span>
            </span>
            <span data-testid="total-venta" className="text-xl font-bold">
              {formatoCOP(carrito.total)}
            </span>
          </button>
          <Boton className="min-h-12 px-6 text-lg" disabled={carrito.items.length === 0} onClick={() => setCobrando(true)}>
            Cobrar
          </Boton>
        </div>
      </div>

      <CobrarModal abierto={cobrando} alCerrar={() => setCobrando(false)} />
    </div>
  );
}
