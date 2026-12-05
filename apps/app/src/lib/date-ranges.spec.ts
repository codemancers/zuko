import { describe, expect, it } from 'vitest';
import { datePresets, dayOf, momentOf } from './date-ranges';

describe('date ranges', () => {
  it('fixes each preset to the actual days, from the first moment to the last', () => {
    const now = new Date(2026, 11, 15, 14, 30); // 15 Dec 2026, local
    const byLabel = Object.fromEntries(datePresets(now).map((p) => [p.label, p.span]));
    expect(byLabel['Today']).toEqual({
      min: new Date(2026, 11, 15).toISOString(),
      max: new Date(2026, 11, 15, 23, 59, 59, 999).toISOString(),
    });
    expect(byLabel['Last 7 days'].min).toBe(new Date(2026, 11, 9).toISOString());
    expect(byLabel['This month']).toEqual({
      min: new Date(2026, 11, 1).toISOString(),
      max: new Date(2026, 11, 31, 23, 59, 59, 999).toISOString(),
    });
    expect(byLabel['Last month']).toEqual({
      min: new Date(2026, 10, 1).toISOString(),
      max: new Date(2026, 10, 30, 23, 59, 59, 999).toISOString(),
    });
  });

  it('goes between a day input and a moment, in the reader’s timezone', () => {
    expect(dayOf(momentOf('2026-12-01', 'start'))).toBe('2026-12-01');
    expect(dayOf(momentOf('2026-12-01', 'end'))).toBe('2026-12-01');
    expect(momentOf('2026-12-01', 'end')! > momentOf('2026-12-01', 'start')!).toBe(true);
    expect(momentOf('', 'start')).toBeUndefined();
    expect(dayOf(undefined)).toBe('');
  });
});
