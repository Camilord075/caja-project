import { describe, expect, it } from 'vitest';
import { calcularCambio, porcionEfectivo, saldoPendiente, validarPagos, type PagoBorrador } from './pagos';

describe('calcularCambio', () => {
  it('pago exacto: cambio 0', () => {
    expect(calcularCambio(10000, 10000)).toBe(0);
  });
  it('devuelve la diferencia cuando reciben más', () => {
    expect(calcularCambio(10000, 20000)).toBe(10000);
    expect(calcularCambio(3500, 5000)).toBe(1500);
  });
  it('recibido insuficiente → null', () => {
    expect(calcularCambio(10000, 9000)).toBeNull();
  });
  it('valores inválidos → null', () => {
    expect(calcularCambio(-1, 100)).toBeNull();
    expect(calcularCambio(100, 100.5)).toBeNull();
  });
});

describe('saldoPendiente y porcionEfectivo', () => {
  const pagos: PagoBorrador[] = [
    { metodo: 'efectivo', monto: 5000 },
    { metodo: 'datafono', monto: 10000 },
  ];
  it('calcula lo que falta por pagar (negativo si sobra)', () => {
    expect(saldoPendiente(15000, pagos)).toBe(0);
    expect(saldoPendiente(20000, pagos)).toBe(5000);
    expect(saldoPendiente(12000, pagos)).toBe(-3000);
    expect(saldoPendiente(8000, [])).toBe(8000);
  });
  it('suma solo la porción en efectivo', () => {
    expect(porcionEfectivo(pagos)).toBe(5000);
  });
});

describe('validarPagos', () => {
  it('un pago en efectivo por el total cuadra', () => {
    const r = validarPagos(10000, [{ metodo: 'efectivo', monto: 10000 }]);
    expect(r).toMatchObject({ ok: true, suma: 10000, falta: 0, sobra: 0, errores: [] });
  });

  it('mixto efectivo + Nequi cuadra', () => {
    const r = validarPagos(15000, [
      { metodo: 'efectivo', monto: 5000 },
      { metodo: 'transferencia', subtipo: 'nequi', monto: 10000, referencia: 'M123' },
    ]);
    expect(r.ok).toBe(true);
  });

  it('informa cuánto falta', () => {
    const r = validarPagos(15000, [{ metodo: 'efectivo', monto: 5000 }]);
    expect(r).toMatchObject({ ok: false, falta: 10000, sobra: 0 });
    expect(r.errores).toContainEqual({ codigo: 'NO_CUADRA' });
  });

  it('informa cuánto sobra', () => {
    const r = validarPagos(10000, [{ metodo: 'datafono', monto: 12000 }]);
    expect(r).toMatchObject({ ok: false, falta: 0, sobra: 2000 });
  });

  it('sin pagos no es válido', () => {
    expect(validarPagos(1000, []).errores).toContainEqual({ codigo: 'SIN_PAGOS' });
  });

  it('rechaza montos 0, negativos o no enteros', () => {
    const r = validarPagos(1000, [
      { metodo: 'efectivo', monto: 0 },
      { metodo: 'datafono', monto: 1000.5 },
    ]);
    expect(r.ok).toBe(false);
    expect(r.errores).toContainEqual({ codigo: 'MONTO_INVALIDO', indice: 0 });
    expect(r.errores).toContainEqual({ codigo: 'MONTO_INVALIDO', indice: 1 });
  });

  it('la transferencia exige subtipo y los demás métodos no lo llevan', () => {
    const r = validarPagos(2000, [
      { metodo: 'transferencia', monto: 1000 },
      { metodo: 'efectivo', subtipo: 'nequi', monto: 1000 },
    ]);
    expect(r.errores).toContainEqual({ codigo: 'SUBTIPO_REQUERIDO', indice: 0 });
    expect(r.errores).toContainEqual({ codigo: 'SUBTIPO_NO_APLICA', indice: 1 });
  });

  it('no permite repetir método/subtipo', () => {
    const r = validarPagos(2000, [
      { metodo: 'efectivo', monto: 1000 },
      { metodo: 'efectivo', monto: 1000 },
    ]);
    expect(r.errores).toContainEqual({ codigo: 'PAGO_DUPLICADO', indice: 1 });
  });

  it('sí permite dos transferencias con subtipos distintos', () => {
    const r = validarPagos(2000, [
      { metodo: 'transferencia', subtipo: 'nequi', monto: 1000 },
      { metodo: 'transferencia', subtipo: 'daviplata', monto: 1000 },
    ]);
    expect(r.ok).toBe(true);
  });

  it('limita la referencia a 50 caracteres', () => {
    const r = validarPagos(1000, [{ metodo: 'datafono', monto: 1000, referencia: 'x'.repeat(51) }]);
    expect(r.errores).toContainEqual({ codigo: 'REFERENCIA_LARGA', indice: 0 });
  });

  it('permite máximo 4 pagos', () => {
    const r = validarPagos(5000, [
      { metodo: 'efectivo', monto: 1000 },
      { metodo: 'datafono', monto: 1000 },
      { metodo: 'transferencia', subtipo: 'nequi', monto: 1000 },
      { metodo: 'transferencia', subtipo: 'daviplata', monto: 1000 },
      { metodo: 'transferencia', subtipo: 'otro', monto: 1000 },
    ]);
    expect(r.errores).toContainEqual({ codigo: 'DEMASIADOS_PAGOS' });
  });
});
