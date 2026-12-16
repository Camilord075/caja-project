/** Tipos del contrato HTTP entre la API y la web (design.md §7.2). */
import type { MetodoPago, SubtipoTransferencia } from './pagos';
import type { PartidaArmado, Promocion } from './promociones';

export type Rol = 'cajero' | 'admin' | 'superadmin';
export type EstadoTurno = 'abierto' | 'cerrado_pendiente' | 'cerrado';
export type EstadoVenta = 'activa' | 'anulacion_solicitada' | 'anulada';
export type TipoMovimiento = 'ingreso' | 'egreso';
export type EstadoMovimiento = 'pendiente' | 'aprobado' | 'rechazado';

const NIVEL: Record<Rol, number> = { cajero: 0, admin: 1, superadmin: 2 };

/** Roles acumulativos: cajero ⊂ admin ⊂ superadmin. */
export function tieneRol(rol: Rol, minimo: Rol): boolean {
  return NIVEL[rol] >= NIVEL[minimo];
}

export interface Perfil {
  id: string;
  usuario: string;
  nombre: string;
  rol: Rol;
  activo: boolean;
  debe_cambiar_clave: boolean;
  creado_en: string;
}

export interface Turno {
  id: string;
  usuario_id: string;
  abierto_en: string;
  base: number;
  cerrado_en: string | null;
  efectivo_contado: number | null;
  efectivo_esperado: number | null;
  diferencia: number | null;
  estado: EstadoTurno;
}

export interface RespuestaLogin {
  access_token: string;
  refresh_token: string;
  /** Segundos desde la época Unix. */
  expira_en: number;
  perfil: Perfil;
}

export type RespuestaRefrescar = Omit<RespuestaLogin, 'perfil'>;

export interface RespuestaYo {
  perfil: Perfil;
  turno_actual: Turno | null;
}

export interface Venta {
  id: string;
  numero: number;
  turno_id: string;
  usuario_id: string;
  creada_en: string;
  total: number;
  estado: EstadoVenta;
  motivo_solicitud: string | null;
  solicitada_en: string | null;
  motivo_anulacion: string | null;
  motivo_rechazo: string | null;
}

export interface VentaItem {
  id: string;
  producto_id: string;
  nombre_producto: string;
  cantidad: number;
  /** Precio establecido al momento de la venta (VENTA-08.9). */
  precio_lista: number;
  /** Precio cobrado: igual al establecido, el de rebaja (VENTA-08) o el aumentado (VENTA-09). */
  precio_unitario: number;
  subtotal: number;
  /** Copia de la promoción aplicada y cómo se armó el precio, o null (PROMO-05.1). */
  promocion: (Promocion & { armado: PartidaArmado[] }) | null;
}

export interface Pago {
  id: string;
  metodo: MetodoPago;
  subtipo: SubtipoTransferencia | null;
  monto: number;
  referencia: string | null;
}

export interface RespuestaVenta {
  venta_id: string;
  numero: number;
  total: number;
  repetida: boolean;
}

export interface Movimiento {
  id: string;
  turno_id: string;
  tipo: TipoMovimiento;
  concepto: string;
  monto: number;
  metodo: MetodoPago;
  soporte_path: string | null;
  estado: EstadoMovimiento;
  registrado_por: string;
  revisado_por: string | null;
  revisado_en: string | null;
  motivo_rechazo: string | null;
  venta_devuelta_id: string | null;
  creado_en: string;
}

export interface Producto {
  id: string;
  nombre: string;
  categoria: string;
  precio: number;
  activo: boolean;
  foto_url: string | null;
  /** Unidades disponibles para vender (INV-01). */
  existencias: number;
  /** Promoción del producto, activa o no; null si no tiene (PROMO-01). */
  promocion: Promocion | null;
}

/** Resumen visible al cajero mientras su turno está abierto (TURNO-03.1). */
export interface ResumenTurnoLimitado {
  vista: 'limitada';
  id: string;
  estado: 'abierto';
  abierto_en: string;
  base: number;
  num_ventas: number;
  total_general: number;
}

export interface ResumenTurnoCompleto {
  vista: 'completa';
  id: string;
  estado: EstadoTurno;
  usuario: { id: string; nombre: string };
  abierto_en: string;
  cerrado_en: string | null;
  base: number;
  ventas: { num: number; total: number; anuladas_num: number; anuladas_valor: number };
  por_metodo: {
    efectivo: number;
    datafono: number;
    transferencia: { total: number } & Record<SubtipoTransferencia, number>;
  };
  ingresos_efectivo: number;
  ingresos_otros: number;
  egresos_efectivo: { aprobados: number; pendientes: number; rechazados: number };
  egresos_otros: number;
  esperado: number;
  contado: number | null;
  diferencia: number | null;
  pendientes: { egresos: number; anulaciones: number };
}

export type ResumenTurno = ResumenTurnoLimitado | ResumenTurnoCompleto;

/** Página de resultados: los datos y el total que la API envía en X-Total-Count. */
export interface Pagina<T> {
  datos: T[];
  total: number;
}

export const TAMANO_PAGINA = 50;

// ---------- Notificaciones (NOTIF, design.md §19.5) ----------
export type TipoNotificacion = 'egreso_pendiente' | 'anulacion_solicitada';

export interface Notificacion {
  id: string;
  tipo: TipoNotificacion;
  movimiento_id: string | null;
  venta_id: string | null;
  /** Número legible de la venta (anulaciones). */
  numero: number | null;
  titulo: string;
  cuerpo: string;
  origen_nombre: string;
  creada_en: string;
  leida_en: string | null;
  resuelta_en: string | null;
  resultado: 'aprobada' | 'rechazada' | null;
  resuelta_por_nombre: string | null;
}

export interface RespuestaNotificaciones {
  items: Notificacion[];
  sin_leer: number;
}

/** Contenido cifrado de cada notificación push (lo lee el service worker). */
export interface ContenidoPush {
  titulo: string;
  cuerpo: string;
  url: string;
  tag: string;
  notificacion_id: string;
}

/** Ajustes globales que solo cambia el superadmin (VENTA-09, design.md §20.4). */
export interface Ajustes {
  /** Permite cobrar una unidad por encima del precio establecido, hasta el doble. */
  permitir_aumento: boolean;
}
