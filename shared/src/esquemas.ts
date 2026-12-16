/**
 * Esquemas de validación compartidos entre los formularios (web) y la API (NFR-11.7).
 * Cada mensaje de error es un código del catálogo (errores.ts).
 */
import { z } from 'zod';
import { esCodigoError, mensajeDe, type CodigoError } from './errores';
import { esPrecioEspecialValido } from './rebajas';
import { CANTIDAD_ESCALA_MAX, CANTIDAD_ESCALA_MIN, LLEVA_MAX, LLEVA_MIN, MAX_FILAS_ESCALA, type Promocion } from './promociones';
import { METODOS_PAGO, MAX_PAGOS, MAX_REFERENCIA, SUBTIPOS_TRANSFERENCIA } from './pagos';
import { USUARIO_REGEX, normalizarUsuario } from './usuario';

const e = (codigo: CodigoError) => ({ error: codigo });

export const ROLES = ['cajero', 'admin', 'superadmin'] as const;
export const TIPOS_MOVIMIENTO = ['ingreso', 'egreso'] as const;
const RUTA_ARCHIVO = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(webp|jpg)$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_DIAS_RANGO = 93;

const uuid = z.uuid(e('DATOS_INVALIDOS'));
const montoNoNegativo = z.number(e('MONTO_INVALIDO')).int(e('MONTO_INVALIDO')).min(0, e('MONTO_INVALIDO')).max(Number.MAX_SAFE_INTEGER, e('MONTO_INVALIDO'));
const montoPositivo = montoNoNegativo.min(1, e('MONTO_INVALIDO'));
const textoRecortado = (min: number, max: number, codigo: CodigoError) =>
  z.string(e(codigo)).trim().min(min, e(codigo)).max(max, e(codigo));
const motivo = textoRecortado(3, 200, 'MOTIVO_REQUERIDO');
/** Unidades de inventario (INV-02): enteros de 0 a 99.999. */
export const MAX_UNIDADES_INVENTARIO = 99_999;
const unidades = (min: number) =>
  z.number(e('CANTIDAD_INVALIDA')).int(e('CANTIDAD_INVALIDA')).min(min, e('CANTIDAD_INVALIDA')).max(MAX_UNIDADES_INVENTARIO, e('CANTIDAD_INVALIDA'));
const claveNueva = z.string(e('CLAVE_CORTA')).min(8, e('CLAVE_CORTA')).max(72, e('DATOS_INVALIDOS'));

// ---------- Autenticación ----------
export const esquemaLogin = z.object({
  usuario: z.string(e('CAMPO_REQUERIDO')).trim().min(1, e('CAMPO_REQUERIDO')),
  clave: z.string(e('CAMPO_REQUERIDO')).min(1, e('CAMPO_REQUERIDO')),
});

export const esquemaRefrescar = z.object({ refresh_token: z.string().min(1, e('SESION_EXPIRADA')) });

export const esquemaCambiarClave = z
  .object({ actual: z.string(e('CAMPO_REQUERIDO')).min(1, e('CAMPO_REQUERIDO')), nueva: claveNueva })
  .refine((d) => d.nueva !== d.actual, { error: 'CLAVE_IGUAL', path: ['nueva'] });

// ---------- Turnos ----------
export const esquemaAbrirTurno = z.object({ base: montoNoNegativo });
export const esquemaCerrarTurno = z.object({ contado: montoNoNegativo });

// ---------- Ventas ----------
/**
 * Línea del carrito: `precio` es el precio establecido que vio el cliente; `rebaja`, el precio cobrado si es distinto:
 * una rebaja (VENTA-08) o un aumento (VENTA-09). La API no conoce el ajuste del aumento: deja pasar hasta el doble
 * y la base decide (design.md §20.4).
 */
