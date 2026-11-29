/** Pantalla provisional para rutas que se implementan en fases siguientes. */
export function Provisional({ titulo, fase }: { titulo: string; fase: number }) {
  return (
    <section className="flex flex-col gap-2">
      <h1 className="text-2xl font-bold">{titulo}</h1>
      <p className="text-texto-suave">Esta pantalla llega en la fase {fase}.</p>
    </section>
  );
}
