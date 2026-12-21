import { describe, expect, it } from 'vitest';
import {
  datePresets,
  dayOf,
  isPreset,
  momentOf,
  monthName,
  periodLabel,
  resolvePeriod,
  resolvePreset,
  REPORT_PRESETS,
  type PresetKey,
} from './date-ranges';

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

describe('the spans a report offers', () => {
  // 15 Dec 2026, in the quarter that began in October.
  const now = new Date(2026, 11, 15, 14, 30);
  const from = (y: number, m: number, d: number) => new Date(y, m, d).toISOString();
  const to = (y: number, m: number, d: number) => new Date(y, m, d, 23, 59, 59, 999).toISOString();
  const resolved = (key: PresetKey) => resolvePreset(key, now);

  it('offers every span a report is read over, each under a name', () => {
    expect(REPORT_PRESETS.map((preset) => preset.key)).toEqual([
      'today',
      'yesterday',
      '7d',
      '30d',
      '90d',
      'mtd',
      'qtd',
      'ytd',
    ]);
  });

  it('counts today and yesterday as whole days', () => {
    expect(resolved('today')).toEqual({ min: from(2026, 11, 15), max: to(2026, 11, 15) });
    expect(resolved('yesterday')).toEqual({ min: from(2026, 11, 14), max: to(2026, 11, 14) });
  });

  it('counts the last so many days up to and including today', () => {
    expect(resolved('7d').min).toBe(from(2026, 11, 9));
    expect(resolved('30d').min).toBe(from(2026, 10, 16));
    expect(resolved('90d').min).toBe(from(2026, 8, 17));
    expect(resolved('7d').max).toBe(to(2026, 11, 15));
  });

  it('runs a to-date span from where it began up to today, not to the end of the period', () => {
    expect(resolved('mtd')).toEqual({ min: from(2026, 11, 1), max: to(2026, 11, 15) });
    expect(resolved('qtd')).toEqual({ min: from(2026, 9, 1), max: to(2026, 11, 15) });
    expect(resolved('ytd')).toEqual({ min: from(2026, 0, 1), max: to(2026, 11, 15) });
  });

  it('starts a quarter at the right month, whichever quarter it is', () => {
    expect(resolvePreset('qtd', new Date(2026, 1, 10)).min).toBe(from(2026, 0, 1));
    expect(resolvePreset('qtd', new Date(2026, 7, 3)).min).toBe(from(2026, 6, 1));
    expect(resolvePreset('qtd', new Date(2026, 4, 20)).min).toBe(from(2026, 3, 1));
  });

  it('crosses the turn of a year without landing in the one before', () => {
    const newYear = new Date(2027, 0, 1, 9);
    expect(resolvePreset('yesterday', newYear).min).toBe(from(2026, 11, 31));
    expect(resolvePreset('ytd', newYear).min).toBe(from(2027, 0, 1));
  });
});

describe('a report\'s period', () => {
  const now = new Date(2026, 11, 15, 14, 30);
  const picked = {
    min: new Date(2026, 5, 1).toISOString(),
    max: new Date(2026, 5, 30, 23, 59, 59, 999).toISOString(),
  };

  it('works a named span out when the report is read, not when it was written', () => {
    // The same saved report, read in two quarters, covers two different quarters.
    expect(resolvePeriod({ preset: 'qtd' }, now)?.min).toBe(new Date(2026, 9, 1).toISOString());
    expect(resolvePeriod({ preset: 'qtd' }, new Date(2027, 1, 2))?.min).toBe(
      new Date(2027, 0, 1).toISOString(),
    );
  });

  it('leaves days someone picked exactly where they put them', () => {
    expect(resolvePeriod(picked, now)).toEqual(picked);
    expect(resolvePeriod(picked, new Date(2030, 0, 1))).toEqual(picked);
  });

  it('is nothing when no period is set', () => expect(resolvePeriod(null, now)).toBeNull());

  it('knows which kind of period it has', () => {
    expect(isPreset({ preset: 'ytd' })).toBe(true);
    expect(isPreset(picked)).toBe(false);
    expect(isPreset(null)).toBe(false);
  });

  it('calls a named span by its name and a picked one by its days', () => {
    expect(periodLabel({ preset: 'qtd' })).toBe('Quarter to date');
    expect(periodLabel(picked)).toContain('–');
    expect(periodLabel(null)).toBe('Any time');
  });

  it('names a month the way the rest of a report names it', () => {
    const september = new Date(2026, 8, 1);
    expect(monthName(september)).toBe(
      new Intl.DateTimeFormat(undefined, { month: 'short' }).format(september),
    );
  });
});
