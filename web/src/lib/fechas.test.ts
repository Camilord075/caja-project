import { describe, expect, it } from 'vitest';
import { diaBogota, formatoFecha, formatoFechaHora, hoyBogota } from './fechas';

describe('fechas en Bogotá (UTC−5, sin horario de verano)', () => {
  it('hoyBogota usa la zona del negocio, no la UTC', () => {
    // 2026-12-02 03:00 UTC = 2026-12-01 22:00 en Bogotá
    expect(hoyBogota(new Date('2026-12-02T03:00:00Z'))).toBe('2026-12-01');
    expect(hoyBogota(new Date('2026-12-02T05:00:00Z'))).toBe('2026-12-02');
  });

  it('diaBogota convierte un instante ISO al día de negocio', () => {
    expect(diaBogota('2026-12-02T04:59:59Z')).toBe('2026-12-01');
    expect(diaBogota('2026-12-02T05:00:00Z')).toBe('2026-12-02');
  });

  it('formatea en español de Colombia', () => {
    expect(formatoFecha('2026-12-02T15:30:00Z')).toBe('02/12/2026');
    expect(formatoFechaHora('2026-12-02T15:30:00Z').replace(/\u00a0/g, ' ')).toMatch(/^02\/12\/2026,? 10:30 a\. ?m\.$/);
  });
});
