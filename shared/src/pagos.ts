/** Lógica pura de pagos: la usan la pantalla de cobro y la API (VENTA-02, VENTA-03). */

export const METODOS_PAGO = ['efectivo', 'transferencia', 'datafono'] as const;
export type MetodoPago = (typeof METODOS_PAGO)[number];

export const SUBTIPOS_TRANSFERENCIA = ['nequi', 'daviplata', 'bancolombia', 'otro'] as const;
export type SubtipoTransferencia = (typeof SUBTIPOS_TRANSFERENCIA)[number];

export const MAX_PAGOS = 4;
export const MAX_REFERENCIA = 50;

export interface PagoBorrador {
  metodo: MetodoPago;
  subtipo?: SubtipoTransferencia | null;
  monto: number;
  referencia?: string | null;
}

export type ErrorPago =
  | { codigo: 'SIN_PAGOS' }
  | { codigo: 'DEMASIADOS_PAGOS' }
  | { codigo: 'NO_CUADRA' }
  | { codigo: 'MONTO_INVALIDO'; indice: number }
  | { codigo: 'SUBTIPO_REQUERIDO'; indice: number }
  | { codigo: 'SUBTIPO_NO_APLICA'; indice: number }
  | { codigo: 'PAGO_DUPLICADO'; indice: number }
  | { codigo: 'REFERENCIA_LARGA'; indice: number };

export interface ResultadoPagos {
  ok: boolean;
  suma: number;
  falta: number;
  sobra: number;
  errores: ErrorPago[];
}

const esEnteroNoNegativo = (n: number) => Number.isSafeInteger(n) && n >= 0;

/** Cambio a entregar sobre la porción en efectivo. null si lo recibido no alcanza o los valores no son válidos. */
export function calcularCambio(porcionEfectivo: number, recibido: number): number | null {
  if (!esEnteroNoNegativo(porcionEfectivo) || !esEnteroNoNegativo(recibido)) return null;
  return recibido >= porcionEfectivo ? recibido - porcionEfectivo : null;
}

export function sumaPagos(pagos: readonly PagoBorrador[]): number {
  return pagos.reduce((acc, p) => acc + p.monto, 0);
}

/** Lo que falta por pagar; negativo si los pagos superan el total. */
export function saldoPendiente(total: number, pagos: readonly PagoBorrador[]): number {
  return total - sumaPagos(pagos);
}

export function porcionEfectivo(pagos: readonly PagoBorrador[]): number {
  return sumaPagos(pagos.filter((p) => p.metodo === 'efectivo'));
}

const claveMetodo = (p: PagoBorrador) => `${p.metodo}:${p.subtipo ?? ''}`;

export function validarPagos(total: number, pagos: readonly PagoBorrador[]): ResultadoPagos {
  const errores: ErrorPago[] = [];
  if (pagos.length === 0) errores.push({ codigo: 'SIN_PAGOS' });
  if (pagos.length > MAX_PAGOS) errores.push({ codigo: 'DEMASIADOS_PAGOS' });

  const vistos = new Set<string>();
  pagos.forEach((p, indice) => {
    if (!Number.isSafeInteger(p.monto) || p.monto <= 0) errores.push({ codigo: 'MONTO_INVALIDO', indice });
    if (p.metodo === 'transferencia' && !p.subtipo) errores.push({ codigo: 'SUBTIPO_REQUERIDO', indice });
    if (p.metodo !== 'transferencia' && p.subtipo) errores.push({ codigo: 'SUBTIPO_NO_APLICA', indice });
    if ((p.referencia ?? '').length > MAX_REFERENCIA) errores.push({ codigo: 'REFERENCIA_LARGA', indice });
    const clave = claveMetodo(p);
    if (vistos.has(clave)) errores.push({ codigo: 'PAGO_DUPLICADO', indice });
    vistos.add(clave);
  });

  const suma = sumaPagos(pagos);
  const saldo = total - suma;
  if (pagos.length > 0 && saldo !== 0) errores.push({ codigo: 'NO_CUADRA' });

  return {
    ok: errores.length === 0,
    suma,
    falta: Math.max(saldo, 0),
    sobra: Math.max(-saldo, 0),
    errores,
  };
}
