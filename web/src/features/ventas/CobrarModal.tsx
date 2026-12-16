import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { formatoCOP } from '@caja/shared/cop';
import { mensajeDe } from '@caja/shared/errores';
import {
  SUBTIPOS_TRANSFERENCIA,
  calcularCambio,
  porcionEfectivo,
  saldoPendiente,
  validarPagos,
  type MetodoPago,
  type PagoBorrador,
  type SubtipoTransferencia,
} from '@caja/shared/pagos';
import type { RespuestaVenta } from '@caja/shared/tipos';
import { useAvisos } from '../../components/Avisos';
import { Boton } from '../../components/Boton';
import { Campo } from '../../components/Campo';
import { CampoMonto } from '../../components/CampoMonto';
import { Modal } from '../../components/Modal';
import { clavesAjustes } from '../ajustes/api';
import { Selector } from '../../components/Selector';
import { ErrorApi, mensajeDeError } from '../../lib/api';
import { marcarCobro } from '../../lib/cobroEnCurso';
import { useSesion } from '../auth/useSesion';
import { claves as clavesProductos } from '../productos/api';
import { useCarrito } from './CarritoProvider';
import type { Promocion } from '@caja/shared/promociones';
import { reducirCarrito, subtotalLinea, totalCarrito } from './carrito';

const BILLETES = [2000, 5000, 10000, 20000, 50000, 100000];
const METODOS: { valor: MetodoPago; texto: string }[] = [
  { valor: 'efectivo', texto: 'Efectivo' },
  { valor: 'transferencia', texto: 'Transferencia' },
  { valor: 'datafono', texto: 'Datáfono' },
];
const NOMBRE_SUBTIPO: Record<SubtipoTransferencia, string> = { nequi: 'Nequi', daviplata: 'Daviplata', bancolombia: 'Bancolombia', otro: 'Otro' };

interface Fila extends PagoBorrador {
  clave: number;
}

/** Cobro con métodos de pago y pago mixto (VENTA-02..06; design.md §8.5). */
export function CobrarModal({ abierto, alCerrar }: { abierto: boolean; alCerrar: () => void }) {
  if (!abierto) return null;
  return <Cobro alCerrar={alCerrar} />;
}

