import { Boton } from './Boton';

export function ErrorCarga({ mensaje, alReintentar }: { mensaje: string; alReintentar?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-peligro bg-peligro-suave p-4 text-center">
      <p role="alert" className="font-medium text-peligro">
        {mensaje}
      </p>
      {alReintentar && (
        <Boton variante="secundario" onClick={alReintentar}>
          Reintentar
        </Boton>
      )}
    </div>
  );
}
