import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { TAMANO_PAGINA } from '@caja/shared/tipos';
import { ErrorCarga } from '../../components/ErrorCarga';
import { Cargando, Vacio } from '../../components/Estados';
import { Paginacion } from '../../components/Paginacion';
import { RangoFechas } from '../../components/RangoFechas';
import { Selector } from '../../components/Selector';
import { mensajeDeError } from '../../lib/api';
import { atajosRango, formatoFechaHora, type Rango } from '../../lib/fechas';
import { useSesion } from '../auth/useSesion';
import { ACCIONES, describirAuditoria } from './textosAuditoria';

interface Registro {
  id: string;
  accion: string;
  entidad: string;
  entidad_id: string | null;
  detalle: Record<string, unknown>;
  creado_en: string;
  usuario: { id: string; nombre: string } | null;
}

/** Consulta de la auditoría con filtros por fecha, usuario y acción (AUD-03). */
export function AuditoriaPage() {
  const { cliente } = useSesion();
  const [rango, setRango] = useState<Rango>(() => atajosRango().semana);
  const [accion, setAccion] = useState('');
  const [usuario, setUsuario] = useState<{ id: string; nombre: string } | null>(null);
  const [pagina, setPagina] = useState(1);
  const consulta = useQuery({
    queryKey: ['auditoria', rango, accion, usuario?.id, pagina],
    queryFn: () => cliente.pedirPagina<Registro>('GET', '/auditoria', { consulta: { ...rango, accion, usuario_id: usuario?.id, pagina } }),
    placeholderData: keepPreviousData,
  });

  const actores = new Map<string, string>();
  for (const r of consulta.data?.datos ?? []) if (r.usuario) actores.set(r.usuario.id, r.usuario.nombre);
  if (usuario) actores.set(usuario.id, usuario.nombre);

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Auditoría</h1>
      <RangoFechas
        valor={rango}
        alCambiar={(r) => {
          setRango(r);
          setPagina(1);
        }}
      />
      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <Selector
          etiqueta="Acción"
          opciones={[{ valor: '', texto: 'Todas' }, ...Object.entries(ACCIONES).map(([valor, texto]) => ({ valor, texto }))]}
          value={accion}
          onChange={(e) => {
            setAccion(e.target.value);
            setPagina(1);
          }}
        />
        <Selector
          etiqueta="Usuario"
          opciones={[{ valor: '', texto: 'Todos' }, ...[...actores].map(([valor, texto]) => ({ valor, texto }))]}
          value={usuario?.id ?? ''}
          onChange={(e) => {
            setUsuario(e.target.value ? { id: e.target.value, nombre: actores.get(e.target.value) ?? '' } : null);
            setPagina(1);
          }}
        />
      </div>

      {consulta.isPending ? (
        <Cargando />
      ) : consulta.isError ? (
        <ErrorCarga mensaje={mensajeDeError(consulta.error)} alReintentar={() => void consulta.refetch()} />
      ) : consulta.data.datos.length === 0 ? (
        <Vacio>No hay registros con estos filtros.</Vacio>
      ) : (
        <>
          <ul className="flex flex-col gap-2">
            {consulta.data.datos.map((r) => (
              <li key={r.id} className="flex flex-col gap-1 rounded-xl border border-linea bg-superficie p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-texto-suave">
                  <span className="font-semibold text-texto">{r.usuario?.nombre ?? 'Sistema'}</span>
                  <span>
                    {formatoFechaHora(r.creado_en)} · {ACCIONES[r.accion] ?? r.accion}
                  </span>
                </div>
                <p>{describirAuditoria(r.accion, r.detalle)}</p>
              </li>
            ))}
          </ul>
          <Paginacion pagina={pagina} total={consulta.data.total} tamano={TAMANO_PAGINA} alCambiar={setPagina} />
        </>
      )}
    </section>
  );
}
