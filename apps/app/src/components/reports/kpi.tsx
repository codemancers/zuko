import { ArrowDown, ArrowUp } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { changeTone, formatValue, movementOf, type ValueFormat } from '@/lib/reports/format';

/** One row of a metric's results, as a component receives it. */
export interface MetricRow {
  series: string;
  /**
   * What the row is grouped under, as the data layer sends it: a user's id, a bucket's day, a
   * field's value. Null means the row belongs to nobody, which is what "Unassigned" is drawn
   * from — no guessing from what the label says.
   */
  key?: string | null;
  label: string;
  value: number | null;
  previous?: number | null;
}

export interface KpiProps {
  label: string;
  /** The metric's rows. A headline number is a metric with no breakdown, so it is the first row. */
  results: MetricRow[];
  format: ValueFormat;
  /** Which way this number wants to go, so a change can be read as good or bad news. */
  goodWhen: 'up' | 'down';
}

// The repo's own palette for good and bad news; see lib/choice-colors.ts.
const tones = {
  good: 'text-green-700 dark:text-green-300',
  bad: 'text-red-700 dark:text-red-300',
  flat: 'text-muted-foreground',
};

/** A headline number, with how it has moved since the period before. */
export function Kpi({ label, results, format, goodWhen }: KpiProps) {
  const row = results[0];
  const value = row?.value ?? null;
  const moved = movementOf(value, row?.previous, format);
  const tone = changeTone(moved?.size ?? null, goodWhen);
  const Arrow = moved !== null && moved.size > 0 ? ArrowUp : ArrowDown;

  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-1">
        <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {label}
        </span>
        <span className="font-heading text-2xl font-semibold tracking-tight tabular-nums">
          {formatValue(value, format)}
        </span>
        {moved === null ? (
          <span className="text-xs text-muted-foreground">
            {value === null ? 'No data' : 'No earlier period'}
          </span>
        ) : (
          <span
            data-tone={tone}
            className={`flex items-center gap-1 text-xs font-medium ${tones[tone]}`}
          >
            <Arrow className="size-3" aria-hidden />
            {moved.text}
            <span className="font-normal text-muted-foreground">vs the period before</span>
          </span>
        )}
      </CardContent>
    </Card>
  );
}
