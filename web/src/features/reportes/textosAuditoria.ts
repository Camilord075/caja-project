import { etiquetaPromocion, type Promocion } from '@caja/shared/promociones';
import { formatoCOP } from '@caja/shared/cop';

/** Acciones registradas en la auditoría (design.md §2.3) con su nombre para el filtro. */
export const ACCIONES: Record<string, string> = {
  producto_creado: 'Producto creado',
  producto_actualizado: 'Producto actualizado',
  precio_cambiado: 'Precio cambiado',
  usuario_creado: 'Usuario creado',
  usuario_actualizado: 'Usuario actualizado',
  clave_restablecida: 'Clave restablecida',
  clave_cambiada: 'Clave cambiada',
  egreso_autoaprobado: 'Egreso de admin',
  ingreso_registrado: 'Ingreso registrado',
  egreso_aprobado: 'Egreso aprobado',
  egreso_rechazado: 'Egreso rechazado',
  anulacion_solicitada: 'Anulación solicitada',
  anulacion_aprobada: 'Anulación aprobada',
  anulacion_rechazada: 'Anulación rechazada',
  venta_anulada: 'Venta anulada',
  venta_con_rebaja: 'Venta con rebaja',
  venta_con_aumento: 'Venta con aumento',
  ajuste_cambiado: 'Cambio de ajustes',
  inventario_entrada: 'Entrada de inventario',
  inventario_ajuste: 'Ajuste de inventario',
  promocion_cambiada: 'Promoción cambiada',
  datos_reiniciados: 'Reinicio completo de datos',
  turno_recalculado: 'Turno recalculado',
};

type Detalle = Record<string, unknown>;
const pesos = (v: unknown) => (typeof v === 'number' ? formatoCOP(v) : '');
const texto = (v: unknown) => (typeof v === 'string' ? v : '');
const pct = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });
/** Unidades con signo tipográfico (INV-02.6): "+10", "−3". */
const conSigno = (v: unknown) => (typeof v !== 'number' ? '' : v > 0 ? `+${v}` : v < 0 ? `\u2212${-v}` : '0');
const nota = (v: unknown) => (typeof v === 'string' && v ? ` · ${v}` : '');
const cuenta = (n: unknown, uno: string, varios: string) => `${Number(n) || 0} ${Number(n) === 1 ? uno : varios}`;

/** "120 ventas, 8 productos, 15 turnos, 1 movimiento de caja y 400 movimientos de inventario" (NFR-13.10). */
/** PROMO-02.6: "2x1", "2 por $ 28.000, 3 por $ 38.000"; sin estado. */
function resumenPromocion(p: Promocion): string {
  if (p.tipo === 'lleva_paga') return etiquetaPromocion(0, { ...p, activa: true }) ?? '';
  return (p.escala ?? []).map((f) => `${f.cantidad} por ${formatoCOP(f.precio)}`).join(', ');
}

function cambioPromocion(d: Detalle): string {
  const antes = (d.anterior ?? null) as Promocion | null;
  const despues = (d.nueva ?? null) as Promocion | null;
  const conEstado = (p: Promocion | null) => (p ? `${resumenPromocion(p)} (${p.activa ? 'activa' : 'inactiva'})` : 'sin promoción');
  // Solo se prendió o apagó.
  if (antes && despues && resumenPromocion(antes) === resumenPromocion(despues) && antes.activa !== despues.activa) {
    return `${resumenPromocion(despues)} ${despues.activa ? 'activada' : 'desactivada'}`;
  }
  return `${conEstado(antes)} → ${conEstado(despues)}`;
}

function borrados(v: unknown): string {
  const b = (v ?? {}) as Detalle;
  const partes = [
    cuenta(b.ventas, 'venta', 'ventas'),
    cuenta(b.productos, 'producto', 'productos'),
    cuenta(b.turnos, 'turno', 'turnos'),
    cuenta(b.movimientos, 'movimiento de caja', 'movimientos de caja'),
    cuenta(b.inventario_movimientos, 'movimiento de inventario', 'movimientos de inventario'),
    // Los reinicios desde PROMO (§18.3) también cuentan las promociones.
    ...(b.promociones === undefined ? [] : [cuenta(b.promociones, 'promoción', 'promociones')]),
  ];
  return `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}`;
}

/** "Arepa ×2 a $ 4.000 (antes $ 5.000, −20 %)" por cada línea rebajada (VENTA-08.11). */
function lineasRebajadas(d: Detalle): string {
  const lineas = Array.isArray(d.lineas) ? (d.lineas as Detalle[]) : [];
  return lineas
    .map((l) => `${texto(l.nombre)} ×${String(l.cantidad)} a ${pesos(l.precio_unitario)} (antes ${pesos(l.precio_lista)}, −${pct.format(Number(l.porcentaje))} %)`)
    .join(' · ');
}
/** "Pulsera ×1 a $ 20.000 (antes $ 18.000, +11,1 %)" por cada línea aumentada (VENTA-09.9). */
function lineasAumentadas(d: Detalle): string {
  const lineas = Array.isArray(d.lineas) ? (d.lineas as Detalle[]) : [];
  return lineas
    .map((l) => `${texto(l.nombre)} ×${String(l.cantidad)} a ${pesos(l.precio_unitario)} (antes ${pesos(l.precio_lista)}, +${pct.format(Number(l.porcentaje))} %)`)
    .join(' · ');
}