export const esquemaItemVenta = z
  .object({
    producto_id: uuid,
    cantidad: z.number(e('ITEMS_INVALIDOS')).int(e('ITEMS_INVALIDOS')).min(1, e('ITEMS_INVALIDOS')).max(999, e('ITEMS_INVALIDOS')),
    precio: montoPositivo,
    rebaja: z.number(e('REBAJA_INVALIDA')).int(e('REBAJA_INVALIDA')).nullish(),
    /** Total que el cliente espera para la línea (PROMO-03.5); el servidor lo recalcula. */
    subtotal: montoPositivo.optional(),
  })
  .refine((i) => i.rebaja == null || esPrecioEspecialValido(i.precio, i.rebaja, true), { error: 'REBAJA_INVALIDA', path: ['rebaja'] });

/** Clave de una línea: producto + precio cobrado (VENTA-08.4). */
export const claveLineaVenta = (i: { producto_id: string; rebaja?: number | null }) => `${i.producto_id}:${i.rebaja ?? 'fijo'}`;

// ---------- Ajustes globales (VENTA-09.2, design.md §20.4) ----------
export const esquemaAjustes = z.object({ permitir_aumento: z.boolean(e('DATOS_INVALIDOS')) }, e('DATOS_INVALIDOS'));

// ---------- Promociones (PROMO-01, design.md §18.5) ----------
// La validez de los precios contra el precio establecido la revisa el servidor (interno.validar_promocion).
const enteroPromo = (min: number, max: number) =>
  z.number(e('PROMOCION_INVALIDA')).int(e('PROMOCION_INVALIDA')).min(min, e('PROMOCION_INVALIDA')).max(max, e('PROMOCION_INVALIDA'));
const filaEscala = z.object({
  cantidad: enteroPromo(CANTIDAD_ESCALA_MIN, CANTIDAD_ESCALA_MAX),
  precio: enteroPromo(1, Number.MAX_SAFE_INTEGER),
});
const activa = z.boolean(e('PROMOCION_INVALIDA'));

export const esquemaPromocion = z
  .discriminatedUnion(
    'tipo',
    [
      z
        .object({ tipo: z.literal('lleva_paga'), lleva: enteroPromo(LLEVA_MIN, LLEVA_MAX), paga: enteroPromo(1, LLEVA_MAX - 1), activa })
        .refine((p) => p.paga < p.lleva, { error: 'PROMOCION_INVALIDA', path: ['paga'] }),
      z
        .object({ tipo: z.literal('escala'), escala: z.array(filaEscala, e('PROMOCION_INVALIDA')).min(1, e('PROMOCION_INVALIDA')).max(MAX_FILAS_ESCALA, e('PROMOCION_INVALIDA')), activa })
        .refine((p) => new Set(p.escala.map((f) => f.cantidad)).size === p.escala.length, { error: 'PROMOCION_INVALIDA', path: ['escala'] }),
    ],
    e('PROMOCION_INVALIDA'),
  )
  .transform(
    (p): Promocion =>
      p.tipo === 'lleva_paga'
        ? { tipo: 'lleva_paga', lleva: p.lleva, paga: p.paga, escala: null, activa: p.activa }
        : { tipo: 'escala', lleva: null, paga: null, escala: [...p.escala].sort((a, b) => a.cantidad - b.cantidad), activa: p.activa },
  );

export const esquemaPago = z
  .object({
    metodo: z.enum(METODOS_PAGO, e('PAGO_INVALIDO')),
    subtipo: z.enum(SUBTIPOS_TRANSFERENCIA, e('PAGO_INVALIDO')).nullish(),
    monto: montoPositivo,
    referencia: z.string(e('PAGO_INVALIDO')).trim().max(MAX_REFERENCIA, e('PAGO_INVALIDO')).nullish(),
  })
  .refine((p) => (p.metodo === 'transferencia') === Boolean(p.subtipo), { error: 'PAGO_INVALIDO', path: ['subtipo'] });

