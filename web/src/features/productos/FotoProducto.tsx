/** Foto del producto o, si no tiene, un marcador con la inicial del nombre (PROD-03.5). */
export function FotoProducto({ nombre, url, className = 'size-16' }: { nombre: string; url: string | null; className?: string }) {
  if (url) {
    return <img src={url} alt={`Foto de ${nombre}`} loading="lazy" decoding="async" className={`${className} shrink-0 rounded-lg bg-superficie-3 object-cover`} />;
  }
  return (
    <span className={`${className} flex shrink-0 items-center justify-center rounded-lg border border-linea bg-superficie-3 text-2xl font-semibold text-texto-tenue`}>
      <span aria-hidden="true">{nombre.trim().charAt(0).toUpperCase() || '?'}</span>
    </span>
  );
}
