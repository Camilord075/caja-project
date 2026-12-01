import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { sinTildes } from '@caja/shared/normalizar';
import { tieneRol, type Producto } from '@caja/shared/tipos';
import { Campo } from '../../components/Campo';
import { ErrorCarga } from '../../components/ErrorCarga';
import { Cargando, Insignia, Vacio } from '../../components/Estados';
import { Selector } from '../../components/Selector';
import { mensajeDeError } from '../../lib/api';
import { useSesion } from '../auth/useSesion';
import { apiProductos } from '../productos/api';
import { clavesInventario } from './api';
import { DialogoAjuste, DialogoEntrada, DialogoHistorial } from './DialogosInventario';

type Accion = { tipo: 'entrada' | 'ajuste' | 'historial'; producto: Producto };

/**
 * Pestaña Inventario (INV-06): el cajero consulta las existencias de los productos activos;
 * el admin ve también los inactivos y registra entradas y ajustes, y consulta el historial, en la misma pestaña.
 */
export function InventarioPage() {
  const { cliente, perfil } = useSesion();
  const esAdmin = perfil ? tieneRol(perfil.rol, 'admin') : false;
  // Espera al perfil: el admin pide también los inactivos (todos=1).
  const consulta = useQuery({ queryKey: clavesInventario.lista(esAdmin), queryFn: () => apiProductos.listar(cliente, esAdmin), enabled: perfil !== null });
  const [busqueda, setBusqueda] = useState('');
  const [categoria, setCategoria] = useState('');
  const [soloAgotados, setSoloAgotados] = useState(false);
  const [accion, setAccion] = useState<Accion | null>(null);

  const categorias = useMemo(() => [...new Set((consulta.data ?? []).map((p) => p.categoria))].sort((a, b) => a.localeCompare(b, 'es')), [consulta.data]);
  const visibles = useMemo(() => {
    const texto = sinTildes(busqueda.trim());
    return (consulta.data ?? [])
      .filter((p) => (!texto || sinTildes(p.nombre).includes(texto)) && (!categoria || p.categoria === categoria) && (!soloAgotados || p.existencias === 0))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }, [consulta.data, busqueda, categoria, soloAgotados]);
  // La fila abierta usa los datos más recientes del producto.
  const productoActual = accion ? (consulta.data?.find((p) => p.id === accion.producto.id) ?? accion.producto) : null;
  const cerrar = () => setAccion(null);

  return (
    <section className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Inventario</h1>
        <p className="text-sm text-texto-suave">{esAdmin ? 'Existencias, entradas y ajustes de cada producto.' : 'Unidades disponibles de cada producto.'}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-end">
        <Campo etiqueta="Buscar" type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Nombre del producto" />
        <Selector
          etiqueta="Categoría"
          opciones={[{ valor: '', texto: 'Todas' }, ...categorias.map((c) => ({ valor: c, texto: c }))]}
          value={categoria}
          onChange={(e) => setCategoria(e.target.value)}
        />
        <label className="flex min-h-11 items-center gap-3 font-medium">
          <input type="checkbox" className="size-5 accent-marca-oscura" checked={soloAgotados} onChange={(e) => setSoloAgotados(e.target.checked)} />
          Solo agotados
        </label>
      </div>

      {consulta.isPending ? (
        <Cargando />
      ) : consulta.isError ? (
        <ErrorCarga mensaje={mensajeDeError(consulta.error)} alReintentar={() => void consulta.refetch()} />
      ) : visibles.length === 0 ? (
        <Vacio>{consulta.data.length === 0 ? 'Aún no hay productos.' : 'Ningún producto coincide con los filtros.'}</Vacio>
      ) : (
        <ul className="divide-y divide-linea overflow-hidden rounded-xl border border-linea bg-superficie">
          {visibles.map((p) => (
            <li key={p.id} aria-label={p.nombre} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{p.nombre}</p>
                <p className="flex flex-wrap items-center gap-2 text-sm text-texto-tenue">
                  {p.categoria}
                  {p.existencias === 0 && <Insignia tono="peligro">Agotado</Insignia>}
                  {!p.activo && <Insignia>Inactivo</Insignia>}
                </p>
              </div>
              <p className="text-right">
                <span data-testid="existencias" className={`cifra text-xl font-semibold ${p.existencias === 0 ? 'text-peligro' : ''}`}>
                  {p.existencias}
                </span>
                <span className="block text-xs text-texto-tenue">{p.existencias === 1 ? 'unidad' : 'unidades'}</span>
              </p>
              {esAdmin && (
                <div className="flex w-full gap-2 sm:w-auto">
                  {(['entrada', 'ajuste', 'historial'] as const).map((tipo) => (
                    <button
                      key={tipo}
                      type="button"
                      aria-label={`${tipo[0]!.toUpperCase()}${tipo.slice(1)} de ${p.nombre}`}
                      onClick={() => setAccion({ tipo, producto: p })}
                      className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md border border-linea bg-superficie-2 px-3 text-sm font-medium transition-colors hover:border-borde hover:bg-superficie-3 sm:flex-none"
                    >
                      {tipo === 'entrada' ? 'Entrada' : tipo === 'ajuste' ? 'Ajuste' : 'Historial'}
                    </button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {accion && productoActual && accion.tipo === 'entrada' && <DialogoEntrada producto={productoActual} alCerrar={cerrar} />}
      {accion && productoActual && accion.tipo === 'ajuste' && <DialogoAjuste producto={productoActual} alCerrar={cerrar} />}
      {accion && productoActual && accion.tipo === 'historial' && <DialogoHistorial producto={productoActual} alCerrar={cerrar} />}
    </section>
  );
}
