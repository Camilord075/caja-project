import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  codigoDeZod,
  erroresDeCampos,
  esquemaAbrirTurno,
  esquemaActualizarProducto,
  esquemaAjuste,
  esquemaEntrada,
  esquemaActualizarUsuario,
  esquemaCambiarClave,
  esquemaCerrarTurno,
  esquemaCrearUsuario,
  esquemaLogin,
  esquemaMarcarLeidas,
  esquemaQuitarSuscripcion,
  esquemaSuscripcionPush,
  esquemaMotivo,
  esquemaMovimiento,
  esquemaPagina,
  esquemaProducto,
  esquemaPromocion,
  esquemaRango,
  esquemaAjustes,
  esquemaRegistrarVenta,
  esquemaResolverAnulacion,
  esquemaRestablecerClave,
  esquemaRevisarMovimiento,
} from './esquemas';

const U1 = '7f8c2a4e-1b3d-4c5e-9f60-1a2b3c4d5e6f';
const U2 = '0d9e8f7a-6b5c-4d3e-8f21-0a1b2c3d4e5f';

/** Devuelve el código del primer error, o 'OK' si el dato es válido. */
function codigo(esquema: z.ZodType, dato: unknown): string {
  const r = esquema.safeParse(dato);
  return r.success ? 'OK' : codigoDeZod(r.error);
}

describe('login y claves', () => {
  it('login', () => {
    expect(codigo(esquemaLogin, { usuario: ' maria ', clave: 'x' })).toBe('OK');
    expect(codigo(esquemaLogin, { usuario: '  ', clave: 'x' })).toBe('CAMPO_REQUERIDO');
    expect(codigo(esquemaLogin, { usuario: 'maria' })).toBe('CAMPO_REQUERIDO');
  });
  it('cambiar clave', () => {
    expect(codigo(esquemaCambiarClave, { actual: 'temporal1', nueva: 'nuevaClave1' })).toBe('OK');
    expect(codigo(esquemaCambiarClave, { actual: 'temporal1', nueva: 'corta' })).toBe('CLAVE_CORTA');
    expect(codigo(esquemaCambiarClave, { actual: 'temporal1', nueva: 'temporal1' })).toBe('CLAVE_IGUAL');
  });
  it('restablecer clave', () => {
    expect(codigo(esquemaRestablecerClave, { clave: '12345678' })).toBe('OK');
    expect(codigo(esquemaRestablecerClave, { clave: '1234567' })).toBe('CLAVE_CORTA');
  });
});

describe('turnos', () => {
  it('base y contado: enteros ≥ 0', () => {
    expect(codigo(esquemaAbrirTurno, { base: 0 })).toBe('OK');
    expect(codigo(esquemaAbrirTurno, { base: 50000 })).toBe('OK');
    expect(codigo(esquemaAbrirTurno, { base: -1 })).toBe('MONTO_INVALIDO');
    expect(codigo(esquemaAbrirTurno, { base: 10.5 })).toBe('MONTO_INVALIDO');
    expect(codigo(esquemaAbrirTurno, { base: '100' })).toBe('MONTO_INVALIDO');
    expect(codigo(esquemaCerrarTurno, { contado: 62000 })).toBe('OK');
    expect(codigo(esquemaCerrarTurno, {})).toBe('MONTO_INVALIDO');
  });
});

