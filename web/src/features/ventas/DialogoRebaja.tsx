import { useState } from 'react';
import { formatoCOP } from '@caja/shared/cop';
import {
  AUMENTO_MAXIMO_PCT,
  REBAJA_MAXIMA_PCT,
  esPrecioEspecialValido,
  porcentajeAumento,
  porcentajeRebaja,
  precioMaximoAumento,
  precioMinimoRebaja,
} from '@caja/shared/rebajas';
import { Boton } from '../../components/Boton';
import { CampoMonto } from '../../components/CampoMonto';
import { Modal } from '../../components/Modal';
import { useEsEscritorio } from '../../lib/medios';
import type { ProductoParaCarrito } from './carrito';

const pct = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });
const ID_FORM = 'form-rebaja';

interface Props {
  producto: ProductoParaCarrito | null;
  alAgregar: (rebaja: number) => void;
  alCerrar: () => void;
  /** Con el ajuste prendido también se puede subir el precio, hasta el doble (VENTA-09.4). */
  permitirAumento?: boolean;
}

/**
 * Pide el precio de rebaja de una unidad (VENTA-08.2, VENTA-08.5) o, con el aumento permitido,
 * el precio a cobrar, menor o mayor que el establecido (VENTA-09.4).
 * Muestra el rango permitido y solo deja agregar un precio dentro de él.
 */
export function DialogoRebaja({ producto, ...resto }: Props) {
  // La key reinicia el valor al abrirlo para otro producto.
  return producto ? <Contenido key={producto.id} producto={producto} {...resto} /> : null;
}

function Contenido({ producto, alAgregar, alCerrar, permitirAumento = false }: Props & { producto: ProductoParaCarrito }) {
  const esEscritorio = useEsEscritorio();
  const [rebaja, setRebaja] = useState<number | null>(null);
  const minimo = precioMinimoRebaja(producto.precio);
  const maximo = permitirAumento ? precioMaximoAumento(producto.precio) : producto.precio - 1;
  const admite = permitirAumento || minimo <= maximo;
  const ok = rebaja !== null && esPrecioEspecialValido(producto.precio, rebaja, permitirAumento);
  const etiqueta = permitirAumento ? 'Precio a cobrar' : 'Precio de rebaja';
  const ayuda = permitirAumento
    ? `Entre ${formatoCOP(minimo)} y ${formatoCOP(maximo)} · rebaja máxima ${REBAJA_MAXIMA_PCT} % · aumento máximo ${AUMENTO_MAXIMO_PCT} %`
    : `Entre ${formatoCOP(minimo)} y ${formatoCOP(maximo)} · rebaja máxima ${REBAJA_MAXIMA_PCT} %`;

  return (
    <Modal
      abierto
      titulo={permitirAumento ? 'Cambiar precio' : 'Rebaja'}
      variante={esEscritorio ? 'centro' : 'hoja'}
      alCerrar={alCerrar}
      pie={
        <>
          <Boton variante="secundario" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" form={ID_FORM} disabled={!ok}>
            Agregar
          </Boton>
        </>
      }
    >
      <form
        id={ID_FORM}
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) alAgregar(rebaja);
        }}
      >
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-medium">{producto.nombre}</p>
          <p className="text-sm text-texto-suave">
            Precio establecido{' '}
            <span data-testid="precio-establecido" className="cifra text-base text-texto">
              {formatoCOP(producto.precio)}
            </span>
          </p>
        </div>
        {admite ? (
          <>
            <CampoMonto
              etiqueta={etiqueta}
              valor={rebaja}
              alCambiar={setRebaja}
              data-autofocus=""
              error={rebaja !== null && !ok ? 'Fuera del rango permitido.' : null}
              ayuda={ayuda}
            />
            <p data-testid="rebaja-calculada" aria-live="polite" className="cifra min-h-6 text-sm text-marca-oscura">
              {ok &&
                (rebaja > producto.precio
                  ? `Aumento de ${formatoCOP(rebaja - producto.precio)} (${pct.format(porcentajeAumento(producto.precio, rebaja))} %)`
                  : `Rebaja de ${formatoCOP(producto.precio - rebaja)} (${pct.format(porcentajeRebaja(producto.precio, rebaja))} %)`)}
            </p>
          </>
        ) : (
          <p className="text-texto-suave">Este producto no admite rebaja.</p>
        )}
      </form>
    </Modal>
  );
}
