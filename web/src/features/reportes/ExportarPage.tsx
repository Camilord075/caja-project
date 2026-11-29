import { useState } from 'react';
import { useAvisos } from '../../components/Avisos';
import { Boton } from '../../components/Boton';
import { RangoFechas } from '../../components/RangoFechas';
import { mensajeDeError } from '../../lib/api';
import { atajosRango, type Rango } from '../../lib/fechas';
import { useSesion } from '../auth/useSesion';

/** Exportar ventas, ítems, pagos, movimientos y turnos de un rango, una hoja por tabla (REP-04). */
export function ExportarPage() {
  const { cliente } = useSesion();
  const { mostrar } = useAvisos();
  const [rango, setRango] = useState<Rango>(() => atajosRango().mes);
  const [exportando, setExportando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  async function exportar() {
    setAviso(null);
    setExportando(true);
    try {
      // exceljs solo se descarga cuando se usa (NFR-08.2).
      const { obtenerDatos, hayDatos, construirLibro, descargarLibro, nombreArchivo } = await import('./exportar');
      const datos = await obtenerDatos(cliente, rango);
      if (!hayDatos(datos)) {
        setAviso('No hay datos en ese rango. No se descargó ningún archivo.');
        return;
      }
      await descargarLibro(construirLibro(datos), nombreArchivo(rango));
      mostrar('exito', 'Archivo de Excel descargado.');
    } catch (e) {
      mostrar('error', mensajeDeError(e));
    } finally {
      setExportando(false);
    }
  }

  return (
    <section className="flex max-w-2xl flex-col gap-4">
      <h1 className="text-2xl font-semibold">Exportar</h1>
      <p className="text-texto-suave">
        Descarga un archivo de Excel con una hoja por tabla: ventas, ítems, pagos, movimientos y turnos. Sirve también como respaldo.
      </p>
      <RangoFechas valor={rango} alCambiar={setRango} />
      {aviso && (
        <p role="status" className="rounded-md border border-alerta/40 bg-alerta-suave px-4 py-3 text-alerta">
          {aviso}
        </p>
      )}
      <Boton className="self-start" cargando={exportando} onClick={() => void exportar()}>
        Descargar Excel
      </Boton>
    </section>
  );
}