describe('registrar venta', () => {
  const base = {
    clave: U1,
    items: [{ producto_id: U2, cantidad: 2, precio: 3500 }],
    pagos: [{ metodo: 'efectivo', monto: 7000 }],
  };
  it('venta válida, también mixta', () => {
    expect(codigo(esquemaRegistrarVenta, base)).toBe('OK');
    expect(
      codigo(esquemaRegistrarVenta, {
        ...base,
        pagos: [
          { metodo: 'efectivo', monto: 2000 },
          { metodo: 'transferencia', subtipo: 'nequi', monto: 5000, referencia: 'M1' },
        ],
      }),
    ).toBe('OK');
  });
  it('rechaza carrito vacío, cantidades fuera de rango y productos repetidos', () => {
    expect(codigo(esquemaRegistrarVenta, { ...base, items: [] })).toBe('ITEMS_INVALIDOS');
    expect(codigo(esquemaRegistrarVenta, { ...base, items: [{ producto_id: U2, cantidad: 0, precio: 1 }] })).toBe('ITEMS_INVALIDOS');
    expect(codigo(esquemaRegistrarVenta, { ...base, items: [{ producto_id: U2, cantidad: 1000, precio: 1 }] })).toBe('ITEMS_INVALIDOS');
    expect(codigo(esquemaRegistrarVenta, { ...base, items: [base.items[0], base.items[0]] })).toBe('ITEMS_INVALIDOS');
  });
  it('acepta rebajas por línea y el mismo producto con precios distintos (VENTA-08.4)', () => {
    const items = [
      { producto_id: U2, cantidad: 2, precio: 5000 },
      { producto_id: U2, cantidad: 1, precio: 5000, rebaja: 4000 },
      { producto_id: U2, cantidad: 1, precio: 5000, rebaja: 3000 },
      { producto_id: U2, cantidad: 1, precio: 5000, rebaja: null },
    ];
    expect(codigo(esquemaRegistrarVenta, { ...base, items: items.slice(0, 3) })).toBe('OK');
    expect(codigo(esquemaRegistrarVenta, { ...base, items: [items[3]] })).toBe('OK');
  });
  it('rechaza rebajas fuera de rango con REBAJA_INVALIDA (VENTA-08.5)', () => {
    const conRebaja = (rebaja: unknown) => ({ ...base, items: [{ producto_id: U2, cantidad: 1, precio: 5000, rebaja }] });
    expect(codigo(esquemaRegistrarVenta, conRebaja(2999))).toBe('REBAJA_INVALIDA');
    expect(codigo(esquemaRegistrarVenta, conRebaja(5000))).toBe('REBAJA_INVALIDA');
    expect(codigo(esquemaRegistrarVenta, conRebaja(10001))).toBe('REBAJA_INVALIDA');
    expect(codigo(esquemaRegistrarVenta, conRebaja(0))).toBe('REBAJA_INVALIDA');
    expect(codigo(esquemaRegistrarVenta, conRebaja(3500.5))).toBe('REBAJA_INVALIDA');
    expect(codigo(esquemaRegistrarVenta, conRebaja('4000'))).toBe('REBAJA_INVALIDA');
    expect(codigo(esquemaRegistrarVenta, conRebaja(3000))).toBe('OK');
  });
  it('deja pasar precios mayores hasta el doble; el ajuste lo decide la base (VENTA-09.5)', () => {
    const con = (rebaja: number) => ({ ...base, items: [{ producto_id: U2, cantidad: 1, precio: 5000, rebaja }] });
    expect(codigo(esquemaRegistrarVenta, con(6000))).toBe('OK');
    expect(codigo(esquemaRegistrarVenta, con(10000))).toBe('OK');
  });
  it('rechaza dos líneas con el mismo producto y el mismo precio cobrado', () => {
    const r = { producto_id: U2, cantidad: 1, precio: 5000, rebaja: 4000 };
    expect(codigo(esquemaRegistrarVenta, { ...base, items: [r, { ...r, cantidad: 2 }] })).toBe('ITEMS_INVALIDOS');
    const f = { producto_id: U2, cantidad: 1, precio: 5000 };
    expect(codigo(esquemaRegistrarVenta, { ...base, items: [f, { ...f, rebaja: null }] })).toBe('ITEMS_INVALIDOS');
  });
  it('rechaza pagos inválidos o duplicados', () => {
    expect(codigo(esquemaRegistrarVenta, { ...base, pagos: [] })).toBe('PAGO_INVALIDO');
    expect(codigo(esquemaRegistrarVenta, { ...base, pagos: [{ metodo: 'transferencia', monto: 7000 }] })).toBe('PAGO_INVALIDO');
    expect(codigo(esquemaRegistrarVenta, { ...base, pagos: [{ metodo: 'cheque', monto: 7000 }] })).toBe('PAGO_INVALIDO');
    expect(
      codigo(esquemaRegistrarVenta, {
        ...base,
        pagos: [
          { metodo: 'efectivo', monto: 3500 },
          { metodo: 'efectivo', monto: 3500 },
        ],
      }),
    ).toBe('PAGO_DUPLICADO');
  });
  it('exige una clave de idempotencia UUID', () => {
    expect(codigo(esquemaRegistrarVenta, { ...base, clave: 'abc' })).toBe('DATOS_INVALIDOS');
  });
});

