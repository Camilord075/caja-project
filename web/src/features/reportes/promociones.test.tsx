import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PROMOS_DE_PRUEBA } from '@caja/shared/promociones';
import type { Venta } from '@caja/shared/tipos';
import { montarConSesion } from '../../pruebas/montar';
import { json, perfilDePrueba } from '../../pruebas/servidorFalso';
import { DetalleVenta } from '../ventas/DetalleVenta';
import { HOJAS, construirLibro } from './exportar';
import { TableroPage } from './TableroPage';

// PROMO-04.7, PROMO-05.3, PROMO-05.4 (design.md §18.6).
const n = (s: string | null | undefined) => (s ?? '').replace(/\u00a0/g, ' ');
const armado = [{ cantidad: 3, precio: 38000, veces: 1 }, { cantidad: 1, precio: 15000, veces: 1 }];
const venta: Venta = {
  id: 'v8', numero: 8, turno_id: 't1', usuario_id: 'u1', creada_en: '2026-12-06T15:00:00Z', total: 54000, estado: 'activa',
  motivo_solicitud: null, solicitada_en: null, motivo_anulacion: null, motivo_rechazo: null,
};

describe('DetalleVenta con promoción (PROMO-04.7)', () => {
  it('marca la línea con insignia, subtotal, total tachado y el armado guardado', async () => {
    montarConSesion(<DetalleVenta ventaId="v8" numero={8} alCerrar={() => {}} />, {
      rutas: {
        'GET /ventas/v8': () =>
          json({
            ...venta,
            items: [
              { id: 'i1', producto_id: 'p1', nombre_producto: 'Pulsera', cantidad: 4, precio_lista: 15000, precio_unitario: 15000, subtotal: 53000,
                promocion: { ...PROMOS_DE_PRUEBA.pulseras, armado } },
              { id: 'i2', producto_id: 'p2', nombre_producto: 'Agua', cantidad: 1, precio_lista: 1000, precio_unitario: 1000, subtotal: 1000, promocion: null },
            ],
          }),
      },
    });
    const [pulsera, agua] = within(await screen.findByRole('list', { name: 'Productos de la venta' })).getAllByRole('listitem');
    expect(within(pulsera!).getByText('Promo')).toBeInTheDocument();
    expect(n(within(pulsera!).getByRole('deletion').textContent)).toBe('antes $ 60.000');
    expect(n(pulsera!.textContent)).toContain('4 × 3 por $ 38.000 + 1 × $ 15.000');
    expect(n(pulsera!.textContent)).toContain('$ 53.000');
    expect(within(agua!).queryByText('Promo')).not.toBeInTheDocument();
    expect(n(agua!.textContent)).toContain('1 × $ 1.000');
  });
});

describe('tablero (PROMO-05.3)', () => {
  it('muestra el descuento por promociones aparte de las rebajas', async () => {
    montarConSesion(<TableroPage />, {
      perfil: perfilDePrueba({ rol: 'admin' }),
      rutas: {
        'GET /tablero': () =>
          json({
            ventas: { num: 1, total: 54000, ticket_promedio: 54000, anuladas_num: 0, anuladas_valor: 0 },
            por_metodo: [], por_usuario: [], por_producto: [],
            egresos: { aprobados: { num: 0, valor: 0 }, pendientes: { num: 0, valor: 0 }, rechazados: { num: 0, valor: 0 } },
            ingresos: { num: 0, valor: 0 },
            rebajas: { unidades: 0, valor: 0 },
            promociones: { unidades: 4, valor: 7000 },
          }),
      },
    });
    expect(n((await screen.findByTestId('kpi-promociones')).textContent)).toBe('Promociones$ 7.0004 unidades');
  });
});

describe('Excel: hoja Ítems con promociones (PROMO-05.4)', () => {
  it('trae Total línea, Promoción y Descuento promoción', () => {
    const titulos = HOJAS.items.columnas.map((c) => c.titulo);
    expect(titulos).toEqual(expect.arrayContaining(['Total línea', 'Promoción', 'Descuento promoción']));
    const libro = construirLibro({
      ventas: [],
      items: [
        { venta_numero: 8, fecha: '06/12/2026 10:00', producto: 'Pulsera', cantidad: 4, precio_lista: 15000, precio_unitario: 15000, subtotal: 53000,
          promocion: { ...PROMOS_DE_PRUEBA.pulseras, armado }, estado_venta: 'activa' },
        { venta_numero: 8, fecha: '06/12/2026 10:00', producto: 'Agua', cantidad: 1, precio_lista: 1000, precio_unitario: 1000, subtotal: 1000, promocion: null, estado_venta: 'activa' },
      ],
      pagos: [], movimientos: [], turnos: [], inventario: [], existencias: [],
    });
    const hoja = libro.getWorksheet('Ítems')!;
    const col = (titulo: string) => HOJAS.items.columnas.findIndex((c) => c.titulo === titulo) + 1;
    expect(n(String(hoja.getRow(2).getCell(col('Promoción')).value))).toBe('3 por $ 38.000 + 1 × $ 15.000');
    expect(hoja.getRow(2).getCell(col('Descuento promoción')).value).toBe(7000);
    expect(hoja.getRow(2).getCell(col('Total línea')).value).toBe(53000);
    expect(hoja.getRow(3).getCell(col('Promoción')).value).toBe('');
    expect(hoja.getRow(3).getCell(col('Descuento promoción')).value).toBe(0);
  });
});
