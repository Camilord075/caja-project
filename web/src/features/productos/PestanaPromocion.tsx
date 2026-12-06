import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { formatoCOP } from '@caja/shared/cop';
import {
  CANTIDAD_ESCALA_MAX,
  CANTIDAD_ESCALA_MIN,
  LLEVA_MAX,
  LLEVA_MIN,
  MAX_FILAS_ESCALA,
  describirArmado,
  esPromocionValida,
  precioConPromocion,
  type Promocion,
  type TipoPromocion,
} from '@caja/shared/promociones';
import type { Producto } from '@caja/shared/tipos';
import { useAvisos } from '../../components/Avisos';
import { Boton } from '../../components/Boton';
import { CampoMonto } from '../../components/CampoMonto';
import { Confirmar } from '../../components/Confirmar';
import { mensajeDeError } from '../../lib/api';
import { useSesion } from '../auth/useSesion';
import { apiProductos, claves } from './api';

interface Fila {
  clave: number;
  cantidad: number | null;
  precio: number | null;
}

const UNIDADES_VISTA_PREVIA = [1, 2, 3, 4, 5, 6];
/** Columnas de la escala: cantidad, precio total y quitar (44 px). */
const GRILLA_ESCALA = 'grid grid-cols-[5.5rem_minmax(0,1fr)_2.75rem] gap-2';
const ATAJOS = [
  { texto: '2x1', lleva: 2, paga: 1 },
  { texto: '3x2', lleva: 3, paga: 2 },
];
const enRango = (n: number | null, min: number, max: number): n is number => n !== null && Number.isSafeInteger(n) && n >= min && n <= max;

/**
 * Pestaña Promoción del producto (PROMO-01, PROMO-02; design.md §18.6): "Lleva N, paga M" con atajos o escala
 * de precios por cantidad, interruptor, vista previa de 1 a 6 unidades, guardar y quitar.
 */