describe('anulaciones y revisiones', () => {
  it('motivo de 3 a 200 caracteres', () => {
    expect(codigo(esquemaMotivo, { motivo: 'Cliente desistió' })).toBe('OK');
    expect(codigo(esquemaMotivo, { motivo: ' a ' })).toBe('MOTIVO_REQUERIDO');
    expect(codigo(esquemaMotivo, { motivo: 'x'.repeat(201) })).toBe('MOTIVO_REQUERIDO');
  });
  it('rechazar exige motivo; aprobar no', () => {
    expect(codigo(esquemaResolverAnulacion, { aprobar: true })).toBe('OK');
    expect(codigo(esquemaResolverAnulacion, { aprobar: false })).toBe('MOTIVO_REQUERIDO');
    expect(codigo(esquemaResolverAnulacion, { aprobar: false, motivo_rechazo: 'No aplica' })).toBe('OK');
    expect(codigo(esquemaRevisarMovimiento, { aprobar: false })).toBe('MOTIVO_REQUERIDO');
    expect(codigo(esquemaRevisarMovimiento, { aprobar: true })).toBe('OK');
  });
});

describe('movimientos', () => {
  const base = { tipo: 'egreso', concepto: 'Compra de hielo', monto: 3000, metodo: 'efectivo' };
  it('egreso válido, con y sin recibo', () => {
    expect(codigo(esquemaMovimiento, base)).toBe('OK');
    expect(codigo(esquemaMovimiento, { ...base, soporte_path: `${U1}/${U2}.webp` })).toBe('OK');
  });
  it('rechaza concepto corto, monto 0 y ruta de recibo extraña', () => {
    expect(codigo(esquemaMovimiento, { ...base, concepto: 'ab' })).toBe('CONCEPTO_INVALIDO');
    expect(codigo(esquemaMovimiento, { ...base, monto: 0 })).toBe('MONTO_INVALIDO');
    expect(codigo(esquemaMovimiento, { ...base, soporte_path: '../otro/archivo.webp' })).toBe('SOPORTE_INVALIDO');
  });
});

describe('productos', () => {
  it('producto válido con activo por defecto', () => {
    const r = esquemaProducto.parse({ nombre: ' Empanada ', categoria: 'Comida', precio: 3500 });
    expect(r).toEqual({ nombre: 'Empanada', categoria: 'Comida', precio: 3500, activo: true });
  });
  it('rechaza precio 0, decimal y nombre vacío', () => {
    expect(codigo(esquemaProducto, { nombre: 'A', categoria: 'B', precio: 0 })).toBe('PRECIO_INVALIDO');
    expect(codigo(esquemaProducto, { nombre: 'A', categoria: 'B', precio: 1.5 })).toBe('PRECIO_INVALIDO');
    expect(codigo(esquemaProducto, { nombre: ' ', categoria: 'B', precio: 10 })).toBe('NOMBRE_INVALIDO');
  });
  it('actualización parcial requiere al menos un campo', () => {
    expect(codigo(esquemaActualizarProducto, { precio: 4000 })).toBe('OK');
    expect(codigo(esquemaActualizarProducto, {})).toBe('DATOS_INVALIDOS');
  });
  it('existencias iniciales opcionales de 0 a 99.999 al crear (INV-01.2)', () => {
    const base = { nombre: 'A', categoria: 'B', precio: 10 };
    expect(esquemaProducto.parse({ ...base, existencias_iniciales: 5 }).existencias_iniciales).toBe(5);
    expect(codigo(esquemaProducto, { ...base, existencias_iniciales: 0 })).toBe('OK');
    expect(codigo(esquemaProducto, { ...base, existencias_iniciales: 100_000 })).toBe('CANTIDAD_INVALIDA');
    expect(codigo(esquemaProducto, { ...base, existencias_iniciales: -1 })).toBe('CANTIDAD_INVALIDA');
    expect(codigo(esquemaProducto, { ...base, existencias_iniciales: 1.5 })).toBe('CANTIDAD_INVALIDA');
  });
  it('las existencias no se escriben con el producto (INV-01.3)', () => {
    expect(esquemaProducto.parse({ nombre: 'A', categoria: 'B', precio: 10, existencias: 50 })).not.toHaveProperty('existencias');
    expect(codigo(esquemaActualizarProducto, { existencias: 50 })).toBe('DATOS_INVALIDOS');
    expect(codigo(esquemaActualizarProducto, { existencias_iniciales: 5 })).toBe('DATOS_INVALIDOS');
  });
});

