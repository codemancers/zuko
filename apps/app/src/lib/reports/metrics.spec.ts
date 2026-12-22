import { rangeRequest } from './metrics';

const NOW = new Date('2026-12-22T09:00:00.000Z');

describe('what the backend is asked for', () => {
  it('sends whole days and the timezone they are days in, never a preset', () => {
    expect(rangeRequest({ preset: 'mtd' }, { now: NOW, timeZone: 'Asia/Kolkata' })).toEqual({
      start: '2026-12-01',
      end: '2026-12-22',
      previous_start: '2026-11-09',
      previous_end: '2026-11-30',
      timezone: 'Asia/Kolkata',
    });
  });

  it('sends the days someone picked, as their own timezone counts them', () => {
    // 18:45Z on the 14th is already the 15th in Kolkata.
    expect(
      rangeRequest(
        { min: '2026-12-14T18:45:00.000Z', max: '2026-12-20T10:00:00.000Z' },
        { now: NOW, timeZone: 'Asia/Kolkata' },
      ),
    ).toMatchObject({ start: '2026-12-15', end: '2026-12-20' });
  });

  it('sends both ends of the previous window or neither of them', () => {
    const asked = rangeRequest({ preset: '7d' }, { now: NOW, timeZone: 'UTC' });
    expect(asked.previous_start).toBe('2026-12-09');
    expect(asked.previous_end).toBe('2026-12-15');

    const alone = rangeRequest({ preset: '7d' }, { now: NOW, timeZone: 'UTC', compare: false });
    expect(alone).toEqual({ start: '2026-12-16', end: '2026-12-22', timezone: 'UTC' });
    expect('previous_start' in alone).toBe(false);
    expect('previous_end' in alone).toBe(false);
  });

  it('falls back to the reader’s own timezone', () => {
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(rangeRequest({ preset: 'today' }, { now: NOW }).timezone).toBe(here);
  });
});
