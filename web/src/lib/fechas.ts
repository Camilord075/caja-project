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

/** Suma días a una fecha AAAA-MM-DD (sin zonas: es aritmética de calendario). */
export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export interface Rango {
  desde: string;
  hasta: string;
}

/** Atajos del selector de fechas, calculados sobre el día de hoy en Bogotá (REP-02.4). */
export function atajosRango(hoy = hoyBogota()): Record<'hoy' | 'ayer' | 'semana' | 'mes', Rango> {
  const ayer = sumarDias(hoy, -1);
  return {
    hoy: { desde: hoy, hasta: hoy },
    ayer: { desde: ayer, hasta: ayer },
    semana: { desde: sumarDias(hoy, -6), hasta: hoy },
    mes: { desde: `${hoy.slice(0, 8)}01`, hasta: hoy },
  };
}

/** Antigüedad legible: "hace 5 minutos", "hace 3 horas", "hace 1 día" (TURNO-07.2). */
export function haceCuanto(iso: string, ahora = Date.now()): string {
  const minutos = Math.max(0, Math.floor((ahora - new Date(iso).getTime()) / 60_000));
  if (minutos < 60) return `hace ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `hace ${horas} ${horas === 1 ? 'hora' : 'horas'}`;
  const dias = Math.floor(horas / 24);
  return `hace ${dias} ${dias === 1 ? 'día' : 'días'}`;
}
