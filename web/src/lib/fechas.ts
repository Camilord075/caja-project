/** Fechas de negocio en America/Bogota (REP-02.3, design.md A6). */
export const ZONA = 'America/Bogota';

const dia = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' });
const fecha = new Intl.DateTimeFormat('es-CO', { timeZone: ZONA, day: '2-digit', month: '2-digit', year: 'numeric' });
const fechaHora = new Intl.DateTimeFormat('es-CO', {
  timeZone: ZONA,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});
const hora = new Intl.DateTimeFormat('es-CO', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hour12: true });

/** Día de hoy en Bogotá como AAAA-MM-DD. */
export function hoyBogota(ahora = new Date()): string {
  return dia.format(ahora);
}

/** Día de negocio (AAAA-MM-DD) de un instante ISO. */
export function diaBogota(iso: string): string {
  return dia.format(new Date(iso));
}

export const formatoFecha = (iso: string) => fecha.format(new Date(iso));
export const formatoFechaHora = (iso: string) => fechaHora.format(new Date(iso));
export const formatoHora = (iso: string) => hora.format(new Date(iso));
