import { useState } from 'react';
import { useAvisos } from '../../components/Avisos';
import { Boton } from '../../components/Boton';
import { mensajeDeError } from '../../lib/api';
import { useSesion } from '../auth/useSesion';
import { apiMovimientos } from './api';

/** Abre el recibo con una URL firmada de 10 minutos (MOV-05). */
export function VerRecibo({ movimientoId }: { movimientoId: string }) {
  const { cliente } = useSesion();
  const { mostrar } = useAvisos();
  const [cargando, setCargando] = useState(false);

  async function abrir() {
    setCargando(true);
    try {
      const { url } = await apiMovimientos.urlRecibo(cliente, movimientoId);
      window.open(url, '_blank', 'noopener');
    } catch (e) {
      mostrar('error', mensajeDeError(e));
    } finally {
      setCargando(false);
    }
  }

  return (
    <Boton variante="fantasma" cargando={cargando} onClick={() => void abrir()}>
      Ver recibo
    </Boton>
  );
}
