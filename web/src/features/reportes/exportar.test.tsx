import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { montarConSesion } from '../../pruebas/montar';
import { json, perfilDePrueba, servidorFalso } from '../../pruebas/servidorFalso';
import { ExportarPage } from './ExportarPage';
import { HOJAS, construirLibro, hayDatos, nombreArchivo, obtenerDatos } from './exportar';

const venta = (numero: number) => ({ numero, fecha: '01/12/2026 10:30', usuario: 'Carlos', total: 8500, estado: 'activa', motivo_solicitud: '', motivo_anulacion: '', motivo_rechazo: '', anulada_en: '', turno_id: 't1' });

describe('exportar a Excel (REP-04)', () => {
  it('pide cada tabla página por página hasta agotarla', async () => {
    const pedidas: string[] = [];
    const { cliente } = servidorFalso({
      'GET /exportar/:tabla': (_c, _i, url) => {
        const tabla = url.pathname.split('/').pop()!;
        const pagina = Number(url.searchParams.get('pagina'));
        pedidas.push(`${tabla}:${pagina}`);
        if (tabla !== 'ventas') return json([], 200, { 'X-Total-Count': '0' });
        const filas = pagina === 1 ? Array.from({ length: 1000 }, (_, i) => venta(i + 1)) : pagina === 2 ? [venta(1001), venta(1002)] : [];
        return json(filas, 200, { 'X-Total-Count': '1002' });
      },
    });
    cliente.fijarTokens({ access_token: 'A', refresh_token: 'R', expira_en: Math.floor(Date.now() / 1000) + 3600 });
    const datos = await obtenerDatos(cliente, { desde: '2026-12-01', hasta: '2026-12-31' });
    expect(datos.ventas).toHaveLength(1002);
    expect(pedidas.filter((p) => p.startsWith('ventas'))).toEqual(['ventas:1', 'ventas:2']);
    expect(pedidas).toEqual(expect.arrayContaining(['items:1', 'pagos:1', 'movimientos:1', 'turnos:1', 'inventario:1', 'existencias:1']));
  });

  it('arma un libro con una hoja por tabla, encabezados y montos numéricos con formato de pesos', async () => {
    const libro = construirLibro({
      ventas: [venta(1)],
      items: [
        { venta_numero: 1, fecha: '01/12/2026 10:30', producto: 'Empanada', cantidad: 2, precio_lista: 3500, precio_unitario: 3500, subtotal: 7000, estado_venta: 'activa' },
        { venta_numero: 1, fecha: '01/12/2026 10:30', producto: 'Empanada', cantidad: 1, precio_lista: 3500, precio_unitario: 2800, subtotal: 2800, estado_venta: 'activa' },
      ],
      pagos: [],
      movimientos: [],
      turnos: [],
      inventario: [],
      existencias: [],
    });
    expect(libro.worksheets.map((h) => h.name)).toEqual(['Ventas', 'Ítems', 'Pagos', 'Movimientos', 'Turnos', 'Inventario', 'Existencias']);
    expect(libro.creator).toBe('Kioski');
    const ventas = libro.getWorksheet('Ventas')!;
    expect(ventas.getRow(1).values).toEqual(expect.arrayContaining(['Número', 'Fecha', 'Usuario', 'Total', 'Estado']));
    const columnaTotal = HOJAS.ventas.columnas.findIndex((c) => c.clave === 'total') + 1;
    const celda = ventas.getRow(2).getCell(columnaTotal);
    expect(celda.value).toBe(8500);
    expect(celda.numFmt).toBe('"$"#,##0');
    expect(libro.getWorksheet('Pagos')!.rowCount).toBe(1); // solo encabezados

    // El libro se puede escribir y volver a leer como .xlsx
    const buffer = await libro.xlsx.writeBuffer();
    const leido = new ExcelJS.Workbook();
    await leido.xlsx.load(buffer);
    expect(leido.getWorksheet('Ítems')!.getRow(2).getCell(3).value).toBe('Empanada');
  });

  it('la hoja Ítems trae precio establecido, precio cobrado y rebaja por unidad (REP-04.5)', () => {
    const libro = construirLibro({
      ventas: [],
      items: [
        { venta_numero: 1, fecha: '', producto: 'Empanada', cantidad: 2, precio_lista: 3500, precio_unitario: 3500, subtotal: 7000, estado_venta: 'activa' },
        { venta_numero: 1, fecha: '', producto: 'Empanada', cantidad: 1, precio_lista: 3500, precio_unitario: 2800, subtotal: 2800, estado_venta: 'activa' },
        { venta_numero: 2, fecha: '', producto: 'Pulsera', cantidad: 1, precio_lista: 18000, precio_unitario: 20000, subtotal: 20000, estado_venta: 'activa' },
      ],
      pagos: [],
      movimientos: [],
      turnos: [],
      inventario: [],
      existencias: [],
    });
    const hoja = libro.getWorksheet('Ítems')!;
    const col = (titulo: string) => (hoja.getRow(1).values as unknown[]).indexOf(titulo);
    expect(col('Precio establecido')).toBeGreaterThan(0);
    expect(col('Precio cobrado')).toBeGreaterThan(0);
    expect(col('Rebaja')).toBeGreaterThan(0);
    expect(hoja.getRow(2).getCell(col('Rebaja')).value).toBe(0);
    expect(hoja.getRow(3).getCell(col('Precio establecido')).value).toBe(3500);
    expect(hoja.getRow(3).getCell(col('Precio cobrado')).value).toBe(2800);
    expect(hoja.getRow(3).getCell(col('Rebaja')).value).toBe(700);
    expect(hoja.getRow(3).getCell(col('Rebaja')).numFmt).toBe(hoja.getRow(3).getCell(col('Precio cobrado')).numFmt);
    // REP-04.5 (VENTA-09): aumento por unidad, en su propia columna; 0 donde no aplica.
    expect(col('Aumento')).toBe(col('Rebaja') + 1);
    expect(hoja.getRow(2).getCell(col('Aumento')).value).toBe(0);
    expect(hoja.getRow(3).getCell(col('Aumento')).value).toBe(0);
    expect(hoja.getRow(4).getCell(col('Rebaja')).value).toBe(0);
    expect(hoja.getRow(4).getCell(col('Aumento')).value).toBe(2000);
  });

  it('agrega las hojas Inventario y Existencias (REP-04.6)', () => {
    const vacias = { ventas: [], items: [], pagos: [], movimientos: [], turnos: [] };
    const libro = construirLibro({
      ...vacias,
      inventario: [
        { fecha: '01/12/2026 10:30', producto: 'Arepa', tipo: 'venta', cantidad: -2, existencias_despues: 13, usuario: 'Carlos', nota: '', venta_numero: 152 },
        { fecha: '01/12/2026 09:00', producto: 'Arepa', tipo: 'ajuste', cantidad: -3, existencias_despues: 15, usuario: 'Admin', nota: 'Conteo', venta_numero: '' },
      ],
      existencias: [{ producto: 'Arepa', categoria: 'Comida', estado: 'Activo', existencias: 13 }],
    });
    const inv = libro.getWorksheet('Inventario')!;
    expect(inv.getRow(1).values).toEqual(expect.arrayContaining(['Fecha', 'Producto', 'Tipo', 'Cantidad', 'Existencias después', 'Usuario', 'Nota', 'Venta']));
    const col = (h: ExcelJS.Worksheet, t: string) => (h.getRow(1).values as unknown[]).indexOf(t);
    expect(inv.getRow(2).getCell(col(inv, 'Tipo')).value).toBe('Venta');
    expect(inv.getRow(2).getCell(col(inv, 'Cantidad')).value).toBe(-2);
    expect(inv.getRow(2).getCell(col(inv, 'Venta')).value).toBe(152);
    expect(inv.getRow(3).getCell(col(inv, 'Tipo')).value).toBe('Ajuste');
    expect(inv.getRow(3).getCell(col(inv, 'Venta')).value).toBeNull();
    const ex = libro.getWorksheet('Existencias')!;
    expect(ex.getRow(1).values).toEqual(expect.arrayContaining(['Producto', 'Categoría', 'Estado', 'Existencias']));
    expect(ex.getRow(2).getCell(col(ex, 'Existencias')).value).toBe(13);
  });

  it('las existencias actuales solas no cuentan como datos del rango (REP-04.4)', () => {
    const vacias = { ventas: [], items: [], pagos: [], movimientos: [], turnos: [], inventario: [] };
    expect(hayDatos({ ...vacias, existencias: [{ producto: 'Arepa' }] })).toBe(false);
    expect(hayDatos({ ...vacias, inventario: [{ producto: 'Arepa' }], existencias: [] })).toBe(true);
  });

  it('nombra el archivo kioski_<desde>_<hasta>.xlsx (REP-04.3)', () => {
    expect(nombreArchivo({ desde: '2026-12-01', hasta: '2026-12-31' })).toBe('kioski_2026-12-01_2026-12-31.xlsx');
  });
});

describe('ExportarPage', () => {
  it('avisa si no hay datos y no descarga nada (REP-04.4)', async () => {
    montarConSesion(<ExportarPage />, {
      perfil: perfilDePrueba({ rol: 'admin' }),
      rutas: { 'GET /exportar/:tabla': () => json([], 200, { 'X-Total-Count': '0' }) },
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Descargar Excel' }));
    expect(await screen.findByText('No hay datos en ese rango. No se descargó ningún archivo.')).toBeInTheDocument();
  });
});
