import { Boton } from './Boton';

export interface PaginacionProps {
  pagina: number;
  total: number;
  tamano: number;
  alCambiar: (pagina: number) => void;
}

export function Paginacion({ pagina, total, tamano, alCambiar }: PaginacionProps) {
  const paginas = Math.max(1, Math.ceil(total / tamano));
  if (paginas <= 1) return null;
  return (
    <nav aria-label="Paginación" className="flex items-center justify-between gap-2 py-2">
      <Boton variante="secundario" disabled={pagina <= 1} onClick={() => alCambiar(pagina - 1)}>
        Anterior
      </Boton>
      <span className="text-texto-suave">
        Página {pagina} de {paginas}
      </span>
      <Boton variante="secundario" disabled={pagina >= paginas} onClick={() => alCambiar(pagina + 1)}>
        Siguiente
      </Boton>
    </nav>
  );
}
