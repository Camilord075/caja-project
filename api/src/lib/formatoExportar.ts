/** Fecha y hora en Bogotá como texto dd/mm/aaaa hh:mm (24 h) para Excel (REP-04.2). */
const partes = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/Bogota',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function fechaTexto(iso: string | null | undefined): string {
  if (!iso) return '';
  const p = Object.fromEntries(partes.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}
