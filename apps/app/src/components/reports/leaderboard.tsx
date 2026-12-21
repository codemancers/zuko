import { changeTone, formatValue, percentChange } from '@/lib/reports/format';
import type { MetricRow } from './kpi';

/**
 * The rows a leaderboard shows: biggest first, cut to `limit`. Rows with no value sit at the
 * bottom — a missing number is not a zero, but it cannot outrank one either.
 */
export function ranked(results: MetricRow[], limit: number | null): MetricRow[] {
  return [...results]
    .sort((a, b) => {
      if (a.value === null) return b.value === null ? 0 : 1;
      if (b.value === null) return -1;
      return b.value - a.value;
    })
    .slice(0, limit ?? results.length);
}

const tones = {
  good: 'text-green-700 dark:text-green-300',
  bad: 'text-red-700 dark:text-red-300',
  flat: 'text-muted-foreground',
};

export interface LeaderboardProps {
  results: MetricRow[];
  /** How many to show. Left out, all of them. */
  limit: number | null;
}

/** A ranking: who is ahead, by how much, and which way each has moved. */
export function Leaderboard({ results, limit }: LeaderboardProps) {
  const rows = ranked(results, limit);
  const top = rows[0]?.value ?? 0;

  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">No data</p>;
  }

  return (
    <ol className="flex flex-col gap-3">
      {rows.map((row) => {
        const change = percentChange(row.value, row.previous);
        const share = row.value !== null && top > 0 ? (row.value / top) * 100 : 0;
        return (
          <li key={row.label} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate">{row.label}</span>
              <span className="flex shrink-0 items-baseline gap-2">
                <span className="font-medium tabular-nums">{formatValue(row.value, 'number')}</span>
                {change !== null && (
                  <span
                    data-tone={changeTone(change, 'up')}
                    className={`text-xs tabular-nums ${tones[changeTone(change, 'up')]}`}
                  >
                    {`${change > 0 ? '+' : '−'}${formatValue(Math.abs(change), 'percent')}`}
                  </span>
                )}
              </span>
            </div>
            {/* The bar is how this row compares with the one at the top, not a share of any total. */}
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-chart-1" style={{ width: `${share}%` }} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}
