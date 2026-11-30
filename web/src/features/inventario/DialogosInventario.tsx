import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { MAX_UNIDADES_INVENTARIO } from '@caja/shared/esquemas';
import type { Producto } from '@caja/shared/tipos';
import { useAvisos } from '../../components/Avisos';
import { Boton } from '../../components/Boton';
import { Campo } from '../../components/Campo';
import { CampoMonto } from '../../components/CampoMonto';
import { ErrorCarga } from '../../components/ErrorCarga';
import { Cargando, Vacio } from '../../components/Estados';
import { Modal } from '../../components/Modal';
import { Paginacion } from '../../components/Paginacion';
import { mensajeDeError } from '../../lib/api';
import { formatoFechaHora } from '../../lib/fechas';
import { useEsEscritorio } from '../../lib/medios';
import { useSesion } from '../auth/useSesion';
import { claves as clavesProductos } from '../productos/api';
import { TAMANO_HISTORIAL, apiInventario, clavesInventario, conSigno, type MovimientoInventario, type RespuestaInventario } from './api';

interface PropsDialogo {
  producto: Producto;
  alCerrar: () => void;
}

/** Tras guardar: refresca productos (venta, catálogo e inventario) y el historial del producto (INV-06.4). */
function useGuardado(producto: Producto, texto: string, alCerrar: () => void) {
  const qc = useQueryClient();
  const { mostrar } = useAvisos();
  return (r: RespuestaInventario) => {
    void qc.invalidateQueries({ queryKey: clavesProductos.todos });
    void qc.invalidateQueries({ queryKey: clavesInventario.historial(producto.id) });
    mostrar('exito', `${texto}: «${producto.nombre}» quedó en ${r.existencias}.`);
    alCerrar();
  };
}

/** Entrada de unidades (INV-02.1): cantidad, nota opcional y la vista previa "antes → después". */
export function DialogoEntrada({ producto, alCerrar }: PropsDialogo) {
  const { cliente } = useSesion();
  const esEscritorio = useEsEscritorio();
  const [cantidad, setCantidad] = useState<number | null>(null);
  const [nota, setNota] = useState('');
  const valida = cantidad !== null && cantidad >= 1 && cantidad <= MAX_UNIDADES_INVENTARIO;
  const guardar = useMutation({
    mutationFn: () => apiInventario.entrada(cliente, { producto_id: producto.id, cantidad: cantidad!, ...(nota.trim() ? { nota: nota.trim() } : {}) }),
    onSuccess: useGuardado(producto, 'Entrada registrada', alCerrar),
  });
  const id = 'form-entrada';

  return (
    <Modal
      abierto
      titulo="Entrada de inventario"
      variante={esEscritorio ? 'centro' : 'hoja'}
      alCerrar={alCerrar}
      pie={
        <>
          <Boton variante="secundario" onClick={alCerrar} disabled={guardar.isPending}>
            Cancelar
          </Boton>
          <Boton type="submit" form={id} disabled={!valida} cargando={guardar.isPending}>
            Guardar
          </Boton>
        </>
      }
    >
      <form
        id={id}
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (valida && !guardar.isPending) guardar.mutate();
        }}
      >
        <p className="font-medium">{producto.nombre}</p>
        <CampoMonto
          etiqueta="Unidades que entran"
          valor={cantidad}
          alCambiar={setCantidad}
          data-autofocus=""
          error={cantidad !== null && !valida ? `Escribe de 1 a ${MAX_UNIDADES_INVENTARIO.toLocaleString('es-CO')} unidades.` : null}
        />
        <Campo etiqueta="Nota (opcional)" value={nota} maxLength={200} onChange={(e) => setNota(e.target.value)} placeholder="Compra, producción…" />
        <p data-testid="vista-previa" aria-live="polite" className="cifra text-texto-suave">
          Existencias: {producto.existencias} → <span className="font-semibold text-texto">{valida ? producto.existencias + cantidad : '…'}</span>
        </p>
        {guardar.isError && (
          <p role="alert" className="text-sm font-medium text-peligro">
            {mensajeDeError(guardar.error)}
          </p>
        )}
      </form>
    </Modal>
  );
}

function textoDiferencia(diferencia: number): string {
  if (diferencia === 0) return 'Sin cambio';
  return diferencia < 0 ? `Faltan ${-diferencia} (${conSigno(diferencia)})` : `Sobran ${diferencia} (${conSigno(diferencia)})`;
}

