/**
 * Fechas de negocio en Bogotá (REP-02.3). Colombia no tiene horario de verano: el desfase es fijo en -05:00
 * (design.md A6), así que el día AAAA-MM-DD va de AAAA-MM-DDT00:00-05:00 al día siguiente.
 */
export function inicioDia(fecha: string): string {
  return `${fecha}T00:00:00-05:00`;
}

export function finDiaExclusivo(fecha: string): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return `${d.toISOString().slice(0, 10)}T00:00:00-05:00`;
}
