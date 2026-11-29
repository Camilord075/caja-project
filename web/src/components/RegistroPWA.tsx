import { useRegisterSW } from 'virtual:pwa-register/react';
import { AvisoActualizacion } from './AvisoActualizacion';

const UNA_HORA = 60 * 60 * 1000;

/** Registra el service worker y revisa cada hora si hay versión nueva (NFR-02). */
export function RegistroPWA() {
  const {
    needRefresh: [necesitaActualizar],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registro) {
      if (registro) setInterval(() => void registro.update(), UNA_HORA);
    },
  });
  return <AvisoActualizacion necesitaActualizar={necesitaActualizar} alActualizar={() => void updateServiceWorker(true)} />;
}
