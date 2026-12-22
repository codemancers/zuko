import { Prisma } from '../generated/prisma/client';
import type { FieldDef } from './field-types';
import { resolveColumn } from './query';

/**
 * Counting records over time. A report is read over whole days in the reader's timezone, and
 * those days are what arrives here: the app has already worked out what "quarter to date" means,
 * so this never sees a preset. The days are turned into instants against that timezone, and
 * everything is counted in UTC, as the database stores it.
 */

/** How a count is cut up over time. Postgres truncates a week to its Monday, as a week starts. */
export type Bucket = 'day' | 'week' | 'month';

/** A day a report counts from or to: `YYYY-MM-DD`. */
export type Day = string;

/** The columns that always hold a timestamp, whatever the object is. */
const SYSTEM_DATES = new Set(['created_at', 'updated_at']);

/** Whether this is a real calendar day, not just four digits and two dashes. */
export function isDay(value: unknown): value is Day {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const asDate = new Date(Date.UTC(year, month - 1, day));
  // A day that rolls over — 31 February — comes back as a different date than it went in.
  return (
    asDate.getUTCFullYear() === year &&
    asDate.getUTCMonth() === month - 1 &&
    asDate.getUTCDate() === day
  );
}

/**
 * Whether this names a timezone the system knows, e.g. Asia/Kolkata. A bare offset like "+05:30"
 * is refused even though Intl takes it: an offset does not know when the clocks change, so a span
 * resolved against one would be wrong for half the year.
 */
export function isTimeZone(value: unknown): boolean {
  if (typeof value !== 'string' || value.length === 0) return false;
  if (value !== 'UTC' && !/^[A-Za-z][A-Za-z_-]*\/[A-Za-z0-9_+-]+(\/[A-Za-z0-9_+-]+)?$/.test(value)) {
    return false;
  }
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/**
 * The date column as an instant. A system column holds UTC without saying so, so it is told;
 * a property is already cast to a timestamp with a zone by `resolveColumn`.
 */
export function instantSql(path: string, fields: readonly FieldDef[]): Prisma.Sql | { field: string; code: string; message: string } {
  const column = resolveColumn(path, fields, 'filter');
  if ('code' in column) return column;
  if (column.kind !== 'timestamp') {
    return {
      field: path,
      code: 'INVALID_FIELD',
      message: `Field '${path}' does not hold a date, so a report cannot be counted over it`,
    };
  }
  return SYSTEM_DATES.has(path)
    ? Prisma.sql`(${column.expr} AT TIME ZONE 'UTC')`
    : column.expr;
}

/**
 * The instants a span of days covers in a timezone: from the first moment of `start` up to, but
 * not including, the first moment of the day after `end`. Comparing against an exclusive upper
 * bound keeps the last millisecond of the last day, which `<= 23:59:59.999` would drop.
 */
export function spanSql(start: Day, end: Day, timeZone: string) {
  return {
    from: Prisma.sql`(${start}::date + time '00:00') AT TIME ZONE ${timeZone}`,
    until: Prisma.sql`((${end}::date + interval '1 day') + time '00:00') AT TIME ZONE ${timeZone}`,
  };
}

/** Records whose date falls inside the span. */
export function withinSql(instant: Prisma.Sql, start: Day, end: Day, timeZone: string) {
  const { from, until } = spanSql(start, end, timeZone);
  return Prisma.sql`${instant} >= ${from} AND ${instant} < ${until}`;
}

/** How a bucket is written: a day and a week by the day they begin, a month by the month. */
const BUCKET_FORMAT: Record<Bucket, string> = {
  day: 'YYYY-MM-DD',
  week: 'YYYY-MM-DD',
  month: 'YYYY-MM',
};

/** The bucket a record falls in, read in the reader's timezone rather than the server's. */
export function bucketSql(instant: Prisma.Sql, bucket: Bucket, timeZone: string) {
  return Prisma.sql`to_char(date_trunc(${bucket}, ${instant} AT TIME ZONE ${timeZone}), ${BUCKET_FORMAT[bucket]})`;
}

/**
 * Every bucket in the span, so a period with no records in it is a nought rather than a gap. A
 * chart of six months should draw six months, including the quiet one.
 */
export function bucketsSql(bucket: Bucket, start: Day, end: Day, timeZone: string) {
  const { from, until } = spanSql(start, end, timeZone);
  return Prisma.sql`
    SELECT to_char(step, ${BUCKET_FORMAT[bucket]}) AS key
    FROM generate_series(
      date_trunc(${bucket}, ${from} AT TIME ZONE ${timeZone}),
      date_trunc(${bucket}, (${until} AT TIME ZONE ${timeZone}) - interval '1 microsecond'),
      ('1 ' || ${bucket})::interval
    ) AS step`;
}

/** One row of a metric's results, as the API answers with them. */
export interface MetricRow {
  series: string;
  key: string | null;
  label: string;
  value: number | null;
  previous?: number | null;
}

/**
 * The same rows, counted again over the days before, put side by side.
 *
 * Rows are matched by key, never by label, because a name can change between one period and the
 * next. A key counted now but not before has a previous of nought: the earlier days were counted
 * and held none of it. A key counted before but not now is kept, at nought, so a report can say
 * that someone who sold twelve last month has sold nothing this month.
 */
export function withPrevious(now: MetricRow[], before: MetricRow[]): MetricRow[] {
  const earlier = new Map(before.map((row) => [row.key, row]));
  const carried = now.map((row) => ({ ...row, previous: earlier.get(row.key)?.value ?? 0 }));
  const gone = before
    .filter((row) => !now.some((current) => current.key === row.key))
    .map((row) => ({ ...row, value: 0, previous: row.value }));
  // What has stopped happening sorts below what is still happening, as nought does.
  return [...carried, ...gone];
}

/**
 * Periods put side by side by their place in the span rather than by their name: this month
 * against the month before, not against a month of the same name. The row keeps the period it is
 * about. Spans of days do not always cut into the same number of periods — a month to date in
 * March against one in February, a span of weeks that begins mid-week — so a period with no
 * period before it has nothing to compare against, and a period before with nothing to compare
 * to is dropped.
 */
export function withPreviousPeriods(now: MetricRow[], before: MetricRow[]): MetricRow[] {
  return now.map((row, at) => ({ ...row, previous: before[at]?.value ?? null }));
}
