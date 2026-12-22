/** A span of time as the two ends a filter holds: ISO timestamps, both included. */
export interface DateSpan {
  min: string;
  max: string;
}

const startOfDay = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate());
const endOfDay = (day: Date) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59, 59, 999);

const span = (from: Date, to: Date): DateSpan => ({
  min: startOfDay(from).toISOString(),
  max: endOfDay(to).toISOString(),
});

/**
 * The quick choices for a date filter, worked out from `now` in the reader's timezone. Each is
 * fixed to the actual days when picked, so a shared link shows the same days whenever it is opened.
 */
export function datePresets(now: Date = new Date()): { label: string; span: DateSpan }[] {
  const year = now.getFullYear();
  const month = now.getMonth();
  return [
    { label: 'Today', span: span(now, now) },
    { label: 'Last 7 days', span: span(new Date(year, month, now.getDate() - 6), now) },
    { label: 'This month', span: span(new Date(year, month, 1), new Date(year, month + 1, 0)) },
    { label: 'Last month', span: span(new Date(year, month - 1, 1), new Date(year, month, 0)) },
  ];
}

/** The spans a report offers, named rather than fixed, so a saved report keeps following time. */
export type PresetKey =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | '90d'
  | 'mtd'
  | 'qtd'
  | 'ytd';

/** What a report's date filter holds: a span that moves with time, or two days someone picked. */
export type Period = { preset: PresetKey } | DateSpan;

export const REPORT_PRESETS: { key: PresetKey; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: '7d', label: 'Last 7 days' },
  { key: '30d', label: 'Last 30 days' },
  { key: '90d', label: 'Last 90 days' },
  { key: 'mtd', label: 'Month to date' },
  { key: 'qtd', label: 'Quarter to date' },
  { key: 'ytd', label: 'Year to date' },
];

/** Whether a period is a named span rather than two days someone picked. */
export function isPreset(period: Period | null | undefined): period is { preset: PresetKey } {
  return !!period && 'preset' in period;
}

/** The days a period covers as instants, for the calendar and the button. */
export function resolvePeriod(period: Period | null | undefined, at: ReadAt = {}): DateSpan | null {
  if (!period) return null;
  const { start, end } = resolveRange(period, at);
  return spanOfDays(start, end, at.timeZone);
}

/** What a period is called: the name of its span, or the days it was fixed to. */
export function periodLabel(period: Period | null | undefined): string {
  if (!period) return 'Any time';
  if (isPreset(period)) {
    return REPORT_PRESETS.find((preset) => preset.key === period.preset)?.label ?? 'Any time';
  }
  return spanDays(period);
}

/** A month as every part of a report writes it, so the filter and an axis agree. */
export function monthName(date: Date): string {
  return new Intl.DateTimeFormat(undefined, { month: 'short' }).format(date);
}

const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

/** The days a span covers, written out: one day, or the two ends of it. */
export function spanDays(span: DateSpan | null): string {
  if (!span?.min || !span?.max) return 'Any time';
  const from = new Date(span.min);
  const to = new Date(span.max);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return 'Any time';
  return dayOf(span.min) === dayOf(span.max)
    ? dayFormat.format(from)
    : `${dayFormat.format(from)} – ${dayFormat.format(to)}`;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** An ISO timestamp as the `YYYY-MM-DD` a date input holds, in the reader's timezone. */
export function dayOf(iso: string | undefined): string {
  if (!iso) return '';
  const time = new Date(iso);
  return Number.isNaN(time.getTime())
    ? ''
    : `${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())}`;
}

/** The first or last moment of a `YYYY-MM-DD` day in the reader's timezone, as an ISO timestamp. */
export function momentOf(day: string, end: 'start' | 'end'): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return undefined;
  const [year, month, date] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])];
  const time =
    end === 'start'
      ? new Date(year, month, date)
      : new Date(year, month, date, 23, 59, 59, 999);
  return Number.isNaN(time.getTime()) ? undefined : time.toISOString();
}

/**
 * A report is read over whole days in the reader's own timezone, and the days are what the
 * backend is told: it turns them into UTC bounds and counts. So the day a period begins and ends
 * on is worked out here, in the timezone the reader is in, not the one the server happens to be.
 */

/** A day as a report writes it: `YYYY-MM-DD`, in some timezone. */
export type Day = string;

/** A wall-clock reading: what a clock in some timezone says at an instant. */
interface Wall {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const clock = (timeZone: string | undefined) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

/** What a clock in `timeZone` reads at this instant. */
function wallAt(instant: Date, timeZone?: string): Wall {
  const parts = Object.fromEntries(
    clock(timeZone)
      .formatToParts(instant)
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, Number(part.value)]),
  ) as unknown as Wall;
  // Midnight reads as hour 24 in some locales; it is the start of the day either way.
  return { ...parts, hour: parts.hour % 24 };
}

