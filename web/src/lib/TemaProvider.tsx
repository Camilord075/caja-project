import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { almacenLocal, type Almacen } from './almacenamiento';
import { CLAVE_TEMA, CONSULTA_OSCURO, aplicarTema, leerPreferencia, resolverTema, type Preferencia, type Tema } from './tema';

interface ContextoTema {
  preferencia: Preferencia;
  /** Tema efectivo en pantalla. */
  tema: Tema;
  elegir(preferencia: Preferencia): void;
}

const Contexto = createContext<ContextoTema | null>(null);

function consulta(): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(CONSULTA_OSCURO) : null;
}

/** ¿El dispositivo prefiere oscuro? Sin matchMedia se asume oscuro, el tema por defecto de @theme. */
function usePrefiereOscuro(): boolean {
  return useSyncExternalStore(
    (avisar) => {
      const mq = consulta();
      mq?.addEventListener('change', avisar);
      return () => mq?.removeEventListener('change', avisar);
    },
    () => consulta()?.matches ?? true,
    () => true,
  );
}

/**
 * Tema de la app (NFR-14.2..4): sigue al dispositivo mientras la preferencia sea "sistema" y
 * recuerda en el dispositivo la elección del usuario. Va por encima del router: cubre también el ingreso.
 */
export function TemaProvider({ almacen = almacenLocal, children }: { almacen?: Almacen; children: ReactNode }) {
  const [preferencia, setPreferencia] = useState<Preferencia>(() => leerPreferencia(almacen));
  const prefiereOscuro = usePrefiereOscuro();
  const tema = resolverTema(preferencia, prefiereOscuro);

  // Antes de pintar, para no mostrar un instante el tema anterior.
  useLayoutEffect(() => aplicarTema(tema), [tema]);

  const elegir = useCallback(
    (p: Preferencia) => {
      almacen.escribir(CLAVE_TEMA, p);
      setPreferencia(p);
    },
    [almacen],
  );

  const valor = useMemo(() => ({ preferencia, tema, elegir }), [preferencia, tema, elegir]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useTema(): ContextoTema {
  const ctx = useContext(Contexto);
  if (!ctx) throw new Error('useTema debe usarse dentro de <TemaProvider>');
  return ctx;
}
