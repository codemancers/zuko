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

/**
 * The days a named span covers, worked out when the report is read rather than when it was
 * written. A report saved as "Quarter to date" shows this quarter next quarter too; only a span
 * someone picked on the calendar stays where they put it.
 */
export function resolvePreset(key: PresetKey, now: Date = new Date()): DateSpan {
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();
  switch (key) {
    case 'today':
      return span(now, now);
    case 'yesterday': {
      const before = new Date(year, month, day - 1);
      return span(before, before);
    }
    case '7d':
      return span(new Date(year, month, day - 6), now);
    case '30d':
      return span(new Date(year, month, day - 29), now);
    case '90d':
      return span(new Date(year, month, day - 89), now);
    case 'mtd':
      return span(new Date(year, month, 1), now);
    case 'qtd':
      return span(new Date(year, Math.floor(month / 3) * 3, 1), now);
    case 'ytd':
      return span(new Date(year, 0, 1), now);
  }
}

/** Whether a period is a named span rather than two days someone picked. */
export function isPreset(period: Period | null | undefined): period is { preset: PresetKey } {
  return !!period && 'preset' in period;
}

/** The days a period covers, whichever kind it is. */
export function resolvePeriod(period: Period | null | undefined, now: Date = new Date()) {
  if (!period) return null;
  return isPreset(period) ? resolvePreset(period.preset, now) : period;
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