function Cobro({ alCerrar }: { alCerrar: () => void }) {
  const { cliente } = useSesion();
  const carrito = useCarrito();
  const qc = useQueryClient();
  const { mostrar } = useAvisos();
  const total = carrito.total;
  const siguiente = useRef(2);

  // NFR-02.3: mientras se cobra, la app no se recarga por una actualización.
  useEffect(() => {
    marcarCobro(true);
    return () => marcarCobro(false);
  }, []);

  const [filas, setFilas] = useState<Fila[]>([{ clave: 1, metodo: 'efectivo', monto: total }]);
  const [recibido, setRecibido] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  // VENTA-06: una clave por intento de cobro; cambia solo si cambia el carrito.
  const firmaCarrito = JSON.stringify(carrito.items.map((i) => [i.producto_id, i.cantidad, i.precio_lista, i.rebaja, subtotalLinea(i)]));
  const [clave, setClave] = useState(() => crypto.randomUUID());
  const firmaAnterior = useRef(firmaCarrito);
  useEffect(() => {
    if (firmaAnterior.current === firmaCarrito) return;
    firmaAnterior.current = firmaCarrito;
    setClave(crypto.randomUUID());
    // Con un solo pago, se ajusta al nuevo total (p. ej. tras un cambio de precio).
    setFilas((f) => (f.length === 1 ? [{ ...f[0]!, monto: total }] : f));
  }, [firmaCarrito, total]);

  const pagos = filas.map(({ clave: _c, ...p }) => p);
  const resultado = validarPagos(total, pagos);
  const efectivo = porcionEfectivo(pagos);
  const hayEfectivo = filas.some((f) => f.metodo === 'efectivo');
  const cambio = hayEfectivo ? calcularCambio(efectivo, recibido ?? efectivo) : 0;
  const saldo = saldoPendiente(total, pagos);
  const billetes = BILLETES.filter((b) => b >= efectivo && b > 0);
  const puedeConfirmar = resultado.ok && cambio !== null;

  const enviar = useMutation({
    mutationFn: () =>
      cliente.pedir<RespuestaVenta>('POST', '/ventas', {
        cuerpo: {
          clave,
          items: carrito.items.map((i) => ({
            producto_id: i.producto_id,
            cantidad: i.cantidad,
            precio: i.precio_lista,
            ...(i.rebaja !== null ? { rebaja: i.rebaja } : {}),
            // PROMO-03.5: el total esperado de la línea; el servidor lo recalcula con la promoción vigente.
            subtotal: subtotalLinea(i),
          })),
          pagos: pagos.map((p) => ({
            metodo: p.metodo,
            ...(p.metodo === 'transferencia' ? { subtipo: p.subtipo } : {}),
            monto: p.monto,
            ...(p.metodo !== 'efectivo' && p.referencia?.trim() ? { referencia: p.referencia.trim() } : {}),
          })),
        },
      }),
    onSuccess: (r) => {
      mostrar('exito', `Venta #${r.numero} registrada · Cambio ${formatoCOP(cambio ?? 0)}`);
      carrito.vaciar();
      void qc.invalidateQueries({ queryKey: ['resumen-turno'] });
      void qc.invalidateQueries({ queryKey: ['mi-turno'] });
      // INV-04: el tope del carrito sigue a las existencias reales después de cada venta.
      void qc.invalidateQueries({ queryKey: clavesProductos.todos });
      alCerrar();
    },
    onError: (e) => {
      setError(mensajeDeError(e));
      if (e instanceof ErrorApi && e.codigo === 'PRECIO_CAMBIO') {
        const cambios = (e.detalle as { cambios?: { producto_id: string; precio_actual: number }[] } | undefined)?.cambios ?? [];
        carrito.actualizarPrecios(cambios);
        const nuevoTotal = totalCarrito(reducirCarrito(carrito.items, { tipo: 'actualizarPrecios', cambios }));
        setAviso(`Nuevo total: ${formatoCOP(nuevoTotal)}`);
        void qc.invalidateQueries({ queryKey: clavesProductos.venta });
      } else if (e instanceof ErrorApi && e.codigo === 'PROMOCION_CAMBIO') {
        // PROMO-03.5: igual que PRECIO_CAMBIO, el cobro sigue abierto con el nuevo total para confirmarlo.
        const cambios = (e.detalle as { cambios?: { producto_id: string; promocion: Promocion | null }[] } | undefined)?.cambios ?? [];
        const promos = cambios.map((c) => ({ producto_id: c.producto_id, promocion: c.promocion }));
        carrito.actualizarPromociones(promos);
        const nuevoTotal = totalCarrito(reducirCarrito(carrito.items, { tipo: 'actualizarPromociones', cambios: promos }));
        setAviso(`Nuevo total: ${formatoCOP(nuevoTotal)}`);
        void qc.invalidateQueries({ queryKey: clavesProductos.venta });
      } else if (esRebajaInvalida(e)) {
        // VENTA-08.10, VENTA-09.8: el carrito marca la línea fuera de rango; se cierra el cobro para corregirla.
        // El ajuste del aumento pudo cambiar: se vuelve a pedir.
        mostrar('error', mensajeDe('REBAJA_INVALIDA'));
        void qc.invalidateQueries({ queryKey: clavesProductos.venta });
        void qc.invalidateQueries({ queryKey: clavesAjustes.vigentes });
        alCerrar();
      } else if (e instanceof ErrorApi && e.codigo === 'STOCK_INSUFICIENTE') {
        // INV-04.4, INV-04.5: se conserva el carrito; al refrescar, sus líneas quedan marcadas y Cobrar bloqueado.
        mostrar('error', mensajeDeError(e));
        void qc.invalidateQueries({ queryKey: clavesProductos.todos });
        alCerrar();
      } else if (e instanceof ErrorApi && e.codigo === 'PRODUCTO_INACTIVO') {
        void qc.invalidateQueries({ queryKey: clavesProductos.venta });
      }
    },
  });

  function cambiarFila(clave: number, cambios: Partial<PagoBorrador>) {
    setError(null);
    setFilas((f) => f.map((x) => (x.clave === clave ? { ...x, ...cambios } : x)));
  }

  function agregarMetodo() {
    const usados = new Set(filas.map((f) => f.metodo));
    const metodo: MetodoPago = !usados.has('transferencia') ? 'transferencia' : !usados.has('datafono') ? 'datafono' : 'efectivo';
    setFilas((f) => [...f, { clave: siguiente.current++, metodo, subtipo: null, monto: Math.max(saldo, 0) }]);
  }

  const errorDeFila = (indice: number) => {
    const codigos = resultado.errores.filter((e) => 'indice' in e && e.indice === indice).map((e) => e.codigo);
    if (codigos.includes('SUBTIPO_REQUERIDO')) return 'Elige el tipo de transferencia.';
    if (codigos.includes('PAGO_DUPLICADO')) return 'Ese método ya está agregado.';
    if (codigos.includes('MONTO_INVALIDO')) return 'Escribe un monto mayor que cero.';
    if (codigos.includes('REFERENCIA_LARGA')) return 'Máximo 50 caracteres.';
    return null;
  };

  return (
    <Modal
      abierto
      titulo="Cobrar"
      alCerrar={alCerrar}
      pie={
        <>
          <Boton variante="secundario" onClick={alCerrar} disabled={enviar.isPending}>
            Volver
          </Boton>
          <Boton className="min-h-12 px-6 text-lg" disabled={!puedeConfirmar || enviar.isPending} cargando={enviar.isPending} onClick={() => enviar.mutate()}>
            Confirmar cobro
          </Boton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="text-center">
          <p className="text-sm text-texto-suave">Total a cobrar</p>
          <p data-testid="total-cobro" className="cifra text-4xl font-semibold tracking-tight">
            {formatoCOP(total)}
          </p>
          {(carrito.rebajado > 0 || carrito.promocionado > 0 || carrito.aumentado > 0) && (
            // VENTA-08.8, PROMO-04.6, VENTA-09.7: total a precio establecido tachado (si difiere), rebajas, promociones y aumentos.
            <p className="cifra mt-1 flex flex-wrap items-baseline justify-center gap-x-2 text-sm">
              {carrito.rebajado + carrito.promocionado !== carrito.aumentado && (
                <del className="line-through text-texto-tenue">
                  <span className="sr-only">antes </span>
                  {formatoCOP(total + carrito.rebajado + carrito.promocionado - carrito.aumentado)}
                </del>
              )}
              {carrito.rebajado > 0 && (
                <span data-testid="rebajado-cobro" className="text-marca-oscura">
                  Rebajas −{formatoCOP(carrito.rebajado)}
                </span>
              )}
              {carrito.promocionado > 0 && (
                <span data-testid="promocionado-cobro" className="text-marca-oscura">
                  Promociones −{formatoCOP(carrito.promocionado)}
                </span>
              )}
              {carrito.aumentado > 0 && (
                <span data-testid="aumentado-cobro" className="text-marca-oscura">
                  Aumentos +{formatoCOP(carrito.aumentado)}
                </span>
              )}
            </p>
          )}
        </div>

        {error && (
          <div role="alert" className="rounded-md border border-peligro/40 bg-peligro-suave px-4 py-3 font-medium text-peligro">
            <p>{error}</p>
            {aviso && <p>{aviso}</p>}
          </div>
        )}

        {filas.map((f, i) => (
          <fieldset key={f.clave} className="flex flex-col gap-3 rounded-xl border border-linea bg-superficie-2/50 p-3">
            <legend className="px-1 text-sm font-semibold text-texto-suave">Pago {i + 1}</legend>
            <div className="grid grid-cols-2 gap-3">
              <Selector
                etiqueta={`Método del pago ${i + 1}`}
                opciones={METODOS}
                value={f.metodo}
                onChange={(e) => cambiarFila(f.clave, { metodo: e.target.value as MetodoPago, subtipo: null, referencia: null })}
              />
              <CampoMonto
                etiqueta={`Monto del pago ${i + 1}`}
                valor={f.monto}
                alCambiar={(monto) => cambiarFila(f.clave, { monto: monto ?? 0 })}
              />
            </div>
            {f.metodo === 'transferencia' && (
              <div className="grid grid-cols-2 gap-3">
                <Selector
                  etiqueta={`Tipo de transferencia del pago ${i + 1}`}
                  opciones={[{ valor: '', texto: 'Elige…' }, ...SUBTIPOS_TRANSFERENCIA.map((s) => ({ valor: s, texto: NOMBRE_SUBTIPO[s] }))]}
                  value={f.subtipo ?? ''}
                  onChange={(e) => cambiarFila(f.clave, { subtipo: (e.target.value || null) as SubtipoTransferencia | null })}
                />
                <Campo
                  etiqueta={`Referencia del pago ${i + 1} (opcional)`}
                  maxLength={50}
                  value={f.referencia ?? ''}
                  onChange={(e) => cambiarFila(f.clave, { referencia: e.target.value })}
                />
              </div>
            )}
            {f.metodo === 'datafono' && (
              <Campo
                etiqueta={`Número de aprobación del pago ${i + 1} (opcional)`}
                inputMode="numeric"
                maxLength={50}
                value={f.referencia ?? ''}
                onChange={(e) => cambiarFila(f.clave, { referencia: e.target.value })}
              />
            )}
            {errorDeFila(i) && <p className="text-sm font-medium text-peligro">{errorDeFila(i)}</p>}
            {filas.length > 1 && (
              <Boton variante="fantasma" className="self-start text-peligro" aria-label={`Quitar pago ${i + 1}`} onClick={() => setFilas((x) => x.filter((y) => y.clave !== f.clave))}>
                Quitar
              </Boton>
            )}
          </fieldset>
        ))}

        {saldo !== 0 && (
          <p data-testid="saldo" className="cifra rounded-md bg-alerta-suave px-3 py-2 font-medium text-alerta">
            {saldo > 0 ? `Faltan ${formatoCOP(saldo)} por asignar` : `Sobran ${formatoCOP(-saldo)}`}
          </p>
        )}

        {filas.length < 4 && (
          <Boton variante="secundario" onClick={agregarMetodo}>
            Agregar otro método
          </Boton>
        )}

        {hayEfectivo && (
          <div className="flex flex-col gap-3 rounded-xl border border-linea bg-superficie-2/50 p-3">
            <CampoMonto etiqueta="Recibido" valor={recibido} alCambiar={setRecibido} data-autofocus="" placeholder={formatoCOP(efectivo)} ayuda="Vacío = pago exacto." />
            <div className="flex flex-wrap gap-2" role="group" aria-label="Billetes">
              <Boton variante="secundario" onClick={() => setRecibido(efectivo)}>
                Exacto
              </Boton>
              {billetes.map((b) => (
                <Boton key={b} variante="secundario" onClick={() => setRecibido(b)}>
                  {formatoCOP(b)}
                </Boton>
              ))}
            </div>
            <p data-testid="cambio" aria-live="polite" className={`cifra text-2xl font-semibold ${cambio === null ? 'text-peligro' : 'text-exito'}`}>
              {cambio === null ? `Faltan ${formatoCOP(efectivo - (recibido ?? 0))}` : `Cambio: ${formatoCOP(cambio)}`}
            </p>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** REBAJA_INVALIDA llega directo de la base de datos o dentro de VALIDACION desde el esquema de la API. */
function esRebajaInvalida(e: unknown): boolean {
  if (!(e instanceof ErrorApi)) return false;
  if (e.codigo === 'REBAJA_INVALIDA') return true;
  const codigos = (e.detalle as { codigos?: Record<string, string> } | undefined)?.codigos;
  return e.codigo === 'VALIDACION' && Object.values(codigos ?? {}).includes('REBAJA_INVALIDA');
}