/** How far `timeZone` is ahead of UTC at this instant, in milliseconds. */
function offsetAt(instant: Date, timeZone?: string): number {
  const wall = wallAt(instant, timeZone);
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
  return asUtc - (instant.getTime() - instant.getMilliseconds());
}

/**
 * The instant at which a clock in `timeZone` reads this wall-clock time. The offset is read
 * twice — once from the guess, once from the corrected instant — so a day that begins on the far
 * side of a daylight-saving change still resolves to the right moment.
 */
function instantOf(wall: Wall & { ms: number }, timeZone?: string): Date {
  const guess = Date.UTC(
    wall.year,
    wall.month - 1,
    wall.day,
    wall.hour,
    wall.minute,
    wall.second,
    wall.ms,
  );
  const once = guess - offsetAt(new Date(guess), timeZone);
  return new Date(guess - offsetAt(new Date(once), timeZone));
}

const asDay = ({ year, month, day }: { year: number; month: number; day: number }): Day =>
  `${year}-${pad(month)}-${pad(day)}`;

/** The day it is in a timezone, as its own clock reads it. */
export function todayIn(timeZone?: string, now: Date = new Date()): Day {
  return asDay(wallAt(now, timeZone));
}

/** The day an instant falls on in a timezone. */
export function dayIn(iso: string, timeZone?: string): Day {
  return asDay(wallAt(new Date(iso), timeZone));
}

/** A day some number of days from another, counted by the calendar. */
export function shiftDay(day: Day, by: number): Day {
  const [year, month, date] = day.split('-').map(Number);
  const moved = new Date(Date.UTC(year, month - 1, date + by));
  return asDay({
    year: moved.getUTCFullYear(),
    month: moved.getUTCMonth() + 1,
    day: moved.getUTCDate(),
  });
}

/** How many days a span covers, both ends counted. */
export function daysBetween(start: Day, end: Day): number {
  const at = (day: Day) => {
    const [year, month, date] = day.split('-').map(Number);
    return Date.UTC(year, month - 1, date);
  };
  return Math.round((at(end) - at(start)) / 86_400_000) + 1;
}

/** The first and last day a named span covers, in the timezone the reader is in. */
export function presetDays(key: PresetKey, today: Day): [Day, Day] {
  const [year, month] = today.split('-').map(Number);
  const firstOf = (m: number) => asDay({ year, month: m, day: 1 });
  switch (key) {
    case 'today':
      return [today, today];
    case 'yesterday':
      return [shiftDay(today, -1), shiftDay(today, -1)];
    case '7d':
      return [shiftDay(today, -6), today];
    case '30d':
      return [shiftDay(today, -29), today];
    case '90d':
      return [shiftDay(today, -89), today];
    case 'mtd':
      return [firstOf(month), today];
    case 'qtd':
      return [firstOf(Math.floor((month - 1) / 3) * 3 + 1), today];
    case 'ytd':
      return [`${year}-01-01`, today];
  }
}

/** A period as the backend is told it: whole days, and the days just before them to compare with. */
export interface ReportRange {
  start: Day;
  end: Day;
  /** How many days the span covers, both ends counted. */
  days: number;
  /** The same number of days, ending the day before the span begins. */
  previousStart: Day;
  previousEnd: Day;
}

/** Where and when a period is being read from: a reader's clock and their timezone. */
export interface ReadAt {
  now?: Date;
  timeZone?: string;
}

/**
 * The days a period covers and the days to compare them with. A named span is worked out when
 * the report is read, so a saved "Quarter to date" keeps meaning this quarter; days someone
 * picked stay where they were put. The period before is the same number of days ending the day
 * before this one begins: month to date on 22 December is 1–22 December, against 9–30 November.
 */
export function resolveRange(period: Period, at: ReadAt = {}): ReportRange {
  const { now = new Date(), timeZone } = at;
  const [start, end] = isPreset(period)
    ? presetDays(period.preset, todayIn(timeZone, now))
    : ([dayIn(period.min, timeZone), dayIn(period.max, timeZone)].sort() as [Day, Day]);
  const days = daysBetween(start, end);
  return {
    start,
    end,
    days,
    previousStart: shiftDay(start, -days),
    previousEnd: shiftDay(start, -1),
  };
}

/** The first moment of a day in a timezone, as a UTC instant. */
const dayStarts = (day: Day, timeZone?: string) => {
  const [year, month, date] = day.split('-').map(Number);
  return instantOf({ year, month, day: date, hour: 0, minute: 0, second: 0, ms: 0 }, timeZone);
};

/** The last moment of a day in a timezone, as a UTC instant. */
const dayEnds = (day: Day, timeZone?: string) => {
  const [year, month, date] = day.split('-').map(Number);
  return instantOf({ year, month, day: date, hour: 23, minute: 59, second: 59, ms: 999 }, timeZone);
};

/** A span of days as the two instants it covers, for anything that works in instants. */
export function spanOfDays(start: Day, end: Day, timeZone?: string): DateSpan {
  return { min: dayStarts(start, timeZone).toISOString(), max: dayEnds(end, timeZone).toISOString() };
}
