import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { formatoCOP } from '@caja/shared/cop';
import { TAMANO_PAGINA, type EstadoTurno, type Turno } from '@caja/shared/tipos';
import { ErrorCarga } from '../../components/ErrorCarga';
import { Cargando, Insignia, Vacio } from '../../components/Estados';
import { Paginacion } from '../../components/Paginacion';
import { RangoFechas } from '../../components/RangoFechas';
import { Selector } from '../../components/Selector';
import { mensajeDeError } from '../../lib/api';
import { atajosRango, formatoFechaHora, haceCuanto, type Rango } from '../../lib/fechas';
import { useSesion } from '../auth/useSesion';
import { EtiquetaDiferencia } from '../turnos/ResumenTurno';

export type TurnoConUsuario = Turno & { usuario: { id: string; nombre: string } };

export const ESTADO_TURNO: Record<EstadoTurno, { texto: string; tono: 'marca' | 'alerta' | 'neutro' }> = {
  abierto: { texto: 'Abierto', tono: 'marca' },
  cerrado_pendiente: { texto: 'Pendiente de revisión', tono: 'alerta' },
  cerrado: { texto: 'Cerrado', tono: 'neutro' },
};

const dinero = (v: number | null) => (v === null ? '—' : formatoCOP(v));

/** Historial de turnos para el admin (REP-03) y turnos abiertos con su antigüedad (TURNO-07.2). */
export function TurnosPage() {
  const { cliente } = useSesion();
  const [rango, setRango] = useState<Rango>(() => atajosRango().semana);
  const [estado, setEstado] = useState<EstadoTurno | ''>('');
  const [usuario, setUsuario] = useState<{ id: string; nombre: string } | null>(null);
  const [pagina, setPagina] = useState(1);
  const idAbiertos = useId();

  const abiertos = useQuery({
    queryKey: ['turnos', 'abiertos'],
    queryFn: () => cliente.pedirPagina<TurnoConUsuario>('GET', '/turnos', { consulta: { estado: 'abierto' } }),
  });
  const historial = useQuery({
    queryKey: ['turnos', rango, estado, usuario?.id, pagina],
    queryFn: () => cliente.pedirPagina<TurnoConUsuario>('GET', '/turnos', { consulta: { ...rango, estado, usuario_id: usuario?.id, pagina } }),
    placeholderData: keepPreviousData,
  });

  // Opciones del filtro de usuario: los nombres de los turnos cargados y el usuario elegido
  // (el admin no tiene una lista de usuarios; esa es del superadmin).
  const opcionesUsuario = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const t of [...(historial.data?.datos ?? []), ...(abiertos.data?.datos ?? [])]) mapa.set(t.usuario.id, t.usuario.nombre);
    if (usuario) mapa.set(usuario.id, usuario.nombre);
    return [...mapa].sort((a, b) => a[1].localeCompare(b[1], 'es'));
  }, [historial.data, abiertos.data, usuario]);

  const cambiar = <T,>(fijar: (v: T) => void) => (v: T) => {
    fijar(v);
    setPagina(1);
  };

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">Turnos</h1>

      <section aria-labelledby={idAbiertos} className="rounded-xl bg-superficie p-4 shadow">
        <h2 id={idAbiertos} className="mb-2 text-lg font-bold">
          Turnos abiertos ahora
        </h2>
        {abiertos.isPending ? (
          <Cargando />
        ) : abiertos.isError ? (
          <ErrorCarga mensaje={mensajeDeError(abiertos.error)} alReintentar={() => void abiertos.refetch()} />
        ) : abiertos.data.datos.length === 0 ? (
          <p className="text-texto-suave">No hay turnos abiertos.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {abiertos.data.datos.map((t) => (
              <li key={t.id}>
                <Link to={`/admin/turnos/${t.id}`} className="font-medium text-marca-oscura underline">
                  {t.usuario.nombre}
                </Link>{' '}
                <span className="text-texto-suave">· abierto {haceCuanto(t.abierto_en)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <RangoFechas valor={rango} alCambiar={cambiar(setRango)} />
      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <Selector
          etiqueta="Estado"
          opciones={[{ valor: '', texto: 'Todos' }, ...Object.entries(ESTADO_TURNO).map(([valor, { texto }]) => ({ valor, texto }))]}
          value={estado}
          onChange={(e) => cambiar(setEstado)(e.target.value as EstadoTurno | '')}
        />
        <Selector
          etiqueta="Usuario"
          opciones={[{ valor: '', texto: 'Todos' }, ...opcionesUsuario.map(([valor, texto]) => ({ valor, texto }))]}
          value={usuario?.id ?? ''}
          onChange={(e) => {
            const elegido = opcionesUsuario.find(([id]) => id === e.target.value);
            cambiar(setUsuario)(elegido ? { id: elegido[0], nombre: elegido[1] } : null);
          }}
        />
      </div>

      {historial.isPending ? (
        <Cargando />
      ) : historial.isError ? (
        <ErrorCarga mensaje={mensajeDeError(historial.error)} alReintentar={() => void historial.refetch()} />
      ) : historial.data.datos.length === 0 ? (
        <Vacio>No hay turnos con estos filtros.</Vacio>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl bg-superficie shadow">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <thead className="border-b border-borde/30 text-texto-suave">
                <tr>
                  {['Usuario', 'Apertura', 'Cierre', 'Base', 'Esperado', 'Contado', 'Diferencia', 'Estado'].map((c) => (
                    <th key={c} scope="col" className="px-3 py-2 font-medium">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-borde/20">
                {historial.data.datos.map((t) => (
                  <tr key={t.id}>
                    <td className="px-3 py-2">
                      <Link to={`/admin/turnos/${t.id}`} className="font-medium text-marca-oscura underline">
                        {t.usuario.nombre}
                      </Link>
                    </td>
                    <td className="px-3 py-2">{formatoFechaHora(t.abierto_en)}</td>
                    <td className="px-3 py-2">{t.cerrado_en ? formatoFechaHora(t.cerrado_en) : '—'}</td>
                    <td className="px-3 py-2 tabular-nums">{formatoCOP(t.base)}</td>
                    <td className="px-3 py-2 tabular-nums">{dinero(t.efectivo_esperado)}</td>
                    <td className="px-3 py-2 tabular-nums">{dinero(t.efectivo_contado)}</td>
                    <td className="px-3 py-2 tabular-nums">
                      <span className="flex items-center gap-2">
                        {dinero(t.diferencia)} <EtiquetaDiferencia diferencia={t.diferencia} />
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <Insignia tono={ESTADO_TURNO[t.estado].tono}>{ESTADO_TURNO[t.estado].texto}</Insignia>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Paginacion pagina={pagina} total={historial.data.total} tamano={TAMANO_PAGINA} alCambiar={setPagina} />
        </>
      )}
    </section>
  );
}
