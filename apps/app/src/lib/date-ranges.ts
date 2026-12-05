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