describe('inventario', () => {
  it('entrada de 1 a 99.999 con nota opcional (INV-02.1)', () => {
    expect(esquemaEntrada.parse({ producto_id: U1, cantidad: 10, nota: ' Compra ' })).toEqual({ producto_id: U1, cantidad: 10, nota: 'Compra' });
    expect(codigo(esquemaEntrada, { producto_id: U1, cantidad: 99_999 })).toBe('OK');
    expect(codigo(esquemaEntrada, { producto_id: U1, cantidad: 0 })).toBe('CANTIDAD_INVALIDA');
    expect(codigo(esquemaEntrada, { producto_id: U1, cantidad: 100_000 })).toBe('CANTIDAD_INVALIDA');
    expect(codigo(esquemaEntrada, { producto_id: U1, cantidad: 2.5 })).toBe('CANTIDAD_INVALIDA');
    expect(codigo(esquemaEntrada, { producto_id: U1, cantidad: 1, nota: 'x'.repeat(201) })).toBe('DATOS_INVALIDOS');
    expect(codigo(esquemaEntrada, { producto_id: 'no', cantidad: 1 })).toBe('DATOS_INVALIDOS');
  });
  it('nota vacía se descarta', () => {
    expect(esquemaEntrada.parse({ producto_id: U1, cantidad: 1, nota: '  ' }).nota).toBeUndefined();
  });
  it('ajuste con conteo de 0 a 99.999 y motivo obligatorio (INV-02.2)', () => {
    expect(codigo(esquemaAjuste, { producto_id: U1, conteo: 0, motivo: 'Conteo físico' })).toBe('OK');
    expect(codigo(esquemaAjuste, { producto_id: U1, conteo: -1, motivo: 'Conteo físico' })).toBe('CANTIDAD_INVALIDA');
    expect(codigo(esquemaAjuste, { producto_id: U1, conteo: 100_000, motivo: 'Conteo físico' })).toBe('CANTIDAD_INVALIDA');
    expect(codigo(esquemaAjuste, { producto_id: U1, conteo: 3 })).toBe('MOTIVO_REQUERIDO');
    expect(codigo(esquemaAjuste, { producto_id: U1, conteo: 3, motivo: 'no' })).toBe('MOTIVO_REQUERIDO');
  });
});

describe('usuarios', () => {
  it('normaliza el usuario y valida el formato', () => {
    const r = esquemaCrearUsuario.parse({ usuario: ' Maria ', nombre: 'María', rol: 'cajero', clave: 'temporal1' });
    expect(r.usuario).toBe('maria');
    expect(codigo(esquemaCrearUsuario, { usuario: 'ma ria', nombre: 'M', rol: 'cajero', clave: 'temporal1' })).toBe('USUARIO_INVALIDO');
    expect(codigo(esquemaCrearUsuario, { usuario: 'maria', nombre: 'M', rol: 'jefe', clave: 'temporal1' })).toBe('DATOS_INVALIDOS');
    expect(codigo(esquemaCrearUsuario, { usuario: 'maria', nombre: 'M', rol: 'cajero', clave: 'corta' })).toBe('CLAVE_CORTA');
  });
  it('actualizar: al menos un campo y sin campos extra (no se cambia el usuario)', () => {
    expect(codigo(esquemaActualizarUsuario, { activo: false })).toBe('OK');
    expect(codigo(esquemaActualizarUsuario, {})).toBe('DATOS_INVALIDOS');
    expect(codigo(esquemaActualizarUsuario, { usuario: 'otro' })).not.toBe('OK');
  });
});

