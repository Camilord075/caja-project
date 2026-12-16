/**
 * Exportación a Excel en el navegador (REP-04, design.md §8.8). exceljs se carga con import() dinámico
 * desde ExportarPage, así que queda en un chunk aparte (NFR-08.2).
 */
import { describirArmado, type PartidaArmado, type Promocion } from '@caja/shared/promociones';
import ExcelJS from 'exceljs';
import type { ClienteApi } from '../../lib/api';
import type { Rango } from '../../lib/fechas';

type Tipo = 'texto' | 'numero' | 'moneda';
/** Armado de la promoción guardada en la línea (venta_items.promocion), o vacío. */
function textoPromocion(v: unknown): string {
  const p = v as (Pick<Promocion, 'tipo' | 'lleva' | 'paga'> & { armado?: PartidaArmado[] }) | null | undefined;
  return p?.armado ? describirArmado(p, p.armado) : '';
}

interface Columna {
  clave: string;
  titulo: string;
  tipo?: Tipo;
  ancho?: number;
  /** Valor calculado a partir de la fila, en vez de leer `clave`. */
  valor?: (fila: Record<string, unknown>) => unknown;
}

export const TABLAS = ['ventas', 'items', 'pagos', 'movimientos', 'turnos', 'inventario', 'existencias'] as const;
export type Tabla = (typeof TABLAS)[number];
export type Datos = Record<Tabla, Record<string, unknown>[]>;

export const HOJAS: Record<Tabla, { nombre: string; columnas: Columna[] }> = {
  ventas: {
    nombre: 'Ventas',
    columnas: [
      { clave: 'numero', titulo: 'Número', tipo: 'numero', ancho: 10 },
      { clave: 'fecha', titulo: 'Fecha', ancho: 18 },
      { clave: 'usuario', titulo: 'Usuario', ancho: 22 },
      { clave: 'total', titulo: 'Total', tipo: 'moneda', ancho: 14 },
      { clave: 'estado', titulo: 'Estado', ancho: 22 },
      { clave: 'motivo_solicitud', titulo: 'Motivo solicitud', ancho: 30 },
      { clave: 'motivo_anulacion', titulo: 'Motivo anulación', ancho: 30 },
      { clave: 'motivo_rechazo', titulo: 'Motivo rechazo', ancho: 30 },
      { clave: 'anulada_en', titulo: 'Anulada en', ancho: 18 },
      { clave: 'turno_id', titulo: 'Turno', ancho: 38 },
    ],
  },
  items: {
    nombre: 'Ítems',
    columnas: [
      { clave: 'venta_numero', titulo: 'Venta', tipo: 'numero', ancho: 10 },
      { clave: 'fecha', titulo: 'Fecha', ancho: 18 },
      { clave: 'producto', titulo: 'Producto', ancho: 30 },
      { clave: 'cantidad', titulo: 'Cantidad', tipo: 'numero', ancho: 10 },
      { clave: 'precio_lista', titulo: 'Precio establecido', tipo: 'moneda', ancho: 17 },
      { clave: 'precio_unitario', titulo: 'Precio cobrado', tipo: 'moneda', ancho: 15 },
      // REP-04.5: rebaja y aumento por unidad (VENTA-08, VENTA-09), 0 donde no aplica
      { clave: 'rebaja', titulo: 'Rebaja', tipo: 'moneda', ancho: 12, valor: (f) => Math.max(0, Number(f.precio_lista) - Number(f.precio_unitario)) },
      { clave: 'aumento', titulo: 'Aumento', tipo: 'moneda', ancho: 12, valor: (f) => Math.max(0, Number(f.precio_unitario) - Number(f.precio_lista)) },
      { clave: 'subtotal', titulo: 'Total línea', tipo: 'moneda', ancho: 14 },
      // PROMO-05.4: cómo se armó el precio y lo que se descontó en la línea.
      { clave: 'promocion', titulo: 'Promoción', ancho: 34, valor: (f) => textoPromocion(f.promocion) },
      {
        clave: 'descuento_promocion',
        titulo: 'Descuento promoción',
        tipo: 'moneda',
        ancho: 18,
        valor: (f) => (f.promocion ? Number(f.cantidad) * Number(f.precio_lista) - Number(f.subtotal) : 0),
      },
      { clave: 'estado_venta', titulo: 'Estado de la venta', ancho: 22 },
    ],
  },
  pagos: {
    nombre: 'Pagos',
    columnas: [
      { clave: 'venta_numero', titulo: 'Venta', tipo: 'numero', ancho: 10 },
      { clave: 'fecha', titulo: 'Fecha', ancho: 18 },
      { clave: 'metodo', titulo: 'Método', ancho: 15 },
      { clave: 'subtipo', titulo: 'Subtipo', ancho: 14 },
      { clave: 'monto', titulo: 'Monto', tipo: 'moneda', ancho: 14 },
      { clave: 'referencia', titulo: 'Referencia', ancho: 20 },
      { clave: 'estado_venta', titulo: 'Estado de la venta', ancho: 22 },
    ],
  },
  movimientos: {
    nombre: 'Movimientos',
    columnas: [
      { clave: 'fecha', titulo: 'Fecha', ancho: 18 },
      { clave: 'tipo', titulo: 'Tipo', ancho: 10 },
      { clave: 'concepto', titulo: 'Concepto', ancho: 30 },
      { clave: 'monto', titulo: 'Monto', tipo: 'moneda', ancho: 14 },
      { clave: 'metodo', titulo: 'Método', ancho: 15 },
      { clave: 'estado', titulo: 'Estado', ancho: 12 },
      { clave: 'registrado_por', titulo: 'Registrado por', ancho: 22 },
      { clave: 'revisado_por', titulo: 'Revisado por', ancho: 22 },
      { clave: 'revisado_en', titulo: 'Revisado en', ancho: 18 },
      { clave: 'motivo_rechazo', titulo: 'Motivo rechazo', ancho: 30 },
      { clave: 'venta_devuelta', titulo: 'Venta devuelta', tipo: 'numero', ancho: 14 },
      { clave: 'turno_id', titulo: 'Turno', ancho: 38 },
    ],
  },
  turnos: {
    nombre: 'Turnos',
    columnas: [
      { clave: 'usuario', titulo: 'Usuario', ancho: 22 },
      { clave: 'abierto_en', titulo: 'Apertura', ancho: 18 },
      { clave: 'cerrado_en', titulo: 'Cierre', ancho: 18 },
      { clave: 'base', titulo: 'Base', tipo: 'moneda', ancho: 14 },
      { clave: 'esperado', titulo: 'Esperado', tipo: 'moneda', ancho: 14 },
      { clave: 'contado', titulo: 'Contado', tipo: 'moneda', ancho: 14 },
      { clave: 'diferencia', titulo: 'Diferencia', tipo: 'moneda', ancho: 14 },
      { clave: 'estado', titulo: 'Estado', ancho: 18 },
      { clave: 'turno_id', titulo: 'Turno', ancho: 38 },
    ],
  },
  // REP-04.6: movimientos de inventario del rango.
  inventario: {
    nombre: 'Inventario',
    columnas: [
      { clave: 'fecha', titulo: 'Fecha', ancho: 18 },
      { clave: 'producto', titulo: 'Producto', ancho: 30 },
      { clave: 'tipo', titulo: 'Tipo', ancho: 12, valor: (f) => TIPOS_INVENTARIO[String(f.tipo)] ?? f.tipo },
      { clave: 'cantidad', titulo: 'Cantidad', tipo: 'numero', ancho: 10 },
      { clave: 'existencias_despues', titulo: 'Existencias después', tipo: 'numero', ancho: 19 },
      { clave: 'usuario', titulo: 'Usuario', ancho: 22 },
      { clave: 'nota', titulo: 'Nota', ancho: 30 },
      { clave: 'venta_numero', titulo: 'Venta', tipo: 'numero', ancho: 10 },
    ],
  },
  // REP-04.6: existencias actuales, sin importar el rango.
  existencias: {
    nombre: 'Existencias',
    columnas: [
      { clave: 'producto', titulo: 'Producto', ancho: 30 },
      { clave: 'categoria', titulo: 'Categoría', ancho: 18 },
      { clave: 'estado', titulo: 'Estado', ancho: 10 },
      { clave: 'existencias', titulo: 'Existencias', tipo: 'numero', ancho: 12 },
    ],
  },
};