export const esquemaRegistrarVenta = z
  .object({
    clave: uuid,
    items: z.array(esquemaItemVenta).min(1, e('ITEMS_INVALIDOS')).max(100, e('ITEMS_INVALIDOS')),
    pagos: z.array(esquemaPago).min(1, e('PAGO_INVALIDO')).max(MAX_PAGOS, e('PAGO_INVALIDO')),
  })
  .refine((v) => new Set(v.items.map(claveLineaVenta)).size === v.items.length, {
    error: 'ITEMS_INVALIDOS',
    path: ['items'],
  })
  .refine((v) => new Set(v.pagos.map((p) => `${p.metodo}:${p.subtipo ?? ''}`)).size === v.pagos.length, {
    error: 'PAGO_DUPLICADO',
    path: ['pagos'],
  });

export const esquemaMotivo = z.object({ motivo });

export const esquemaResolverAnulacion = z
  .object({ aprobar: z.boolean(e('DATOS_INVALIDOS')), motivo_rechazo: motivo.nullish() })
  .refine((d) => d.aprobar || Boolean(d.motivo_rechazo), { error: 'MOTIVO_REQUERIDO', path: ['motivo_rechazo'] });

// ---------- Movimientos ----------
export const esquemaMovimiento = z.object({
  tipo: z.enum(TIPOS_MOVIMIENTO, e('DATOS_INVALIDOS')),
  concepto: textoRecortado(3, 120, 'CONCEPTO_INVALIDO'),
  monto: montoPositivo,
  metodo: z.enum(METODOS_PAGO, e('DATOS_INVALIDOS')),
  soporte_path: z.string().regex(RUTA_ARCHIVO, e('SOPORTE_INVALIDO')).nullish(),
  venta_devuelta_id: uuid.nullish(),
});

export const esquemaRevisarMovimiento = z
  .object({ aprobar: z.boolean(e('DATOS_INVALIDOS')), motivo: motivo.nullish() })
  .refine((d) => d.aprobar || Boolean(d.motivo), { error: 'MOTIVO_REQUERIDO', path: ['motivo'] });

// ---------- Productos ----------
export const esquemaProducto = z.object({
  id: uuid.optional(),
  nombre: textoRecortado(1, 80, 'NOMBRE_INVALIDO'),
  categoria: textoRecortado(1, 40, 'CATEGORIA_INVALIDA'),
  precio: z.number(e('PRECIO_INVALIDO')).int(e('PRECIO_INVALIDO')).min(1, e('PRECIO_INVALIDO')).max(Number.MAX_SAFE_INTEGER, e('PRECIO_INVALIDO')),
  activo: z.boolean(e('DATOS_INVALIDOS')).default(true),
  /** Solo al crear (INV-01.2): se registran como una entrada. Las existencias nunca se escriben con el producto. */
  existencias_iniciales: unidades(0).optional(),
});

export const esquemaActualizarProducto = esquemaProducto
  .omit({ id: true, existencias_iniciales: true })
  .extend({ activo: z.boolean(e('DATOS_INVALIDOS')) })
  .partial()
  .strict()
  .refine((d) => Object.keys(d).length > 0, { error: 'DATOS_INVALIDOS' });

// ---------- Inventario (INV-02) ----------
export const esquemaEntrada = z.object({
  producto_id: uuid,
  cantidad: unidades(1),
  nota: z
    .string(e('DATOS_INVALIDOS'))
    .trim()
    .max(200, e('DATOS_INVALIDOS'))
    .optional()
    .transform((n) => n || undefined),
});

export const esquemaAjuste = z.object({
  producto_id: uuid,
  conteo: unidades(0),
  motivo,
});

// ---------- Usuarios ----------
const usuario = z
  .string(e('USUARIO_INVALIDO'))
  .transform(normalizarUsuario)
  .pipe(z.string().regex(USUARIO_REGEX, e('USUARIO_INVALIDO')));

export const esquemaCrearUsuario = z.object({
  usuario,
  nombre: textoRecortado(1, 80, 'NOMBRE_INVALIDO'),
  rol: z.enum(ROLES, e('DATOS_INVALIDOS')),
  clave: claveNueva,
});

