import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { tieneRol } from '@caja/shared/tipos';
import { useAvisos } from '../../components/Avisos';
import { Boton } from '../../components/Boton';
import { Modal } from '../../components/Modal';
import { mensajeDeError } from '../../lib/api';
import { almacenLocal, type Almacen } from '../../lib/almacenamiento';
import { useCobroEnCurso } from '../../lib/cobroEnCurso';
import { useSesion } from '../auth/useSesion';
import { apiNotificaciones, clavesNotificaciones } from './api';
import { ErrorPush, activarPush, entornoNavegador, estadoPush, type EntornoPush, type EstadoPush } from './push';

/** Fecha (ms) en que el admin eligió "Ahora no" en este dispositivo. */
export const CLAVE_POSPUESTO = 'caja:push-pospuesto';
const SIETE_DIAS = 7 * 86_400_000;

/**
 * Invitación a activar las notificaciones al entrar (NOTIF-03.10, design.md §19.7).
 * El permiso del sistema se pide solo al tocar "Activar" (NOTIF-03.2; iOS lo exige así).
 */
export function InvitacionPush({ entorno, almacen = almacenLocal, ahora = Date.now }: { entorno?: EntornoPush; almacen?: Almacen; ahora?: () => number }) {
  const { cliente, perfil } = useSesion();
  const { mostrar } = useAvisos();
  const cobroEnCurso = useCobroEnCurso();
  const esAdmin = perfil ? tieneRol(perfil.rol, 'admin') : false;
  const [estado, setEstado] = useState<EstadoPush | null>(null);
  const [cerrada, setCerrada] = useState(false);
  const [activando, setActivando] = useState(false);

  const pospuesta = Number(almacen.leer(CLAVE_POSPUESTO) ?? 0);
  const vigente = !(pospuesta && ahora() - pospuesta < SIETE_DIAS);
  const candidata = esAdmin && vigente && !cerrada;

  useEffect(() => {
    if (!candidata) return;
    let activa = true;
    void estadoPush(entorno ?? entornoNavegador()).then((s) => activa && setEstado(s));
    return () => {
      activa = false;
    };
  }, [candidata, entorno]);

  const llave = useQuery({
    queryKey: clavesNotificaciones.llave,
    queryFn: () => apiNotificaciones.llave(cliente),
    enabled: candidata && estado === 'inactivo',
    staleTime: Infinity,
  });

  const abierta = candidata && estado === 'inactivo' && !!llave.data?.llave_publica && !cobroEnCurso;

  function posponer() {
    almacen.escribir(CLAVE_POSPUESTO, String(ahora()));
    setCerrada(true);
  }

  async function activar() {
    setActivando(true);
    try {
      const nuevo = await activarPush(cliente, entorno ?? entornoNavegador());
      if (nuevo === 'activo') mostrar('exito', 'Notificaciones activadas en este dispositivo.');
      else if (nuevo === 'bloqueado') mostrar('info', 'Las bloqueaste en el navegador: actívalas en los ajustes de Kioski para recibirlas.');
      else posponer();
    } catch (e) {
      mostrar('error', e instanceof ErrorPush && e.motivo === 'sin-llave' ? 'Las notificaciones no están disponibles todavía.' : mensajeDeError(e));
    } finally {
      setActivando(false);
      setCerrada(true);
    }
  }

  return (
    <Modal
      abierto={abierta}
      titulo="Activa las notificaciones"
      alCerrar={posponer}
      pie={
        <>
          <Boton variante="secundario" onClick={posponer} disabled={activando}>
            Ahora no
          </Boton>
          <Boton onClick={() => void activar()} cargando={activando} data-autofocus="">
            Activar
          </Boton>
        </>
      }
    >
      <div className="flex flex-col items-center gap-4 py-2 text-center">
        <span aria-hidden="true" className="inline-flex size-14 items-center justify-center rounded-full bg-marca-suave text-marca-oscura">
          <svg viewBox="0 0 16 16" className="size-7" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 6.5a4 4 0 0 1 8 0c0 3 1.2 4.3 1.5 4.8H2.5C2.8 10.8 4 9.5 4 6.5Z" />
            <path d="M6.6 13.4a1.5 1.5 0 0 0 2.8 0" />
          </svg>
        </span>
        <p>Te avisamos al momento cuando un cajero registre un egreso o pida anular una venta, aunque Kioski esté cerrado.</p>
        <p className="text-sm text-texto-suave">Al tocar la notificación llegas directo a Pendientes para revisarla. Puedes cambiarlo cuando quieras desde la campana.</p>
      </div>
    </Modal>
  );
}
