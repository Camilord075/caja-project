import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Link, useParams } from 'react-router';
import { ErrorCarga } from '../../components/ErrorCarga';
import { Cargando } from '../../components/Estados';
import { mensajeDeError } from '../../lib/api';
import { useSesion } from '../auth/useSesion';
import { apiTurnos, clavesTurno } from './api';
import { ResumenTurno } from './ResumenTurno';

/** Resumen de un turno ya cerrado (TURNO-03.3). El servidor valida que sea propio o de un admin. */
export function ResumenTurnoPage() {
  const { id = '' } = useParams();
  const { cliente, turnoActual, refrescarPerfil } = useSesion();
  const consulta = useQuery({ queryKey: clavesTurno.resumen(id), queryFn: () => apiTurnos.resumen(cliente, id) });
  const cerradoRecien = turnoActual?.id === id && consulta.data?.vista === 'completa' && consulta.data.estado !== 'abierto';

  // Recién cerrado: el perfil en caché todavía tiene este turno como abierto.
  useEffect(() => {
    if (cerradoRecien) void refrescarPerfil();
  }, [cerradoRecien, refrescarPerfil]);

  return (
    <section className="mx-auto flex max-w-lg flex-col gap-4">
      <h1 className="text-2xl font-semibold">Resumen del turno</h1>
      {consulta.isPending ? (
        <Cargando />
      ) : consulta.isError ? (
        <ErrorCarga mensaje={mensajeDeError(consulta.error)} alReintentar={() => void consulta.refetch()} />
      ) : consulta.data.vista === 'limitada' ? (
        <p className="text-texto-suave">Este turno sigue abierto. El cuadre se muestra al cerrarlo.</p>
      ) : (
        <ResumenTurno resumen={consulta.data} />
      )}
      <Link to={turnoActual ? '/venta' : '/turno/abrir'} className="inline-flex min-h-11 items-center justify-center rounded-md bg-marca px-4 font-medium text-sobre-marca transition-colors hover:bg-marca-oscura">
        {turnoActual ? 'Volver a la venta' : 'Abrir un nuevo turno'}
      </Link>
    </section>
  );
}