const TIPOS_INVENTARIO: Record<string, string> = { entrada: 'Entrada', ajuste: 'Ajuste', venta: 'Venta', anulacion: 'Anulación' };

const TAMANO = 1000;
const FORMATO_PESOS = '"$"#,##0';

/** Pide una tabla página por página (1000 filas) hasta tener todas. */
async function obtenerTabla(cliente: ClienteApi, tabla: Tabla, rango: Rango) {
  const filas: Record<string, unknown>[] = [];
  for (let pagina = 1; ; pagina++) {
    const { datos, total } = await cliente.pedirPagina<Record<string, unknown>>('GET', `/exportar/${tabla}`, { consulta: { ...rango, pagina } });
    filas.push(...datos);
    if (datos.length < TAMANO || filas.length >= total) return filas;
  }
}

export async function obtenerDatos(cliente: ClienteApi, rango: Rango): Promise<Datos> {
  const resultados = await Promise.all(TABLAS.map((t) => obtenerTabla(cliente, t, rango)));
  return Object.fromEntries(TABLAS.map((t, i) => [t, resultados[i]!])) as Datos;
}

/** ¿Hay algo en el rango? Las existencias actuales no dependen del rango, así que no cuentan (REP-04.4). */
export const hayDatos = (d: Datos) => TABLAS.some((t) => t !== 'existencias' && d[t].length > 0);

export function construirLibro(datos: Datos): ExcelJS.Workbook {
  const libro = new ExcelJS.Workbook();
  libro.creator = 'Kioski';
  for (const tabla of TABLAS) {
    const { nombre, columnas } = HOJAS[tabla];
    const hoja = libro.addWorksheet(nombre, { views: [{ state: 'frozen', ySplit: 1 }] });
    hoja.columns = columnas.map((c) => ({ header: c.titulo, key: c.clave, width: c.ancho ?? 16 }));
    hoja.getRow(1).font = { bold: true };
    for (const fila of datos[tabla]) {
      const r = hoja.addRow(
        Object.fromEntries(
          columnas.map((c) => {
            const v = c.valor ? c.valor(fila) : fila[c.clave];
            return [c.clave, c.tipo && c.tipo !== 'texto' ? (v === '' ? null : (v ?? null)) : (v ?? '')];
          }),
        ),
      );
      columnas.forEach((c, i) => {
        if (c.tipo === 'moneda') r.getCell(i + 1).numFmt = FORMATO_PESOS;
      });
    }
  }
  return libro;
}

export const nombreArchivo = (r: Rango) => `kioski_${r.desde}_${r.hasta}.xlsx`;

export async function descargarLibro(libro: ExcelJS.Workbook, nombre: string) {
  const buffer = await libro.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