export const esquemaActualizarUsuario = z
  .object({
    nombre: textoRecortado(1, 80, 'NOMBRE_INVALIDO').optional(),
    rol: z.enum(ROLES, e('DATOS_INVALIDOS')).optional(),
    activo: z.boolean(e('DATOS_INVALIDOS')).optional(),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, { error: 'DATOS_INVALIDOS' });

export const esquemaRestablecerClave = z.object({ clave: claveNueva });

// ---------- Consultas ----------
const fecha = z.string(e('RANGO_INVALIDO')).regex(FECHA, e('RANGO_INVALIDO'));
const diasEntre = (desde: string, hasta: string) =>
  (Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000;

export const esquemaRango = z
  .object({ desde: fecha, hasta: fecha })
  .refine((r) => !Number.isNaN(diasEntre(r.desde, r.hasta)), { error: 'RANGO_INVALIDO', path: ['desde'] })
  .refine((r) => diasEntre(r.desde, r.hasta) >= 0 && diasEntre(r.desde, r.hasta) < MAX_DIAS_RANGO, {
    error: 'RANGO_INVALIDO',
    path: ['desde'],
  });

export const esquemaPagina = z.coerce.number().int().min(1).catch(1);

// ---------- Utilidades ----------
/** Convierte un error de zod en { campo: mensaje en español } para mostrar junto a cada campo. */
export function erroresDeCampos(error: z.ZodError): Record<string, string> {
  const campos: Record<string, string> = {};
  for (const issue of error.issues) {
    const campo = issue.path.length ? issue.path.join('.') : '_';
    campos[campo] ??= mensajeDe(esCodigoError(issue.message) ? issue.message : 'DATOS_INVALIDOS');
  }
  return campos;
}

// ---------- Notificaciones (NOTIF, design.md §19.5) ----------
const base64url = (min: number, max: number) =>
  z.string(e('DATOS_INVALIDOS')).min(min, e('DATOS_INVALIDOS')).max(max, e('DATOS_INVALIDOS')).regex(/^[A-Za-z0-9_-]+$/, e('DATOS_INVALIDOS'));
const endpointPush = z.string(e('DATOS_INVALIDOS')).max(1000, e('DATOS_INVALIDOS')).regex(/^https:\/\/[^\s]+$/, e('DATOS_INVALIDOS'));

/** Suscripción de PushManager tal como la serializa el navegador (`subscription.toJSON()`). */
export const esquemaSuscripcionPush = z.object({
  endpoint: endpointPush,
  keys: z.object({ p256dh: base64url(80, 100), auth: base64url(16, 30) }),
});
export const esquemaQuitarSuscripcion = z.object({ endpoint: endpointPush });
export const MAX_IDS_LEIDAS = 50;
export const esquemaMarcarLeidas = z.object({ ids: z.array(uuid).min(1, e('DATOS_INVALIDOS')).max(MAX_IDS_LEIDAS, e('DATOS_INVALIDOS')).optional() });

/** Primer código de error de un ZodError (para la respuesta { codigo }). */
export function codigoDeZod(error: z.ZodError): CodigoError {
  const codigo = error.issues[0]?.message;
  return esCodigoError(codigo) ? codigo : 'DATOS_INVALIDOS';
}

export type DatosLogin = z.infer<typeof esquemaLogin>;
export type DatosCambiarClave = z.infer<typeof esquemaCambiarClave>;
export type DatosRegistrarVenta = z.infer<typeof esquemaRegistrarVenta>;
export type DatosMovimiento = z.infer<typeof esquemaMovimiento>;
export type DatosProducto = z.infer<typeof esquemaProducto>;
export type DatosPromocion = z.input<typeof esquemaPromocion>;
export type DatosEntrada = z.infer<typeof esquemaEntrada>;
export type DatosAjuste = z.infer<typeof esquemaAjuste>;
/** Lo que envía el cliente (antes de recortar la nota). */
export type EntradaNueva = z.input<typeof esquemaEntrada>;
export type DatosCrearUsuario = z.infer<typeof esquemaCrearUsuario>;
export type DatosActualizarUsuario = z.infer<typeof esquemaActualizarUsuario>;
export type DatosSuscripcionPush = z.infer<typeof esquemaSuscripcionPush>;
