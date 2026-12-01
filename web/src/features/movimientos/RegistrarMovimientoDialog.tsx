import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type ChangeEvent, type FormEvent } from 'react';
import { formatoCOP } from '@caja/shared/cop';
import { mensajeDe } from '@caja/shared/errores';
import { esquemaMovimiento } from '@caja/shared/esquemas';
import type { MetodoPago } from '@caja/shared/pagos';
import { tieneRol, type TipoMovimiento } from '@caja/shared/tipos';
import { useAvisos } from '../../components/Avisos';
import { Boton } from '../../components/Boton';
import { Campo } from '../../components/Campo';
import { CampoMonto } from '../../components/CampoMonto';
import { Modal } from '../../components/Modal';
import { Selector } from '../../components/Selector';
import { mensajeDeError } from '../../lib/api';
import { erroresDelServidor, validarFormulario, type ErroresCampos } from '../../lib/formularios';
import { comprimirImagen } from '../../lib/imagenes';
import { useSesion } from '../auth/useSesion';
import { CLAVES_AFECTADAS, apiMovimientos, type VentaBuscada } from './api';

const METODOS: { valor: MetodoPago; texto: string }[] = [
  { valor: 'efectivo', texto: 'Efectivo' },
  { valor: 'transferencia', texto: 'Transferencia' },
  { valor: 'datafono', texto: 'Datáfono' },
];