/** Ajuste por conteo físico (INV-02.2, INV-02.3): diferencia en vivo y motivo obligatorio. */
export function DialogoAjuste({ producto, alCerrar }: PropsDialogo) {
  const { cliente } = useSesion();
  const esEscritorio = useEsEscritorio();
  const [conteo, setConteo] = useState<number | null>(null);
  const [motivo, setMotivo] = useState('');
  const enRango = conteo !== null && conteo <= MAX_UNIDADES_INVENTARIO;
  const diferencia = conteo === null ? null : conteo - producto.existencias;
  const motivoOk = motivo.trim().length >= 3;
  const valida = enRango && diferencia !== 0 && motivoOk;
  const guardar = useMutation({
    mutationFn: () => apiInventario.ajuste(cliente, { producto_id: producto.id, conteo: conteo!, motivo: motivo.trim() }),
    onSuccess: useGuardado(producto, 'Ajuste registrado', alCerrar),
  });
  const id = 'form-ajuste';

  return (
    <Modal
      abierto
      titulo="Ajuste de inventario"
      variante={esEscritorio ? 'centro' : 'hoja'}
      alCerrar={alCerrar}
      pie={
        <>
          <Boton variante="secundario" onClick={alCerrar} disabled={guardar.isPending}>
            Cancelar
          </Boton>
          <Boton type="submit" form={id} disabled={!valida} cargando={guardar.isPending}>
            Guardar
          </Boton>
        </>
      }
    >
      <form
        id={id}
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (valida && !guardar.isPending) guardar.mutate();
        }}
      >
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-medium">{producto.nombre}</p>
          <p className="text-sm text-texto-suave">
            Existencias actuales <span className="cifra text-base text-texto">{producto.existencias}</span>
          </p>
        </div>
        <CampoMonto
          etiqueta="Conteo físico"
          valor={conteo}
          alCambiar={setConteo}
          data-autofocus=""
          error={conteo !== null && !enRango ? `Máximo ${MAX_UNIDADES_INVENTARIO.toLocaleString('es-CO')} unidades.` : null}
        />
        <p
          data-testid="diferencia"
          aria-live="polite"
          className={`cifra min-h-6 text-sm font-medium ${diferencia === null || diferencia === 0 ? 'text-texto-suave' : diferencia < 0 ? 'text-peligro' : 'text-alerta'}`}
        >
          {diferencia !== null && enRango && textoDiferencia(diferencia)}
        </p>
        <Campo
          etiqueta="Motivo"
          value={motivo}
          maxLength={200}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder="Conteo físico, producto dañado…"
          ayuda="Obligatorio, de 3 a 200 caracteres."
        />
        {guardar.isError && (
          <p role="alert" className="text-sm font-medium text-peligro">
            {mensajeDeError(guardar.error)}
          </p>
        )}
      </form>
    </Modal>
  );
}

function tipoTexto(m: MovimientoInventario): string {
  switch (m.tipo) {
    case 'entrada':
      return 'Entrada';
    case 'ajuste':
      return 'Ajuste';
    case 'venta':
      return `Venta #${m.venta_numero ?? ''}`;
    case 'anulacion':
      return `Anulación venta #${m.venta_numero ?? ''}`;
  }
}

/** Historial de movimientos de un producto, del más reciente al más antiguo (INV-03.4). */
export function DialogoHistorial({ producto, alCerrar }: PropsDialogo) {
  const { cliente } = useSesion();
  const esEscritorio = useEsEscritorio();
  const [pagina, setPagina] = useState(1);
  const consulta = useQuery({
    queryKey: clavesInventario.pagina(producto.id, pagina),
    queryFn: () => apiInventario.movimientos(cliente, producto.id, pagina),
  });

  return (
    <Modal abierto titulo={`Historial · ${producto.nombre}`} variante={esEscritorio ? 'centro' : 'hoja'} alCerrar={alCerrar}>
      {consulta.isPending ? (
        <Cargando />
      ) : consulta.isError ? (
        <ErrorCarga mensaje={mensajeDeError(consulta.error)} alReintentar={() => void consulta.refetch()} />
      ) : consulta.data.datos.length === 0 ? (
        <Vacio>Este producto aún no tiene movimientos.</Vacio>
      ) : (
        <>
          <ul className="divide-y divide-linea">
            {consulta.data.datos.map((m) => (
              <li key={m.id} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p data-testid="tipo" className="font-medium">
                    {tipoTexto(m)}
                  </p>
                  <p className="text-sm text-texto-tenue">
                    {formatoFechaHora(m.creado_en)} · {m.usuario}
                    {m.nota ? ` · ${m.nota}` : ''}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p data-testid="cantidad" className={`cifra font-semibold ${m.cantidad < 0 ? 'text-peligro' : 'text-exito'}`}>
                    {conSigno(m.cantidad)}
                  </p>
                  <p className="cifra text-sm text-texto-tenue">quedan {m.existencias_despues}</p>
                </div>
              </li>
            ))}
          </ul>
          <Paginacion pagina={pagina} total={consulta.data.total} tamano={TAMANO_HISTORIAL} alCambiar={setPagina} />
        </>
      )}
    </Modal>
  );
}
