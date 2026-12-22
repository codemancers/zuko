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

/**
 * The difference between two percentages, in percentage points: 24.1% against 26.3% is 2.2 points,
 * not 9.1%. Null when there is nothing to compare.
 */
export function pointChange(value: number | null, previous?: number | null): number | null {
  if (value === null || previous === null || previous === undefined) return null;
  return value - previous;
}

/** A change in percentage points, as it reads under a number: "2.2 pts". */
export function formatPoints(change: number): string {
  const points = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(
    Math.abs(change) * 100,
  );
  return `${points} pts`;
}

/** How a number moved since the period before, and how that reads. */
export interface Movement {
  /** Signed size, for telling good news from bad. */
  size: number;
  /** How it is written: a percentage, points, or the difference itself. */
  text: string;
}

/**
 * How a number moved. A percentage moves in points; anything else moves by a share of what it
 * was. Nothing grows by a share of nothing, so against a previous of nought the difference
 * itself is shown, carrying its sign. Null when there was no earlier number to compare with —
 * which is not the same as an earlier number of nought.
 */
export function movementOf(
  value: number | null,
  previous: number | null | undefined,
  format: ValueFormat,
): Movement | null {
  if (value === null || previous === null || previous === undefined) return null;
  if (format === 'percent') {
    const points = pointChange(value, previous);
    return points === null ? null : { size: points, text: formatPoints(points) };
  }
  const relative = percentChange(value, previous);
  if (relative !== null) {
    return { size: relative, text: formatValue(Math.abs(relative), 'percent') };
  }
  const plain = value - previous;
  return { size: plain, text: `${plain > 0 ? '+' : '−'}${formatValue(Math.abs(plain), 'number')}` };
}

/** Whether a change is good or bad news, given which direction the metric wants to go. */
export function changeTone(change: number | null, goodWhen: 'up' | 'down'): 'good' | 'bad' | 'flat' {
  if (change === null || change === 0) return 'flat';
  return change > 0 === (goodWhen === 'up') ? 'good' : 'bad';
}