export function PestanaPromocion({ producto }: { producto: Producto }) {
  const { cliente } = useSesion();
  const qc = useQueryClient();
  const { mostrar } = useAvisos();
  const navegar = useNavigate();
  const inicial = producto.promocion;
  const siguiente = useRef((inicial?.escala?.length ?? 1) + 1);
  const idActiva = useId();

  const [tipo, setTipo] = useState<TipoPromocion | null>(inicial?.tipo ?? null);
  const [lleva, setLleva] = useState<number | null>(inicial?.lleva ?? 2);
  const [paga, setPaga] = useState<number | null>(inicial?.paga ?? 1);
  const [filas, setFilas] = useState<Fila[]>(
    inicial?.escala?.map((f, k) => ({ clave: k + 1, cantidad: f.cantidad, precio: f.precio })) ?? [{ clave: 1, cantidad: null, precio: null }],
  );
  const [activa, setActiva] = useState(inicial?.activa ?? true);
  const [error, setError] = useState<string | null>(null);
  const [confirmarQuitar, setConfirmarQuitar] = useState(false);
  const precio = producto.precio;

  // ---------- Errores por campo ----------
  const errorLleva = lleva !== null && !enRango(lleva, LLEVA_MIN, LLEVA_MAX) ? `Entre ${LLEVA_MIN} y ${LLEVA_MAX}.` : null;
  const errorPaga = paga !== null && enRango(lleva, LLEVA_MIN, LLEVA_MAX) && !enRango(paga, 1, lleva - 1) ? `Entre 1 y ${lleva - 1}.` : null;
  const erroresFila = filas.map((f, k) => {
    const cantidad =
      f.cantidad === null
        ? null
        : !enRango(f.cantidad, CANTIDAD_ESCALA_MIN, CANTIDAD_ESCALA_MAX)
          ? `Entre ${CANTIDAD_ESCALA_MIN} y ${CANTIDAD_ESCALA_MAX}.`
          : filas.some((o, j) => j < k && o.cantidad === f.cantidad)
            ? 'Esa cantidad ya está en otra fila.'
            : null;
    const tope = f.cantidad !== null ? f.cantidad * precio : null;
    const precioFila =
      f.precio !== null && tope !== null && enRango(f.cantidad, CANTIDAD_ESCALA_MIN, CANTIDAD_ESCALA_MAX) && !(f.precio > 0 && f.precio < tope)
        ? `Debe costar menos de ${formatoCOP(tope)}: máximo ${formatoCOP(tope - 1)}.`
        : null;
    return { cantidad, precio: precioFila };
  });

  // ---------- Promoción armada (null si está incompleta o no es válida) ----------
  const promo: Promocion | null = (() => {
    if (tipo === 'lleva_paga') {
      const p: Promocion = { tipo, lleva, paga, escala: null, activa };
      return lleva !== null && paga !== null && esPromocionValida(precio, p) ? p : null;
    }
    if (tipo === 'escala') {
      if (filas.some((f) => f.cantidad === null || f.precio === null)) return null;
      const p: Promocion = { tipo, lleva: null, paga: null, escala: filas.map((f) => ({ cantidad: f.cantidad!, precio: f.precio! })), activa };
      return esPromocionValida(precio, p) ? p : null;
    }
    return null;
  })();

  const guardar = useMutation({
    mutationFn: (p: Promocion) =>
      apiProductos.guardarPromocion(
        cliente,
        producto.id,
        p.tipo === 'lleva_paga' ? { tipo: 'lleva_paga', lleva: p.lleva!, paga: p.paga!, activa: p.activa } : { tipo: 'escala', escala: p.escala!, activa: p.activa },
      ),
    onSuccess: () => {
      setError(null);
      mostrar('exito', 'Promoción guardada.');
      void qc.invalidateQueries({ queryKey: claves.todos });
      // Igual que al guardar los datos: se vuelve a la lista de productos.
      navegar('/admin/productos');
    },
    onError: (e) => setError(mensajeDeError(e)),
  });

  const quitar = useMutation({
    mutationFn: () => apiProductos.quitarPromocion(cliente, producto.id),
    onSuccess: () => {
      setConfirmarQuitar(false);
      mostrar('exito', 'Promoción quitada.');
      void qc.invalidateQueries({ queryKey: claves.todos });
      navegar('/admin/productos');
    },
    onError: (e) => {
      setConfirmarQuitar(false);
      setError(mensajeDeError(e));
    },
  });

  const cambiarFila = (clave: number, cambios: Partial<Fila>) => setFilas((fs) => fs.map((f) => (f.clave === clave ? { ...f, ...cambios } : f)));
  const botonTipo = (valor: TipoPromocion, texto: string) => (
    <Boton variante={tipo === valor ? 'primario' : 'secundario'} aria-pressed={tipo === valor} onClick={() => setTipo(valor)}>
      {texto}
    </Boton>
  );

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-linea bg-superficie p-4">
      {error && (
        <p role="alert" className="rounded-md border border-peligro/40 bg-peligro-suave px-4 py-3 font-medium text-peligro">
          {error}
        </p>
      )}
      {tipo === null && <p className="text-texto-suave">Este producto no tiene promoción.</p>}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Tipo de promoción">
        {botonTipo('lleva_paga', 'Lleva N, paga M')}
        {botonTipo('escala', 'Precio por cantidad')}
      </div>

      {tipo === 'lleva_paga' && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Atajos">
            {ATAJOS.map((a) => (
              <Boton
                key={a.texto}
                variante="secundario"
                aria-pressed={lleva === a.lleva && paga === a.paga}
                onClick={() => {
                  setLleva(a.lleva);
                  setPaga(a.paga);
                }}
              >
                {a.texto}
              </Boton>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <CampoMonto etiqueta="Lleva" valor={lleva} alCambiar={setLleva} error={errorLleva} />
            <CampoMonto etiqueta="Paga" valor={paga} alCambiar={setPaga} error={errorPaga} />
          </div>
          {lleva !== null && paga !== null && !errorLleva && !errorPaga && (
            <p className="text-sm text-texto-suave">
              Al llevar {lleva} se cobran {paga} a {formatoCOP(precio)}: {formatoCOP(paga * precio)} por las {lleva}.
            </p>
          )}
        </div>
      )}

      {tipo === 'escala' && (
        <div className="flex flex-col gap-3">
          <p className="cifra text-sm text-texto-suave">1 unidad · {formatoCOP(precio)} (precio del producto)</p>
          {/* Un solo encabezado visible; cada campo conserva su nombre completo para lectores de pantalla.
              La misma grilla en encabezado y filas mantiene las columnas alineadas en celular y escritorio. */}
          <div data-testid="encabezado-escala" aria-hidden="true" className={`${GRILLA_ESCALA} text-sm font-medium text-texto-suave`}>
            <span>Cantidad</span>
            <span>Precio total</span>
          </div>
          {filas.map((f, k) => {
            const e = erroresFila[k]!;
            const porUnidad = f.cantidad !== null && f.precio !== null && !e.cantidad && !e.precio ? Math.round(f.precio / f.cantidad) : null;
            return (
              <div key={f.clave} className={`${GRILLA_ESCALA} items-start`}>
                <CampoMonto
                  etiqueta={`Cantidad de la fila ${k + 1}`}
                  etiquetaOculta
                  valor={f.cantidad}
                  alCambiar={(cantidad) => cambiarFila(f.clave, { cantidad })}
                  error={e.cantidad}
                />
                <CampoMonto
                  etiqueta={`Precio total de la fila ${k + 1}`}
                  etiquetaOculta
                  valor={f.precio}
                  alCambiar={(p) => cambiarFila(f.clave, { precio: p })}
                  error={e.precio}
                  ayuda={porUnidad !== null ? <span data-testid={`por-unidad-${k + 1}`} className="cifra">{formatoCOP(porUnidad)} c/u</span> : undefined}
                />
                <Boton
                  variante="fantasma"
                  className="size-11 px-0!"
                  aria-label={`Quitar fila ${k + 1}`}
                  disabled={filas.length === 1}
                  onClick={() => setFilas((fs) => fs.filter((x) => x.clave !== f.clave))}
                >
                  ✕
                </Boton>
              </div>
            );
          })}
          <Boton
            variante="secundario"
            className="self-start"
            disabled={filas.length >= MAX_FILAS_ESCALA}
            onClick={() => setFilas((fs) => [...fs, { clave: siguiente.current++, cantidad: null, precio: null }])}
          >
            Agregar fila
          </Boton>
        </div>
      )}

      {tipo !== null && (
        <>
          <label className="flex min-h-11 items-center gap-3 font-medium">
            <button
              type="button"
              role="switch"
              aria-checked={activa}
              aria-labelledby={idActiva}
              onClick={() => setActiva((a) => !a)}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                activa ? 'border-marca-oscura bg-marca' : 'border-linea bg-superficie-3'
              }`}
            >
              <span className={`inline-block size-5 rounded-full bg-white shadow transition-transform ${activa ? 'translate-x-6' : 'translate-x-1'}`} />
            </button>
            <span id={idActiva}>Promoción activa</span>
          </label>

          {promo ? (
            <VistaPrevia precio={precio} promo={{ ...promo, activa: true }} />
          ) : (
            <p className="text-sm text-texto-tenue">Completa la promoción para ver la vista previa.</p>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            {inicial && (
              <Boton variante="fantasma" onClick={() => setConfirmarQuitar(true)}>
                Quitar promoción
              </Boton>
            )}
            <Boton disabled={!promo} cargando={guardar.isPending} onClick={() => promo && guardar.mutate(promo)}>
              Guardar promoción
            </Boton>
          </div>
        </>
      )}

      <Confirmar
        abierto={confirmarQuitar}
        titulo="Quitar promoción"
        textoConfirmar="Quitar"
        peligro
        cargando={quitar.isPending}
        alCancelar={() => setConfirmarQuitar(false)}
        alConfirmar={() => quitar.mutate()}
      >
        «{producto.nombre}» volverá a cobrarse a precio normal. ¿Quieres quitar la promoción?
      </Confirmar>
    </div>
  );
}

/** PROMO-02.3: lo que se cobraría por 1 a 6 unidades con la promoción activa. */
function VistaPrevia({ precio, promo }: { precio: number; promo: Promocion }) {
  return (
    <div className="overflow-x-auto">
      <table aria-label="Vista previa" className="w-full text-left text-sm">
        <thead className="text-texto-suave">
          <tr>
            <th className="py-1 pr-3 font-medium">Unidades</th>
            <th className="py-1 pr-3 font-medium">Total</th>
            <th className="py-1 pr-3 font-medium">Ahorro</th>
            <th className="py-1 font-medium">Cómo</th>
          </tr>
        </thead>
        <tbody className="cifra divide-y divide-linea">
          {UNIDADES_VISTA_PREVIA.map((n) => {
            const r = precioConPromocion(precio, promo, n);
            const ahorro = n * precio - r.total;
            return (
              <tr key={n}>
                <td className="py-1.5 pr-3">{n}</td>
                <td className="py-1.5 pr-3 font-medium">{formatoCOP(r.total)}</td>
                <td className="py-1.5 pr-3 text-marca-oscura">{ahorro > 0 ? `Ahorra ${formatoCOP(ahorro)}` : '—'}</td>
                <td className="py-1.5 text-texto-suave">{describirArmado(promo, r.armado)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
