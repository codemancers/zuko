import { describe, expect, it } from 'vitest';
import {
  datePresets,
  daysBetween,
  dayOf,
  isPreset,
  momentOf,
  periodLabel,
  resolvePeriod,
  resolveRange,
  REPORT_PRESETS,
  shiftDay,
  spanOfDays,
  todayIn,
  type PresetKey,
} from './date-ranges';

/** 15 Dec 2026, 09:00 UTC — a Tuesday, in the quarter that began in October. */
const NOW = new Date('2026-12-15T09:00:00.000Z');
const KOLKATA = 'Asia/Kolkata'; // +05:30, no daylight saving
const NEW_YORK = 'America/New_York'; // -05:00 in winter, -04:00 in summer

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

describe('what a period is called', () => {
  it('calls a named span by its name', () =>
    expect(periodLabel({ preset: 'qtd' })).toBe('Quarter to date'));
  it('calls a picked span by its days', () =>
    expect(
      periodLabel({ min: '2026-10-01T00:00:00.000Z', max: '2026-12-31T23:59:59.999Z' }),
    ).toContain('–'));
  it('says so when no period is set', () => expect(periodLabel(null)).toBe('Any time'));

  it('knows which kind of period it has', () => {
    expect(isPreset({ preset: 'ytd' })).toBe(true);
    expect(isPreset({ min: 'a', max: 'b' })).toBe(false);
    expect(isPreset(null)).toBe(false);
  });

  it('gives the calendar the instants a period covers', () => {
    const covered = resolvePeriod({ preset: 'today' }, { now: NOW, timeZone: 'UTC' });
    expect(covered).toEqual({ min: '2026-12-15T00:00:00.000Z', max: '2026-12-15T23:59:59.999Z' });
    expect(resolvePeriod(null)).toBeNull();
  });
});

describe('the days a report is read over', () => {
  const range = (preset: PresetKey, timeZone = 'UTC', now = NOW) =>
    resolveRange({ preset }, { now, timeZone });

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

  it('counts today and yesterday as single days', () => {
    expect(range('today')).toMatchObject({ start: '2026-12-15', end: '2026-12-15', days: 1 });
    expect(range('yesterday')).toMatchObject({ start: '2026-12-14', end: '2026-12-14', days: 1 });
  });

  it('counts the last so many days up to and including today', () => {
    expect(range('7d')).toMatchObject({ start: '2026-12-09', end: '2026-12-15', days: 7 });
    expect(range('30d')).toMatchObject({ start: '2026-11-16', end: '2026-12-15', days: 30 });
    expect(range('90d')).toMatchObject({ start: '2026-09-17', end: '2026-12-15', days: 90 });
  });

  it('runs a to-date span from where it began up to today', () => {
    expect(range('mtd')).toMatchObject({ start: '2026-12-01', end: '2026-12-15', days: 15 });
    expect(range('qtd')).toMatchObject({ start: '2026-10-01', end: '2026-12-15', days: 76 });
    expect(range('ytd')).toMatchObject({ start: '2026-01-01', end: '2026-12-15', days: 349 });
  });

  it('starts a quarter at the right month, whichever quarter it is', () => {
    const quarter = (iso: string) => range('qtd', 'UTC', new Date(iso)).start;
    expect(quarter('2026-02-10T12:00:00Z')).toBe('2026-01-01');
    expect(quarter('2026-05-20T12:00:00Z')).toBe('2026-04-01');
    expect(quarter('2026-08-03T12:00:00Z')).toBe('2026-07-01');
    expect(quarter('2026-11-30T12:00:00Z')).toBe('2026-10-01');
  });

  it('reaches back across the turn of a year', () => {
    const newYear = new Date('2027-01-01T09:00:00Z');
    expect(range('yesterday', 'UTC', newYear)).toMatchObject({
      start: '2026-12-31',
      end: '2026-12-31',
    });
    expect(range('7d', 'UTC', newYear)).toMatchObject({ start: '2026-12-26', end: '2027-01-01' });
    expect(range('ytd', 'UTC', newYear)).toMatchObject({ start: '2027-01-01', days: 1 });
  });

  it('takes the days someone picked, in the order they fall', () => {
    const picked = resolveRange(
      { min: '2026-06-30T18:30:00.000Z', max: '2026-06-01T18:29:59.999Z' },
      { now: NOW, timeZone: 'UTC' },
    );
    // The ends are sorted, so a range given the wrong way round still reads forwards.
    expect(picked).toMatchObject({ start: '2026-06-01', end: '2026-06-30', days: 30 });
  });
});