/** Registrar egreso, ingreso extra (admin) o devolución de una venta de un turno cerrado (MOV-01..04, ANUL-03.2). */
export function RegistrarMovimientoDialog({ alCerrar }: { alCerrar: () => void }) {
  const { cliente, perfil } = useSesion();
  const qc = useQueryClient();
  const { mostrar } = useAvisos();
  const esAdmin = perfil ? tieneRol(perfil.rol, 'admin') : false;
  const idFoto = useId();

  const [tipo, setTipo] = useState<TipoMovimiento>('egreso');
  const [concepto, setConcepto] = useState('');
  const [monto, setMonto] = useState<number | null>(null);
  const [metodo, setMetodo] = useState<MetodoPago>('efectivo');
  const [foto, setFoto] = useState<Blob | null>(null);
  const [errorFoto, setErrorFoto] = useState<string | null>(null);
  const [fallaSubida, setFallaSubida] = useState(false);

  const [esDevolucion, setEsDevolucion] = useState(false);
  const [numeroVenta, setNumeroVenta] = useState('');
  const [venta, setVenta] = useState<VentaBuscada | null>(null);
  const [errorVenta, setErrorVenta] = useState<string | null>(null);
  const [buscando, setBuscando] = useState(false);

  const [errores, setErrores] = useState<ErroresCampos>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  async function elegirFoto(e: ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    if (!archivo) return;
    setErrorFoto(null);
    setFallaSubida(false);
    try {
      setFoto((await comprimirImagen(archivo)).blob);
    } catch (err) {
      setFoto(null);
      setErrorFoto(mensajeDeError(err));
    }
  }

  async function buscarVenta() {
    setErrorVenta(null);
    setVenta(null);
    const n = Number(numeroVenta);
    if (!Number.isSafeInteger(n) || n <= 0) return setErrorVenta('Escribe el número de la venta.');
    setBuscando(true);
    try {
      const v = await apiMovimientos.buscarVenta(cliente, n);
      if (v.turno_estado !== 'cerrado') setErrorVenta(mensajeDe('DEVOLUCION_NO_APLICA'));
      else if (v.estado === 'anulada') setErrorVenta('Esa venta ya está anulada.');
      else {
        setVenta(v);
        setConcepto(`Devolución venta #${v.numero}`);
      }
    } catch (err) {
      setErrorVenta(mensajeDeError(err));
    } finally {
      setBuscando(false);
    }
  }

  function datos() {
    return {
      tipo: esDevolucion ? ('egreso' as const) : tipo,
      concepto,
      monto: monto ?? 0,
      metodo,
      ...(esDevolucion && venta ? { venta_devuelta_id: venta.id } : {}),
    };
  }

  async function guardar(conFoto: boolean) {
    setGeneral(null);
    setGuardando(true);
    try {
      let soporte_path: string | undefined;
      if (conFoto && foto) {
        try {
          soporte_path = (await apiMovimientos.subirRecibo(cliente, foto)).soporte_path;
        } catch {
          setFallaSubida(true);
          setGuardando(false);
          return;
        }
      }
      const m = await apiMovimientos.registrar(cliente, { ...datos(), ...(soporte_path ? { soporte_path } : {}) });
      for (const clave of CLAVES_AFECTADAS) void qc.invalidateQueries({ queryKey: clave });
      mostrar(
        'exito',
        m.tipo === 'ingreso' ? 'Ingreso registrado.' : m.estado === 'pendiente' ? 'Egreso registrado. Queda pendiente de aprobación.' : 'Egreso registrado.',
      );
      alCerrar();
    } catch (err) {
      const [campos, mensaje] = erroresDelServidor(err);
      setErrores(campos);
      setGeneral(mensaje);
      setGuardando(false);
    }
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    setFallaSubida(false);
    const r = validarFormulario(esquemaMovimiento, { ...datos(), monto: monto ?? undefined });
    const nuevos: ErroresCampos = 'errores' in r ? r.errores : {};
    if (esDevolucion && !venta) nuevos.venta = 'Busca la venta que se devuelve.';
    if (esDevolucion && venta && (monto ?? 0) > venta.total) nuevos.monto = mensajeDe('DEVOLUCION_EXCEDE');
    setErrores(nuevos);
    if (Object.keys(nuevos).length > 0) return;
    void guardar(true);
  }

  return (
    <Modal
      abierto
      titulo="Registrar movimiento"
      alCerrar={alCerrar}
      pie={
        <>
          <Boton variante="secundario" onClick={alCerrar} disabled={guardando}>
            Cancelar
          </Boton>
          <Boton type="submit" form="form-movimiento" cargando={guardando}>
            Registrar
          </Boton>
        </>
      }
    >
      {general && (
        <p role="alert" className="mb-4 rounded-md border border-peligro/40 bg-peligro-suave px-4 py-3 font-medium text-peligro">
          {general}
        </p>
      )}
      <form id="form-movimiento" onSubmit={enviar} noValidate className="flex flex-col gap-4">
        {!esDevolucion && (
          <Selector
            etiqueta="Tipo"
            opciones={[{ valor: 'egreso', texto: 'Egreso (sale dinero)' }, ...(esAdmin ? [{ valor: 'ingreso', texto: 'Ingreso extra' }] : [])]}
            value={tipo}
            onChange={(e) => setTipo(e.target.value as TipoMovimiento)}
          />
        )}

        {tipo === 'egreso' && (
          <label className="flex min-h-11 items-center gap-3 font-medium">
            <input
              type="checkbox"
              className="size-5 accent-marca-oscura"
              checked={esDevolucion}
              onChange={(e) => {
                setEsDevolucion(e.target.checked);
                setVenta(null);
                setErrorVenta(null);
              }}
            />
            Es una devolución de una venta anterior
          </label>
        )}

        {esDevolucion && (
          <div className="flex flex-col gap-2 rounded-xl border border-linea bg-superficie-2 p-3">
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Campo etiqueta="Número de la venta" inputMode="numeric" value={numeroVenta} onChange={(e) => setNumeroVenta(e.target.value.replace(/\D/g, ''))} error={errorVenta ?? errores.venta} />
              </div>
              <Boton variante="secundario" cargando={buscando} onClick={() => void buscarVenta()}>
                Buscar venta
              </Boton>
            </div>
            {venta && (
              <p className="font-medium">
                Venta #{venta.numero} · {formatoCOP(venta.total)}
              </p>
            )}
          </div>
        )}

        <Campo etiqueta="Concepto" value={concepto} onChange={(e) => setConcepto(e.target.value)} error={errores.concepto} maxLength={120} />
        <CampoMonto etiqueta="Monto" valor={monto} alCambiar={setMonto} error={errores.monto} ayuda={venta ? `Hasta ${formatoCOP(venta.total)}.` : undefined} />
        <Selector etiqueta="Método" opciones={METODOS} value={metodo} onChange={(e) => setMetodo(e.target.value as MetodoPago)} />

        <div className="flex flex-col gap-1">
          <label htmlFor={idFoto} className="font-medium">
            Foto del recibo (opcional)
          </label>
          <input id={idFoto} type="file" accept="image/*" capture="environment" onChange={(e) => void elegirFoto(e)} className="min-h-11 text-sm" />
          {foto && <p className="text-sm text-exito">Foto lista para subir.</p>}
          {errorFoto && <p className="text-sm font-medium text-peligro">{errorFoto}</p>}
        </div>

        {fallaSubida && (
          <div role="alert" className="flex flex-col gap-2 rounded-md border border-alerta/40 bg-alerta-suave px-4 py-3 text-alerta">
            <p>No se pudo subir la foto del recibo. Puedes reintentar o guardar el movimiento sin foto.</p>
            <div className="flex flex-wrap gap-2">
              <Boton variante="secundario" onClick={() => void guardar(true)}>
                Reintentar
              </Boton>
              <Boton variante="secundario" onClick={() => void guardar(false)}>
                Guardar sin foto
              </Boton>
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}
