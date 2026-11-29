/**
 * localStorage tolerante a fallos: en modo privado o con datos bloqueados puede lanzar errores.
 * La app debe funcionar aunque no se pueda guardar nada.
 */
export interface Almacen {
  leer(clave: string): string | null;
  escribir(clave: string, valor: string): void;
  borrar(clave: string): void;
}

export const almacenLocal: Almacen = {
  leer(clave) {
    try {
      return window.localStorage.getItem(clave);
    } catch {
      return null;
    }
  },
  escribir(clave, valor) {
    try {
      window.localStorage.setItem(clave, valor);
    } catch {
      // Sin almacenamiento disponible: se ignora.
    }
  },
  borrar(clave) {
    try {
      window.localStorage.removeItem(clave);
    } catch {
      // Sin almacenamiento disponible: se ignora.
    }
  },
};

export function leerJson<T>(almacen: Almacen, clave: string): T | null {
  const texto = almacen.leer(clave);
  if (!texto) return null;
  try {
    return JSON.parse(texto) as T;
  } catch {
    return null;
  }
}