describe('consultas', () => {
  it('rango de fechas válido de hasta 93 días', () => {
    expect(codigo(esquemaRango, { desde: '2026-12-01', hasta: '2026-12-01' })).toBe('OK');
    expect(codigo(esquemaRango, { desde: '2026-12-01', hasta: '2027-03-03' })).toBe('OK');
    expect(codigo(esquemaRango, { desde: '2026-12-01', hasta: '2027-03-04' })).toBe('RANGO_INVALIDO');
    expect(codigo(esquemaRango, { desde: '2026-12-02', hasta: '2026-12-01' })).toBe('RANGO_INVALIDO');
    expect(codigo(esquemaRango, { desde: '01/12/2026', hasta: '2026-12-01' })).toBe('RANGO_INVALIDO');
  });
  it('página: entero ≥ 1, por defecto 1', () => {
    expect(esquemaPagina.parse('3')).toBe(3);
    expect(esquemaPagina.parse(undefined)).toBe(1);
    expect(esquemaPagina.parse('-2')).toBe(1);
  });
});

describe('erroresDeCampos', () => {
  it('traduce cada campo a su mensaje en español', () => {
    const r = esquemaProducto.safeParse({ nombre: '', categoria: '', precio: 0 });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(erroresDeCampos(r.error)).toEqual({
        nombre: 'Escribe un nombre de 1 a 80 caracteres.',
        categoria: 'Escribe una categoría de 1 a 40 caracteres.',
        precio: 'El precio debe ser un número entero mayor que cero.',
      });
    }
  });
});

describe('promociones (PROMO-01, design.md §18.5)', () => {
  it('lleva N, paga M: N de 2 a 10 y M de 1 a N − 1', () => {
    expect(codigo(esquemaPromocion, { tipo: 'lleva_paga', lleva: 2, paga: 1, activa: true })).toBe('OK');
    expect(codigo(esquemaPromocion, { tipo: 'lleva_paga', lleva: 10, paga: 9, activa: false })).toBe('OK');
    expect(codigo(esquemaPromocion, { tipo: 'lleva_paga', lleva: 11, paga: 1, activa: true })).toBe('PROMOCION_INVALIDA');
    expect(codigo(esquemaPromocion, { tipo: 'lleva_paga', lleva: 2, paga: 2, activa: true })).toBe('PROMOCION_INVALIDA');
    expect(codigo(esquemaPromocion, { tipo: 'lleva_paga', lleva: 3, paga: 0, activa: true })).toBe('PROMOCION_INVALIDA');
  });

  it('lleva N, paga M se normaliza sin escala', () => {
    expect(esquemaPromocion.parse({ tipo: 'lleva_paga', lleva: 3, paga: 2, activa: true, escala: [{ cantidad: 2, precio: 1 }] })).toEqual({
      tipo: 'lleva_paga', lleva: 3, paga: 2, escala: null, activa: true,
    });
  });

  it('escala: 1 a 10 filas, cantidades 2 a 99 sin repetir, precios enteros positivos', () => {
    const escala = (filas: unknown) => codigo(esquemaPromocion, { tipo: 'escala', escala: filas, activa: true });
    expect(escala([{ cantidad: 2, precio: 28000 }, { cantidad: 3, precio: 38000 }])).toBe('OK');
    expect(escala([])).toBe('PROMOCION_INVALIDA');
    expect(escala([{ cantidad: 1, precio: 100 }])).toBe('PROMOCION_INVALIDA');
    expect(escala([{ cantidad: 100, precio: 100 }])).toBe('PROMOCION_INVALIDA');
    expect(escala([{ cantidad: 2, precio: 0 }])).toBe('PROMOCION_INVALIDA');
    expect(escala([{ cantidad: 2, precio: 10.5 }])).toBe('PROMOCION_INVALIDA');
    expect(escala([{ cantidad: 2, precio: 100 }, { cantidad: 2, precio: 90 }])).toBe('PROMOCION_INVALIDA');
    expect(escala(Array.from({ length: 11 }, (_, i) => ({ cantidad: i + 2, precio: 100 })))).toBe('PROMOCION_INVALIDA');
  });

  it('la escala se normaliza ordenada por cantidad y sin lleva ni paga', () => {
    expect(
      esquemaPromocion.parse({ tipo: 'escala', escala: [{ cantidad: 3, precio: 38000 }, { cantidad: 2, precio: 28000 }], activa: true, lleva: 2 }),
    ).toEqual({ tipo: 'escala', lleva: null, paga: null, escala: [{ cantidad: 2, precio: 28000 }, { cantidad: 3, precio: 38000 }], activa: true });
  });

  it('tipo desconocido o activa ausente', () => {
    expect(codigo(esquemaPromocion, { tipo: 'combo', activa: true })).toBe('PROMOCION_INVALIDA');
    expect(codigo(esquemaPromocion, { tipo: 'lleva_paga', lleva: 2, paga: 1 })).toBe('PROMOCION_INVALIDA');
  });

  it('cada ítem de la venta puede llevar el subtotal esperado (PROMO-03.5)', () => {
    const venta = (subtotal: unknown) => ({
      clave: U1, items: [{ producto_id: U2, cantidad: 2, precio: 15000, subtotal }], pagos: [{ metodo: 'efectivo', monto: 28000 }],
    });
    expect(codigo(esquemaRegistrarVenta, venta(28000))).toBe('OK');
    expect(codigo(esquemaRegistrarVenta, venta(undefined))).toBe('OK');
    expect(codigo(esquemaRegistrarVenta, venta(0))).toBe('MONTO_INVALIDO');
    expect(codigo(esquemaRegistrarVenta, venta(1.5))).toBe('MONTO_INVALIDO');
  });
});

