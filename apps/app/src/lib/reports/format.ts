/** How a number reads in a report: a plain count or a fraction shown as a percentage. */
export type ValueFormat = 'number' | 'percent';

/** Percent values are fractions: 0.25 reads as 25%. A missing value reads as a dash. */
export function formatValue(value: number | null, format: ValueFormat): string {
  if (value === null) return '—';
  return new Intl.NumberFormat(undefined, {
    style: format === 'percent' ? 'percent' : 'decimal',
    maximumFractionDigits: format === 'percent' ? 1 : 0,
  }).format(value);
}

/**
 * Change against the earlier period as a fraction, or null when there is nothing to compare:
 * no value, no previous value, or a previous value of zero (every change from zero is infinite).
 */
export function percentChange(value: number | null, previous?: number | null): number | null {
  if (value === null || previous === null || previous === undefined || previous === 0) return null;
  return (value - previous) / Math.abs(previous);
}

/** Whether a change is good or bad news, given which direction the metric wants to go. */
export function changeTone(change: number | null, goodWhen: 'up' | 'down'): 'good' | 'bad' | 'flat' {
  if (change === null || change === 0) return 'flat';
  return change > 0 === (goodWhen === 'up') ? 'good' : 'bad';
}
