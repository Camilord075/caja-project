import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import type { Notificacion } from '@caja/shared/tipos';
import { useAvisos } from '../../components/Avisos';
import { Boton } from '../../components/Boton';
import { ErrorCarga } from '../../components/ErrorCarga';
import { Cargando, Insignia } from '../../components/Estados';
import { Modal } from '../../components/Modal';
import { mensajeDeError } from '../../lib/api';
import { useEsEscritorio } from '../../lib/medios';
import { useSesion } from '../auth/useSesion';
import { apiPendientes, clavesPendientes } from '../reportes/api';
import { apiNotificaciones, clavesNotificaciones } from './api';
import { ErrorPush, activarPush, desactivarPush, entornoNavegador, estadoPush, sincronizarPush, type EntornoPush, type EstadoPush } from './push';

const relativo = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });

/** "hace 5 minutos", "hace 2 horas", "ayer"… */
export function haceCuanto(fecha: string, ahora = Date.now()): string {
  const segundos = Math.round((new Date(fecha).getTime() - ahora) / 1000);
  const abs = Math.abs(segundos);
  if (abs < 60) return 'hace un momento';
  if (abs < 3600) return relativo.format(Math.round(segundos / 60), 'minute');
  if (abs < 86_400) return relativo.format(Math.round(segundos / 3600), 'hour');
  return relativo.format(Math.round(segundos / 86_400), 'day');
}

export function textoNumero(n: number): string {
  return n > 99 ? '99+' : String(n);
}

function EstadoSolicitud({ n }: { n: Notificacion }) {
  if (!n.resultado) return <Insignia tono="alerta">Pendiente</Insignia>;
  const texto = `${n.resultado === 'aprobada' ? 'Aprobada' : 'Rechazada'}${n.resuelta_por_nombre ? ` · ${n.resuelta_por_nombre}` : ''}`;
  return <Insignia tono={n.resultado === 'aprobada' ? 'exito' : 'neutro'}>{texto}</Insignia>;
}

/**
 * Campana de notificaciones para admins (NOTIF-02, NOTIF-03, design.md §19.7).
 * El número sale del contador de pendientes, que ya se refresca cada 60 s.
 */