describe('notificaciones (NOTIF, §19.5)', () => {
  const p256dh = 'B' + 'x'.repeat(86);
  const auth = 'a'.repeat(22);
  it('acepta la suscripción que serializa el navegador', () => {
    expect(codigo(esquemaSuscripcionPush, { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', expirationTime: null, keys: { p256dh, auth } })).toBe('OK');
  });
  it('rechaza endpoints sin https, muy largos y llaves inválidas', () => {
    expect(codigo(esquemaSuscripcionPush, { endpoint: 'http://push.test/a', keys: { p256dh, auth } })).toBe('DATOS_INVALIDOS');
    expect(codigo(esquemaSuscripcionPush, { endpoint: 'https://push.test/' + 'a'.repeat(1000), keys: { p256dh, auth } })).toBe('DATOS_INVALIDOS');
    expect(codigo(esquemaSuscripcionPush, { endpoint: 'https://push.test/a', keys: { p256dh: 'corta', auth } })).toBe('DATOS_INVALIDOS');
    expect(codigo(esquemaSuscripcionPush, { endpoint: 'https://push.test/a', keys: { p256dh, auth: 'a+b/'.repeat(5) } })).toBe('DATOS_INVALIDOS');
    expect(codigo(esquemaQuitarSuscripcion, { endpoint: 'javascript:alert(1)' })).toBe('DATOS_INVALIDOS');
  });
  it('marcar leídas: todas (sin ids) o de 1 a 50 ids', () => {
    expect(codigo(esquemaMarcarLeidas, {})).toBe('OK');
    expect(codigo(esquemaMarcarLeidas, { ids: [U1, U2] })).toBe('OK');
    expect(codigo(esquemaMarcarLeidas, { ids: [] })).toBe('DATOS_INVALIDOS');
    expect(codigo(esquemaMarcarLeidas, { ids: ['x'] })).toBe('DATOS_INVALIDOS');
    expect(codigo(esquemaMarcarLeidas, { ids: Array(51).fill(U1) })).toBe('DATOS_INVALIDOS');
  });
});

describe('esquemaAjustes (VENTA-09.2)', () => {
  it('acepta solo permitir_aumento booleano', () => {
    expect(codigo(esquemaAjustes, { permitir_aumento: true })).toBe('OK');
    expect(codigo(esquemaAjustes, { permitir_aumento: false })).toBe('OK');
    expect(codigo(esquemaAjustes, { permitir_aumento: 'si' })).toBe('DATOS_INVALIDOS');
    expect(codigo(esquemaAjustes, {})).toBe('DATOS_INVALIDOS');
  });
});
