import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { formatoCOP } from '@caja/shared/cop';
import { etiquetaPromocion } from '@caja/shared/promociones';
import { sinTildes } from '@caja/shared/normalizar';
import type { Producto } from '@caja/shared/tipos';
import { useAvisos } from '../../components/Avisos';
import { Boton } from '../../components/Boton';
import { Campo } from '../../components/Campo';
import { ErrorCarga } from '../../components/ErrorCarga';
import { Cargando, Insignia, Vacio } from '../../components/Estados';
import { Selector } from '../../components/Selector';
import { mensajeDeError } from '../../lib/api';
import { useSesion } from '../auth/useSesion';
import { apiProductos, claves } from './api';
import { FotoProducto } from './FotoProducto';

type Estado = '' | 'activos' | 'inactivos';

/** Catálogo para el admin: activos e inactivos, con buscador y filtros (PROD-05). */
export function ProductosPage() {
  const { cliente } = useSesion();
  const consulta = useQuery({ queryKey: claves.admin, queryFn: () => apiProductos.listar(cliente, true) });
  const [busqueda, setBusqueda] = useState('');
  const [categoria, setCategoria] = useState('');
  const [estado, setEstado] = useState<Estado>('');

  const categorias = useMemo(() => [...new Set((consulta.data ?? []).map((p) => p.categoria))].sort((a, b) => a.localeCompare(b, 'es')), [consulta.data]);
  const visibles = useMemo(() => {
    const texto = sinTildes(busqueda.trim());
    return (consulta.data ?? []).filter(
      (p) =>
        (!texto || sinTildes(p.nombre).includes(texto)) &&
        (!categoria || p.categoria === categoria) &&
        (estado === '' || (estado === 'activos') === p.activo),
    );
  }, [consulta.data, busqueda, categoria, estado]);

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Productos</h1>
        <Link to="/admin/productos/nuevo" className="inline-flex min-h-11 items-center rounded-md bg-marca px-4 font-medium text-sobre-marca transition-colors hover:bg-marca-hover">
          Nuevo producto
        </Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Campo etiqueta="Buscar" type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Nombre del producto" />
        <Selector
          etiqueta="Categoría"
          opciones={[{ valor: '', texto: 'Todas' }, ...categorias.map((c) => ({ valor: c, texto: c }))]}
          value={categoria}
          onChange={(e) => setCategoria(e.target.value)}
        />
        <Selector
          etiqueta="Estado"
          opciones={[
            { valor: '', texto: 'Todos' },
            { valor: 'activos', texto: 'Activos' },
            { valor: 'inactivos', texto: 'Inactivos' },
          ]}
          value={estado}
          onChange={(e) => setEstado(e.target.value as Estado)}
        />
      </div>

      {consulta.isPending ? (
        <Cargando />
      ) : consulta.isError ? (
        <ErrorCarga mensaje={mensajeDeError(consulta.error)} alReintentar={() => void consulta.refetch()} />
      ) : visibles.length === 0 ? (
        <Vacio>{consulta.data.length === 0 ? 'Aún no hay productos. Crea el primero.' : 'Ningún producto coincide con los filtros.'}</Vacio>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {visibles.map((p) => (
            <FilaProducto key={p.id} producto={p} />
          ))}
        </ul>
      )}
    </section>
  );
}

function FilaProducto({ producto }: { producto: Producto }) {
  const { cliente } = useSesion();
  const qc = useQueryClient();
  const { mostrar } = useAvisos();
  const idNombre = useId();
  const cambiarEstado = useMutation({
    mutationFn: () => apiProductos.actualizar(cliente, producto.id, { activo: !producto.activo }),
    onSuccess: (p) => {
      void qc.invalidateQueries({ queryKey: claves.todos });
      mostrar('exito', p.activo ? `«${p.nombre}» está activo.` : `«${p.nombre}» ya no aparece en la venta.`);
    },
    onError: (e) => mostrar('error', mensajeDeError(e)),
  });

  return (
    <li aria-labelledby={idNombre} className="flex gap-3 rounded-xl border border-linea bg-superficie p-3">
      <FotoProducto nombre={producto.nombre} url={producto.foto_url} />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div>
          <h2 id={idNombre} className="truncate font-semibold">
            {producto.nombre}
          </h2>
          <p className="text-sm text-texto-suave">
            {producto.categoria} · {formatoCOP(producto.precio)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {producto.activo ? <Insignia tono="exito">Activo</Insignia> : <Insignia tono="neutro">Inactivo</Insignia>}
          {producto.promocion?.activa && (
            // PROMO-02.5: con texto, no solo con color.
            <Insignia tono="marca">{producto.promocion.tipo === 'lleva_paga' ? etiquetaPromocion(producto.precio, producto.promocion) : 'Promo'}</Insignia>
          )}
          <Link to={`/admin/productos/${producto.id}`} className="inline-flex min-h-11 items-center rounded-md border border-linea bg-superficie-2 px-3 font-medium transition-colors hover:bg-superficie-3">
            Editar
          </Link>
          <Boton variante="fantasma" cargando={cambiarEstado.isPending} onClick={() => cambiarEstado.mutate()}>
            {producto.activo ? 'Desactivar' : 'Activar'}
          </Boton>
        </div>
      </div>
    </li>
  );
}
