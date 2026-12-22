import { resolveRange, type Day, type Period, type ReadAt } from '@/lib/date-ranges';

/**
 * What the backend is asked for and what it answers. These types are declared on both sides:
 * the backend owns them as its DTO, and the app says the same thing here, because the two have
 * to agree and neither depends on the other.
 */

/**
 * The days a metric is counted over, as the app works them out and sends them. The backend never
 * sees a preset: it is told whole days and the timezone they are days in, and turns them into UTC
 * bounds itself. The previous window is worked out here too, so there is one rule, in one place.
 */
export interface MetricRangeRequest {
  start: Day;
  end: Day;
  /** The days to compare against. Sent together or not at all; without them, rows have no previous. */
  previous_start?: Day;
  previous_end?: Day;
  /** The IANA timezone the days are days in, e.g. Asia/Kolkata. */
  timezone: string;
}

/** The reader's own timezone, as their browser reports it. */
export function readerTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/**
 * A period as the backend is asked for it. `compare` is left out for a report that does not show
 * a change, and then no row comes back with a `previous`.
 */
export function rangeRequest(
  period: Period,
  { compare = true, ...at }: ReadAt & { compare?: boolean } = {},
): MetricRangeRequest {
  const timezone = at.timeZone ?? readerTimezone();
  const { start, end, previousStart, previousEnd } = resolveRange(period, { ...at, timeZone: timezone });
  return compare
    ? { start, end, previous_start: previousStart, previous_end: previousEnd, timezone }
    : { start, end, timezone };
}

/**
 * One row of a metric's results.
 *
 * `previous` is null only when no earlier span was asked for. A span that was counted and found
 * empty is nought, not nothing: the difference between "we did not look" and "we looked and there
 * was none" is the difference between no comparison and a fall to zero.
 *
 * `key` is the stable value the row is grouped under — a user's id, a bucket's day, a field's raw
 * value — and is null for the records that belong to nobody. `label` is what a reader sees, and
 * is empty for those rows. A previous value is matched to its row by key, never by label, because
 * a name can change between one period and the one before it.
 */
export interface MetricRow {
  series: string;
  key: string | null;
  label: string;
  value: number | null;
  previous?: number | null;
}

/**
 * What a metric query answers: its rows, and whether there were more than it would return. The
 * rows are under `results`, as every other list the API answers with is.
 */
export interface MetricResult {
  results: MetricRow[];
  truncated: boolean;
}

/** One record as a report reads it: a flat row of fields. */
export type RecordRow = Record<string, string | number | null>;
