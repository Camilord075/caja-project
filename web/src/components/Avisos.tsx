import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

type TipoAviso = 'exito' | 'error' | 'info';

interface Aviso {
  id: number;
  tipo: TipoAviso;
  texto: string;
}

interface ContextoAvisos {
  mostrar: (tipo: TipoAviso, texto: string) => void;
}

const Contexto = createContext<ContextoAvisos | null>(null);

const DURACION_MS = { exito: 4000, info: 4000, error: 6000 } as const;
const ESTILO = {
  exito: 'bg-exito-suave text-exito border-exito',
  info: 'bg-marca-suave text-marca-oscura border-marca',
  error: 'bg-peligro-suave text-peligro border-peligro',
} as const;

/**
 * Avisos breves anunciados a lectores de pantalla (NFR-05.2):
 * éxito e información en role="status" (polite) y errores en role="alert" (assertive).
 */
export function Avisos({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const siguiente = useRef(1);

  const mostrar = useCallback((tipo: TipoAviso, texto: string) => {
    const id = siguiente.current++;
    setAvisos((a) => [...a, { id, tipo, texto }]);
    setTimeout(() => setAvisos((a) => a.filter((x) => x.id !== id)), DURACION_MS[tipo]);
  }, []);

  const valor = useMemo(() => ({ mostrar }), [mostrar]);
  const lista = (filtro: (a: Aviso) => boolean) =>
    avisos.filter(filtro).map((a) => (
      <p key={a.id} className={`rounded-xl border px-4 py-3 font-medium shadow-lg shadow-black/15 dark:shadow-black/40 ${ESTILO[a.tipo]}`}>
        {a.texto}
      </p>
    ));

  return (
    <Contexto.Provider value={valor}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] mx-auto flex max-w-md flex-col gap-2 px-4 lg:bottom-6">
        <div role="status" aria-live="polite" className="flex flex-col gap-2">
          {lista((a) => a.tipo !== 'error')}
        </div>
        <div role="alert" aria-live="assertive" className="flex flex-col gap-2">
          {lista((a) => a.tipo === 'error')}
        </div>
      </div>
    </Contexto.Provider>
  );
}

export function useAvisos(): ContextoAvisos {
  const ctx = useContext(Contexto);
  if (!ctx) throw new Error('useAvisos debe usarse dentro de <Avisos>');
  return ctx;
}
