/**
 * Catálogo único de errores (design.md §9, NFR-04, NFR-11.6).
 * Lo usan la API (estado HTTP + mensaje) y la web (mensaje al usuario).
 */
export const CATALOGO = {
  CREDENCIALES_INVALIDAS: { http: 401, mensaje: 'Usuario o contraseña incorrectos.' },
  NO_AUTENTICADO: { http: 401, mensaje: 'Ingresa para continuar.' },
  TOKEN_EXPIRADO: { http: 401, mensaje: 'Tu sesión expiró. Ingresa de nuevo.' },
  SESION_EXPIRADA: { http: 401, mensaje: 'Tu sesión expiró. Ingresa de nuevo.' },
  USUARIO_INACTIVO: { http: 403, mensaje: 'Tu usuario está desactivado. Habla con el administrador.' },
  CLAVE_PENDIENTE: { http: 403, mensaje: 'Debes cambiar tu contraseña antes de continuar.' },
  SIN_PERMISO: { http: 403, mensaje: 'No tienes permiso para hacer esto.' },
  TURNO_NO_PERMITIDO: { http: 403, mensaje: 'Solo puedes cerrar tu propio turno abierto.' },
  NO_ENCONTRADO: { http: 404, mensaje: 'No se encontró el registro.' },
  SIN_TURNO: { http: 409, mensaje: 'Necesitas abrir un turno primero.' },
  TURNO_YA_ABIERTO: { http: 409, mensaje: 'Ya tienes un turno abierto.' },
  TURNO_CERRADO: { http: 409, mensaje: 'Ese turno ya está cerrado. Registra una devolución en tu turno actual.' },
  TURNO_ABIERTO: { http: 409, mensaje: 'Este usuario tiene un turno abierto. Debe cerrarlo antes de desactivarlo.' },
  PRODUCTO_INACTIVO: { http: 409, mensaje: '«{nombre}» ya no está disponible. Quítalo del carrito.' },
  STOCK_INSUFICIENTE: { http: 409, mensaje: 'No hay suficientes unidades de «{nombre}». Quedan {disponible}.' },
  AJUSTE_SIN_CAMBIO: { http: 409, mensaje: 'El conteo es igual a las existencias actuales.' },
  PRECIO_CAMBIO: { http: 409, mensaje: 'Algunos precios cambiaron. Revisa el nuevo total.' },
  PROMOCION_CAMBIO: { http: 409, mensaje: 'La promoción de un producto cambió. Revisa el nuevo total.' },
  YA_REVISADO: { http: 409, mensaje: 'Otra persona ya resolvió esta solicitud.' },
  ESTADO_INVALIDO: { http: 409, mensaje: 'Esta venta no se puede cambiar en su estado actual.' },
  DEVOLUCION_NO_APLICA: { http: 409, mensaje: 'Esa venta aún se puede anular; solicita la anulación.' },
  ULTIMO_SUPERADMIN: { http: 409, mensaje: 'Debe quedar al menos un superadmin activo.' },
  USUARIO_EXISTE: { http: 409, mensaje: 'Ese usuario ya existe.' },
  VALIDACION: { http: 400, mensaje: 'Revisa los campos marcados.' },
  MONTO_INVALIDO: { http: 400, mensaje: 'El monto debe ser un número entero válido.' },
  ITEMS_INVALIDOS: { http: 400, mensaje: 'Revisa los productos y cantidades del carrito.' },
  CANTIDAD_INVALIDA: { http: 400, mensaje: 'Escribe una cantidad entera de unidades válida.' },
  PROMOCION_INVALIDA: { http: 400, mensaje: 'Cada paquete de la promoción debe costar menos que sus unidades a precio normal.' },
  REBAJA_INVALIDA: { http: 400, mensaje: 'El precio de rebaja debe ser menor que el precio y no puede rebajar más del 40 %.' },
  PAGO_INVALIDO: { http: 400, mensaje: 'Revisa los datos del pago.' },
  PAGO_DUPLICADO: { http: 400, mensaje: 'Ese método de pago ya está agregado.' },
  PAGOS_NO_CUADRAN: { http: 400, mensaje: 'Los pagos no suman el total de la venta.' },
  CLAVE_INVALIDA: { http: 400, mensaje: 'No se pudo registrar la venta. Intenta de nuevo.' },
  CONCEPTO_INVALIDO: { http: 400, mensaje: 'Escribe un concepto de 3 a 120 caracteres.' },
  MOTIVO_REQUERIDO: { http: 400, mensaje: 'Escribe un motivo de 3 a 200 caracteres.' },
  DEVOLUCION_EXCEDE: { http: 400, mensaje: 'La devolución supera el valor de la venta.' },
  SOPORTE_INVALIDO: { http: 400, mensaje: 'La foto no es válida. Intenta con otra imagen.' },
  IMAGEN_INVALIDA: { http: 400, mensaje: 'La foto no es válida. Intenta con otra imagen.' },
  USUARIO_INVALIDO: {
    http: 400,
    mensaje: 'El usuario debe tener de 3 a 30 letras minúsculas, números, punto, guion o guion bajo.',
  },
  USUARIO_INMUTABLE: { http: 400, mensaje: 'El nombre de usuario no se puede cambiar.' },
  NOMBRE_INVALIDO: { http: 400, mensaje: 'Escribe un nombre de 1 a 80 caracteres.' },
  CATEGORIA_INVALIDA: { http: 400, mensaje: 'Escribe una categoría de 1 a 40 caracteres.' },
  PRECIO_INVALIDO: { http: 400, mensaje: 'El precio debe ser un número entero mayor que cero.' },
  CLAVE_CORTA: { http: 400, mensaje: 'La contraseña debe tener al menos 8 caracteres.' },
  CLAVE_IGUAL: { http: 400, mensaje: 'La nueva contraseña debe ser distinta a la actual.' },
  CLAVE_ACTUAL_INCORRECTA: { http: 400, mensaje: 'La contraseña actual no es correcta.' },
  CLAVES_NO_COINCIDEN: { http: 400, mensaje: 'Las contraseñas no coinciden.' },
  CAMPO_REQUERIDO: { http: 400, mensaje: 'Este campo es obligatorio.' },
  RANGO_INVALIDO: { http: 400, mensaje: 'El rango de fechas no es válido (máximo 93 días).' },
  INVENTARIO_INMUTABLE: { http: 400, mensaje: 'Los movimientos de inventario no se pueden modificar.' },
  AUDITORIA_INMUTABLE: { http: 400, mensaje: 'La auditoría no se puede modificar.' },
  DATOS_INVALIDOS: { http: 400, mensaje: 'Hay datos inválidos en el formulario.' },
  INTERNO: { http: 500, mensaje: 'Algo salió mal. Intenta de nuevo.' },
  SIN_CONEXION: { http: 0, mensaje: 'Sin conexión. Revisa tu internet e intenta de nuevo.' },
} as const satisfies Record<string, { http: number; mensaje: string }>;

export type CodigoError = keyof typeof CATALOGO;

export function esCodigoError(valor: unknown): valor is CodigoError {
  return typeof valor === 'string' && Object.hasOwn(CATALOGO, valor);
}

/** Mensaje en español para un código; reemplaza marcadores {clave} con el detalle. */
export function mensajeDe(codigo: string, detalle?: Record<string, unknown> | null): string {
  if (!esCodigoError(codigo)) return CATALOGO.INTERNO.mensaje;
  return CATALOGO[codigo].mensaje.replace(/\{(\w+)\}/g, (_, clave: string) => {
    const valor = detalle?.[clave];
    return typeof valor === 'string' || typeof valor === 'number' ? String(valor) : '';
  });
}

export function httpDe(codigo: CodigoError): number {
  return CATALOGO[codigo].http;
}

/** Forma del cuerpo de error que devuelve la API. */
export interface CuerpoError {
  codigo: CodigoError;
  mensaje: string;
  detalle?: unknown;
}