/** "apagado → prendido" del ajuste que permite cobrar por encima del precio (VENTA-09.3). */
function cambioAjuste(d: Detalle): string {
  const estado = (v: unknown) => ((v as Detalle | undefined)?.permitir_aumento === true ? 'prendido' : 'apagado');
  return `Cobrar por encima del precio establecido: ${estado(d.antes)} → ${estado(d.despues)}`;
}
const motivo = (d: Detalle) => (d.motivo ? `. Motivo: ${texto(d.motivo)}` : '');

const CAMPOS: Record<string, string> = {
  nombre: 'nombre',
  categoria: 'categoría',
  precio: 'precio',
  activo: 'activo',
  foto_path: 'foto',
  rol: 'rol',
  debe_cambiar_clave: 'cambio de clave pendiente',
};

function valor(campo: string, v: unknown): string {
  if (typeof v === 'boolean') return v ? 'sí' : 'no';
  if (campo === 'precio') return pesos(v);
  if (campo === 'foto_path') return v ? 'con foto' : 'sin foto';
  return v === null || v === undefined ? '—' : String(v);
}

function cambios(d: Detalle): string {
  const antes = (d.antes ?? {}) as Detalle;
  const despues = (d.despues ?? {}) as Detalle;
  return Object.keys(despues)
    .sort()
    .map((c) => `${CAMPOS[c] ?? c}: ${valor(c, antes[c])} → ${valor(c, despues[c])}`)
    .join(' · ');
}

function cambiosDeUsuario(d: Detalle): string {
  const antes = (d.antes ?? {}) as Detalle;
  const despues = (d.despues ?? {}) as Detalle;
  const partes: string[] = [];
  if ('rol' in despues) partes.push(`Cambió el rol de ${texto(antes.rol)} a ${texto(despues.rol)}`);
  if ('activo' in despues) partes.push(despues.activo ? 'Activó al usuario' : 'Desactivó al usuario');
  if ('nombre' in despues) partes.push(`Cambió el nombre a «${texto(despues.nombre)}»`);
  if ('debe_cambiar_clave' in despues) partes.push(despues.debe_cambiar_clave ? 'Debe cambiar la clave' : 'Ya cambió la clave temporal');
  return partes.join(' · ') || 'Actualizó un usuario';
}

/** Texto legible de un registro de auditoría (AUD-03.1). */
export function describirAuditoria(accion: string, d: Detalle): string {
  switch (accion) {
    case 'producto_creado':
      return `Creó el producto «${texto(d.nombre)}» (${texto(d.categoria)}, ${pesos(d.precio)})`;
    case 'producto_actualizado':
      return `Actualizó un producto: ${cambios(d)}`;
    case 'precio_cambiado':
      return `Cambió el precio de «${texto(d.nombre)}» de ${pesos(d.antes)} a ${pesos(d.despues)}`;
    case 'usuario_creado':
      return `Creó el usuario @${texto(d.usuario)} (${texto(d.nombre)}, ${texto(d.rol)})`;
    case 'usuario_actualizado':
      return cambiosDeUsuario(d);
    case 'clave_restablecida':
      return 'Restableció la contraseña (queda una temporal)';
    case 'clave_cambiada':
      return 'Cambió su contraseña';
    case 'egreso_autoaprobado':
      return `Registró un egreso aprobado de ${pesos(d.monto)} (${texto(d.concepto)})`;
    case 'ingreso_registrado':
      return `Registró un ingreso de ${pesos(d.monto)} (${texto(d.concepto)})`;
    case 'egreso_aprobado':
      return `Aprobó un egreso de ${pesos(d.monto)} (${texto(d.concepto)})`;
    case 'egreso_rechazado':
      return `Rechazó un egreso de ${pesos(d.monto)} (${texto(d.concepto)})${motivo(d)}`;
    case 'anulacion_solicitada':
      return `Solicitó anular la venta #${String(d.numero)} por ${pesos(d.total)}${motivo(d)}`;
    case 'anulacion_aprobada':
      return `Aprobó la anulación de la venta #${String(d.numero)} por ${pesos(d.total)}`;
    case 'anulacion_rechazada':
      return `Rechazó la anulación de la venta #${String(d.numero)}${motivo(d)}`;
    case 'venta_anulada':
      return `Anuló la venta #${String(d.numero)} por ${pesos(d.total)}${motivo(d)}`;
    case 'venta_con_rebaja':
      return `Venta #${String(d.numero)} con rebaja · ${lineasRebajadas(d)}`;
    case 'venta_con_aumento':
      return `Venta #${String(d.numero)} con aumento · ${lineasAumentadas(d)}`;
    case 'ajuste_cambiado':
      return cambioAjuste(d);
    case 'inventario_entrada':
      return `Entrada de inventario · ${texto(d.nombre)}: ${conSigno(d.cantidad)} (${String(d.antes)} → ${String(d.despues)})${nota(d.nota)}`;
    case 'inventario_ajuste':
      return `Ajuste de inventario · ${texto(d.nombre)}: ${String(d.antes)} → ${String(d.despues)} (${conSigno(d.diferencia)})${nota(d.motivo)}`;
    case 'promocion_cambiada':
      return `Promoción de «${texto(d.nombre)}»: ${cambioPromocion(d)}`;
    case 'datos_reiniciados':
      return `Reinicio completo de datos por @${texto(d.ejecutado_por)} · ${borrados(d.borrados)} borrados${nota(d.corrida)}`;
    case 'turno_recalculado':
      return `Recalculó el turno: esperado de ${pesos(d.esperado_antes)} a ${pesos(d.esperado_despues)}; diferencia de ${pesos(d.diferencia_antes)} a ${pesos(d.diferencia_despues)}`;
    default:
      return accion;
  }
}
