import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { esperarTitulo, llamadas, montarConSesion } from '../../pruebas/montar';
import { json, perfilDePrueba } from '../../pruebas/servidorFalso';
import { AuditoriaPage } from './AuditoriaPage';
import { ACCIONES, describirAuditoria } from './textosAuditoria';

const n = (s: string) => s.replace(/\u00a0/g, ' ');

const ejemplos: Record<string, Record<string, unknown>> = {
  producto_creado: { nombre: 'Tinto', categoria: 'Bebidas', precio: 1500, activo: true },
  producto_actualizado: { antes: { activo: true, categoria: 'Comida' }, despues: { activo: false, categoria: 'Postres' } },
  precio_cambiado: { nombre: 'Tinto', antes: 1500, despues: 2000 },
  usuario_creado: { usuario: 'maria', nombre: 'María', rol: 'cajero' },
  usuario_actualizado: { antes: { rol: 'cajero', activo: true }, despues: { rol: 'admin', activo: false } },
  clave_restablecida: {},
  clave_cambiada: {},
  egreso_autoaprobado: { monto: 2000, concepto: 'Domicilio' },
  ingreso_registrado: { monto: 20000, concepto: 'Sencillo' },
  egreso_aprobado: { monto: 3000, concepto: 'Hielo' },
  egreso_rechazado: { monto: 3000, concepto: 'Hielo', motivo: 'Sin soporte' },
  anulacion_solicitada: { numero: 12, total: 8000, motivo: 'Cliente desistió' },
  anulacion_aprobada: { numero: 12, total: 8000 },
  anulacion_rechazada: { numero: 12, total: 8000, motivo: 'Sí se entregó' },
  venta_anulada: { numero: 13, total: 5000, motivo: 'Duplicada' },
  venta_con_rebaja: {
    numero: 31,
    turno_id: 't1',
    lineas: [
      { producto_id: 'p1', nombre: 'Arepa', cantidad: 2, precio_lista: 5000, precio_unitario: 4000, porcentaje: 20 },
      { producto_id: 'p2', nombre: 'Tinto', cantidad: 1, precio_lista: 3000, precio_unitario: 2900, porcentaje: 3.3 },
    ],
  },
  inventario_entrada: { nombre: 'Arepa', cantidad: 10, antes: 5, despues: 15, nota: 'Compra' },
  inventario_ajuste: { nombre: 'Arepa', antes: 15, despues: 12, diferencia: -3, motivo: 'Conteo físico' },
  datos_reiniciados: { ejecutado_por: 'camilo', corrida: 'https://x', borrados: { ventas: 1, productos: 2, turnos: 1, movimientos: 0, inventario_movimientos: 3 } },
  promocion_cambiada: {
    nombre: 'Pulsera',
    precio: 15000,
    anterior: null,
    nueva: { tipo: 'escala', lleva: null, paga: null, escala: [{ cantidad: 2, precio: 28000 }, { cantidad: 3, precio: 38000 }], activa: true },
  },
  venta_con_aumento: {
    numero: 32,
    turno_id: 't1',
    lineas: [{ producto_id: 'p1', nombre: 'Pulsera', cantidad: 1, precio_lista: 18000, precio_unitario: 20000, porcentaje: 11.1 }],
  },
  ajuste_cambiado: { antes: { permitir_aumento: false }, despues: { permitir_aumento: true } },
  turno_recalculado: { esperado_antes: 62000, esperado_despues: 65000, diferencia_antes: -1000, diferencia_despues: -4000 },
};

const ejemplosVenta = {
  aumento: ejemplos.venta_con_aumento!,
  prendido: ejemplos.ajuste_cambiado!,
  apagado: { antes: { permitir_aumento: true }, despues: { permitir_aumento: false } },
};