export function Campana({ entorno, enGrupo = false }: { entorno?: EntornoPush; /** Dentro del grupo de la barra del celular: sin borde propio. */ enGrupo?: boolean }) {
  const { cliente } = useSesion();
  const qc = useQueryClient();
  const navegar = useNavigate();
  const { mostrar } = useAvisos();
  const esEscritorio = useEsEscritorio();
  const [abierta, setAbierta] = useState(false);
  const [estado, setEstado] = useState<EstadoPush | null>(null);
  const [cambiandoPush, setCambiandoPush] = useState(false);

  const contador = useQuery({
    queryKey: clavesPendientes.contador,
    queryFn: () => apiPendientes.contador(cliente),
    refetchInterval: 60_000,
  });
  const sinLeer = contador.data?.notificaciones ?? 0;
  const lista = useQuery({ queryKey: clavesNotificaciones.lista, queryFn: () => apiNotificaciones.lista(cliente), enabled: abierta });
  const llave = useQuery({ queryKey: clavesNotificaciones.llave, queryFn: () => apiNotificaciones.llave(cliente), enabled: abierta, staleTime: Infinity });

  // Al abrir: estado del dispositivo y, si ya estaba suscrito, se vuelve a guardar (renovaciones, §19.6).
  useEffect(() => {
    if (!abierta) return;
    const e = entorno ?? entornoNavegador();
    let vigente = true;
    void estadoPush(e).then((s) => vigente && setEstado(s));
    void sincronizarPush(cliente, e).catch(() => undefined);
    return () => {
      vigente = false;
    };
  }, [abierta, cliente, entorno]);

  const refrescar = () => {
    void qc.invalidateQueries({ queryKey: clavesPendientes.contador });
    void qc.invalidateQueries({ queryKey: clavesNotificaciones.todas });
  };

  const marcarTodas = useMutation({
    mutationFn: () => apiNotificaciones.marcarLeidas(cliente),
    onSuccess: refrescar,
    onError: (e) => mostrar('error', mensajeDeError(e)),
  });

  async function cambiarPush(activar: boolean) {
    const e = entorno ?? entornoNavegador();
    setCambiandoPush(true);
    try {
      if (activar) {
        const nuevo = await activarPush(cliente, e);
        setEstado(nuevo);
        if (nuevo === 'activo') mostrar('exito', 'Notificaciones activadas en este dispositivo.');
      } else {
        await desactivarPush(cliente, e);
        setEstado(await estadoPush(e));
        mostrar('info', 'Notificaciones desactivadas en este dispositivo.');
      }
    } catch (err) {
      mostrar('error', err instanceof ErrorPush && err.motivo === 'sin-llave' ? 'Las notificaciones no están disponibles todavía.' : mensajeDeError(err));
    } finally {
      setCambiandoPush(false);
    }
  }

  function abrirNotificacion(n: Notificacion) {
    setAbierta(false);
    navegar(`/admin/pendientes?notificacion=${n.id}`);
  }

  const nombre = sinLeer > 0 ? `Notificaciones, ${sinLeer} sin leer` : 'Notificaciones';
  const items = lista.data?.items ?? [];

  return (
    <>
      <button
        type="button"
        aria-label={nombre}
        title="Notificaciones"
        onClick={() => setAbierta(true)}
        className={`relative inline-flex size-11 shrink-0 items-center justify-center rounded-md text-texto-suave transition-colors hover:bg-superficie-3 hover:text-texto ${
          enGrupo ? '' : 'border border-linea bg-superficie-2'
        }`}
      >
        <svg aria-hidden="true" viewBox="0 0 16 16" className="size-[1.125rem]" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 6.5a4 4 0 0 1 8 0c0 3 1.2 4.3 1.5 4.8H2.5C2.8 10.8 4 9.5 4 6.5Z" />
          <path d="M6.6 13.4a1.5 1.5 0 0 0 2.8 0" />
        </svg>
        {sinLeer > 0 && (
          <span aria-hidden="true" className="cifra absolute -top-1.5 -right-1.5 min-w-5 rounded-full bg-marca px-1 text-center text-[0.7rem] leading-5 font-semibold text-sobre-marca">
            {textoNumero(sinLeer)}
          </span>
        )}
      </button>

      <Modal
        abierto={abierta}
        titulo="Notificaciones"
        alCerrar={() => setAbierta(false)}
        variante={esEscritorio ? 'centro' : 'hoja'}
        pie={<BloquePush estado={estado} sinLlave={llave.data?.llave_publica === null} cambiando={cambiandoPush} alCambiar={(a) => void cambiarPush(a)} />}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pb-3">
          <p className="text-sm text-texto-suave">Egresos y anulaciones que esperan revisión.</p>
          {items.some((n) => !n.leida_en) && (
            <Boton variante="fantasma" className="px-2 text-sm whitespace-nowrap" onClick={() => marcarTodas.mutate()} cargando={marcarTodas.isPending}>
              Marcar todas como leídas
            </Boton>
          )}
        </div>
        {lista.isPending ? (
          <Cargando />
        ) : lista.isError ? (
          <ErrorCarga mensaje={mensajeDeError(lista.error)} alReintentar={() => void lista.refetch()} />
        ) : items.length === 0 ? (
          <p className="rounded-xl border border-dashed border-linea p-6 text-center text-texto-suave">No tienes notificaciones</p>
        ) : (
          <ul className="flex flex-col gap-1" aria-label="Notificaciones recientes">
            {items.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => abrirNotificacion(n)}
                  className={`flex w-full flex-col gap-1 rounded-lg border px-3 py-2.5 text-left transition-colors hover:bg-superficie-3 ${
                    n.leida_en ? 'border-transparent' : 'border-marca/40 bg-marca-suave/40'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    {!n.leida_en && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-marca-oscura">
                        <span aria-hidden="true" className="size-2 rounded-full bg-marca" />
                        Nueva
                      </span>
                    )}
                    <span className="font-medium">{n.titulo}</span>
                    <span className="ml-auto text-xs text-texto-tenue">{haceCuanto(n.creada_en)}</span>
                  </span>
                  <span className="text-sm break-words text-texto-suave">{n.cuerpo}</span>
                  <span>
                    <EstadoSolicitud n={n} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </>
  );
}

/** Estado del push en este dispositivo y la acción que corresponde (NOTIF-03.7). */
function BloquePush({ estado, sinLlave, cambiando, alCambiar }: { estado: EstadoPush | null; sinLlave: boolean; cambiando: boolean; alCambiar: (activar: boolean) => void }) {
  if (!estado) return null;
  const texto = (t: string) => <p className="text-sm text-texto-suave">{t}</p>;
  switch (estado) {
    case 'activo':
      return (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {texto('Notificaciones activas en este dispositivo.')}
          <Boton variante="secundario" onClick={() => alCambiar(false)} cargando={cambiando}>
            Desactivar
          </Boton>
        </div>
      );
    case 'inactivo':
      return sinLlave ? (
        texto('Las notificaciones en el dispositivo no están disponibles todavía.')
      ) : (
        <Boton ancho onClick={() => alCambiar(true)} cargando={cambiando}>
          Activar notificaciones en este dispositivo
        </Boton>
      );
    case 'bloqueado':
      return texto('Bloqueadas en el navegador. Para recibirlas, permite las notificaciones de Kioski en los ajustes del navegador o del sitio.');
    case 'ios-sin-instalar':
      return texto('Instala Kioski en la pantalla de inicio para recibir notificaciones: en Safari, Compartir → Agregar a inicio (iOS 16.4 o posterior).');
    case 'no-soportado':
      return texto('Este navegador no admite notificaciones.');
  }
}