describe('the days just before', () => {
  it('is the same number of days, ending the day before the span begins', () => {
    // Month to date on 22 December is 1–22 December; the 22 days before are 9–30 November.
    const mtd = resolveRange({ preset: 'mtd' }, { now: new Date('2026-12-22T09:00:00Z'), timeZone: 'UTC' });
    expect(mtd).toMatchObject({
      start: '2026-12-01',
      end: '2026-12-22',
      days: 22,
      previousStart: '2026-11-09',
      previousEnd: '2026-11-30',
    });
  });

  it('is the day before, for a single day', () => {
    const today = resolveRange({ preset: 'today' }, { now: NOW, timeZone: 'UTC' });
    expect(today).toMatchObject({ previousStart: '2026-12-14', previousEnd: '2026-12-14' });
  });

  it('is the 30 days before the last 30', () => {
    const month = resolveRange({ preset: '30d' }, { now: NOW, timeZone: 'UTC' });
    expect(month).toMatchObject({
      start: '2026-11-16',
      previousStart: '2026-10-17',
      previousEnd: '2026-11-15',
    });
    expect(daysBetween(month.previousStart, month.previousEnd)).toBe(month.days);
  });

  it('is as long as the span itself, for every preset', () => {
    for (const { key } of REPORT_PRESETS) {
      const span = resolveRange({ preset: key }, { now: NOW, timeZone: 'UTC' });
      expect(daysBetween(span.previousStart, span.previousEnd)).toBe(span.days);
      // It ends the day before the span begins, never overlapping it.
      expect(shiftDay(span.previousEnd, 1)).toBe(span.start);
    }
  });

  it('crosses a year for a quarter to date read in January', () => {
    const qtd = resolveRange({ preset: 'qtd' }, { now: new Date('2027-01-20T09:00:00Z'), timeZone: 'UTC' });
    expect(qtd).toMatchObject({
      start: '2027-01-01',
      end: '2027-01-20',
      days: 20,
      previousStart: '2026-12-12',
      previousEnd: '2026-12-31',
    });
  });
});

describe('a day as the reader’s own timezone counts it', () => {
  it('is the day their clock reads, not the server’s', () => {
    // 19:00Z is already the 16th in Kolkata and still the 15th in New York.
    const evening = new Date('2026-12-15T19:00:00.000Z');
    expect(todayIn(KOLKATA, evening)).toBe('2026-12-16');
    expect(todayIn(NEW_YORK, evening)).toBe('2026-12-15');
    expect(todayIn('UTC', evening)).toBe('2026-12-15');
  });

  it('begins a month by the reader’s calendar', () => {
    const inKolkata = resolveRange({ preset: 'mtd' }, { now: new Date('2026-12-31T19:00:00Z'), timeZone: KOLKATA });
    // Their clock already says 1 January, so month to date is January's first day.
    expect(inKolkata).toMatchObject({ start: '2027-01-01', end: '2027-01-01', days: 1 });
  });

  it('turns a day into the instants it covers, in that timezone', () => {
    expect(spanOfDays('2026-12-15', '2026-12-15', KOLKATA)).toEqual({
      min: '2026-12-14T18:30:00.000Z',
      max: '2026-12-15T18:29:59.999Z',
    });
    expect(spanOfDays('2026-12-15', '2026-12-15', NEW_YORK)).toEqual({
      min: '2026-12-15T05:00:00.000Z',
      max: '2026-12-16T04:59:59.999Z',
    });
  });

  it('follows a timezone across its daylight-saving change', () => {
    // New York is -04:00 in July, so a July day starts at 04:00Z, not 05:00Z.
    expect(spanOfDays('2026-07-15', '2026-07-15', NEW_YORK).min).toBe('2026-07-15T04:00:00.000Z');
    // A span that begins on summer time and ends on winter time keeps each end's own offset.
    expect(spanOfDays('2026-10-22', '2026-11-20', NEW_YORK)).toEqual({
      min: '2026-10-22T04:00:00.000Z',
      max: '2026-11-21T04:59:59.999Z',
    });
  });

  it('reads a picked span by the days it falls on in that timezone', () => {
    // 18:00Z on the 14th is already the 15th in Kolkata.
    const picked = resolveRange(
      { min: '2026-12-14T18:45:00.000Z', max: '2026-12-20T10:00:00.000Z' },
      { timeZone: KOLKATA },
    );
    expect(picked).toMatchObject({ start: '2026-12-15', end: '2026-12-20', days: 6 });
  });
});