describe('textos de auditoría (AUD-03)', () => {
  it('cada acción del diseño tiene un texto legible', () => {
    expect(Object.keys(ACCIONES).sort()).toEqual(Object.keys(ejemplos).sort());
    for (const [accion, detalle] of Object.entries(ejemplos)) {
      const texto = describirAuditoria(accion, detalle);
      expect(texto, accion).not.toBe(accion);
      expect(texto.length, accion).toBeGreaterThan(10);
    }
  });

  it.each([
    ['precio_cambiado', 'Cambió el precio de «Tinto» de $ 1.500 a $ 2.000'],
    ['usuario_actualizado', 'Cambió el rol de cajero a admin · Desactivó al usuario'],
    ['egreso_rechazado', 'Rechazó un egreso de $ 3.000 (Hielo). Motivo: Sin soporte'],
    ['venta_anulada', 'Anuló la venta #13 por $ 5.000. Motivo: Duplicada'],
    ['turno_recalculado', 'Recalculó el turno: esperado de $ 62.000 a $ 65.000; diferencia de -$ 1.000 a -$ 4.000'],
    ['producto_actualizado', 'Actualizó un producto: activo: sí → no · categoría: Comida → Postres'],
    ['inventario_entrada', 'Entrada de inventario · Arepa: +10 (5 → 15) · Compra'],
    ['promocion_cambiada', 'Promoción de «Pulsera»: sin promoción → 2 por $ 28.000, 3 por $ 38.000 (activa)'],
    ['inventario_ajuste', 'Ajuste de inventario · Arepa: 15 → 12 (−3) · Conteo físico'],
    ['venta_con_rebaja', 'Venta #31 con rebaja · Arepa ×2 a $ 4.000 (antes $ 5.000, −20 %) · Tinto ×1 a $ 2.900 (antes $ 3.000, −3,3 %)'],
  ])('%s', (accion, texto) => {
    expect(n(describirAuditoria(accion, ejemplos[accion]!))).toBe(texto);
  });

  it.each([
    ['venta_con_aumento', ejemplosVenta.aumento, 'Venta #32 con aumento · Pulsera ×1 a $ 20.000 (antes $ 18.000, +11,1 %)'],
    ['ajuste_cambiado', ejemplosVenta.prendido, 'Cobrar por encima del precio establecido: apagado → prendido'],
    ['ajuste_cambiado', ejemplosVenta.apagado, 'Cobrar por encima del precio establecido: prendido → apagado'],
  ])('%s (VENTA-09.3, VENTA-09.9)', (accion, detalle, texto) => {
    expect(n(describirAuditoria(accion, detalle))).toBe(texto);
  });

  it('el filtro nombra las acciones de aumento y ajustes', () => {
    expect(ACCIONES.venta_con_aumento).toBe('Venta con aumento');
    expect(ACCIONES.ajuste_cambiado).toBe('Cambio de ajustes');
  });

  it('el filtro nombra la acción de rebaja', () => {
    expect(ACCIONES.venta_con_rebaja).toBe('Venta con rebaja');
  });

  it('el filtro nombra las acciones de inventario (INV-02.6)', () => {
    expect(ACCIONES.inventario_entrada).toBe('Entrada de inventario');
    expect(ACCIONES.inventario_ajuste).toBe('Ajuste de inventario');
  });

  it('el reinicio de datos se lee con quién lo hizo y qué borró (NFR-13.10)', () => {
    expect(ACCIONES.datos_reiniciados).toBe('Reinicio completo de datos');
    const detalle = {
      ejecutado_por: 'camilo',
      corrida: 'https://github.com/x/y/actions/runs/1',
      borrados: { ventas: 120, venta_items: 300, pagos: 130, turnos: 15, movimientos: 1, productos: 8, inventario_movimientos: 400 },
    };
    expect(describirAuditoria('datos_reiniciados', detalle)).toBe(
      'Reinicio completo de datos por @camilo · 120 ventas, 8 productos, 15 turnos, 1 movimiento de caja y 400 movimientos de inventario borrados · https://github.com/x/y/actions/runs/1',
    );
  });

  it('una entrada sin nota no deja separador colgando', () => {
    expect(describirAuditoria('inventario_entrada', { nombre: 'Tinto', cantidad: 1, antes: 0, despues: 1, nota: null })).toBe('Entrada de inventario · Tinto: +1 (0 → 1)');
  });

  it('una acción desconocida se muestra tal cual', () => {
    expect(describirAuditoria('otra_cosa', {})).toBe('otra_cosa');
  });
});

describe('AuditoriaPage', () => {
  it('lista los registros con el actor y filtra por acción y fecha', async () => {
    const { fetch } = montarConSesion(<AuditoriaPage />, {
      perfil: perfilDePrueba({ rol: 'admin' }),
      rutas: {
        'GET /auditoria': () =>
          json(
            [
              { id: 'a1', accion: 'precio_cambiado', entidad: 'producto', entidad_id: 'p1', detalle: ejemplos.precio_cambiado, creado_en: '2026-12-01T15:00:00Z', usuario: { id: 'u1', nombre: 'Ana Admin' } },
              { id: 'a2', accion: 'usuario_creado', entidad: 'perfil', entidad_id: 'p2', detalle: ejemplos.usuario_creado, creado_en: '2026-12-01T14:00:00Z', usuario: null },
            ],
            200,
            { 'X-Total-Count': '2' },
          ),
      },
    });
    await esperarTitulo('Auditoría');
    const [primero, segundo] = await screen.findAllByRole('listitem');
    expect(within(primero!).getByText('Ana Admin')).toBeInTheDocument();
    expect(n(primero!.textContent ?? '')).toContain('Cambió el precio de «Tinto» de $ 1.500 a $ 2.000');
    expect(within(segundo!).getByText('Sistema')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Acción'), 'venta_anulada');
    await userEvent.click(screen.getByRole('button', { name: 'Ayer' }));
    await waitFor(() => {
      const q = llamadas(fetch, 'GET /auditoria').at(-1)!.url.searchParams;
      expect(q.get('accion')).toBe('venta_anulada');
      expect(q.get('desde')).toBe(q.get('hasta'));
    });
  });
});

describe('textos de promociones (PROMO-02.6)', () => {
  const dosPorUno = { tipo: 'lleva_paga', lleva: 2, paga: 1, escala: null, activa: true };
  it.each([
    [{ anterior: dosPorUno, nueva: { ...dosPorUno, activa: false } }, 'Promoción de «Gorra»: 2x1 desactivada'],
    [{ anterior: { ...dosPorUno, activa: false }, nueva: dosPorUno }, 'Promoción de «Gorra»: 2x1 activada'],
    [{ anterior: dosPorUno, nueva: null }, 'Promoción de «Gorra»: 2x1 (activa) → sin promoción'],
    [{ anterior: dosPorUno, nueva: { ...dosPorUno, lleva: 3, paga: 2 } }, 'Promoción de «Gorra»: 2x1 (activa) → 3x2 (activa)'],
  ])('%#', (cambio, esperado) => {
    expect(n(describirAuditoria('promocion_cambiada', { nombre: 'Gorra', precio: 15000, ...cambio }))).toBe(esperado);
  });
});

it('el reinicio cuenta las promociones cuando vienen en el detalle (§18.3)', () => {
  const texto = describirAuditoria('datos_reiniciados', {
    ejecutado_por: 'camilo', corrida: 'https://x',
    borrados: { ventas: 1, productos: 2, turnos: 1, movimientos: 0, inventario_movimientos: 3, promociones: 1 },
  });
  expect(texto).toContain('3 movimientos de inventario y 1 promoción borrados');
});

