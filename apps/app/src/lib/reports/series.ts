import { monthName } from '@/lib/date-ranges';
import type { MetricRow } from '@/components/reports/kpi';

/** One measure on a chart: what to call it, and the metric rows it draws. */
export interface Series {
  name: string;
  results: MetricRow[];
}

/** A chart row: the label on the axis, and one value per series, keyed by `seriesKey`. */
export type ChartRow = { label: string } & Record<string, string | number | null>;

/**
 * A series name as a key a chart can carry. The chart's colours reach recharts as CSS variables
 * named after the key (`--color-<key>`), so anything but letters, digits and dashes — a space in
 * "Deals won", say — would make a variable the browser throws away, leaving the series uncoloured.
 */
export function seriesKey(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'series'
  );
}

/**
 * Metric results are a row per measure per label; a chart wants a row per label with a column per
 * measure. Labels keep the order they first appear in, so a time series stays in its periods'
 * order and a breakdown stays in the order the metric returned. A measure with nothing for a
 * label gets null there, which draws as a gap rather than a zero.
 */
export function pivot(series: Series[]): ChartRow[] {
  const rows = new Map<string, ChartRow>();
  for (const { name, results } of series) {
    const key = seriesKey(name);
    for (const result of results) {
      const row = rows.get(result.label) ?? ({ label: result.label } as ChartRow);
      row[key] = result.value;
      rows.set(result.label, row);
    }
  }
  // Every series gets every column, so recharts does not treat a missing one as the end of a line.
  const keys = series.map((one) => seriesKey(one.name));
  return [...rows.values()].map((row) => ({
    ...Object.fromEntries(keys.map((key) => [key, row[key] ?? null])),
    label: row.label,
  }));
}

/** The theme's chart colours, in the order series take them. */
export const chartColor = (index: number) => `var(--chart-${(index % 5) + 1})`;

/**
 * A `YYYY-MM` label as its year and month, or null if it is not a month at all. The month is
 * named by the same formatter the date filter uses, so an axis and a filter never disagree
 * about whether September is "Sep" or "Sept".
 */
function asMonth(label: string): { year: string; month: string } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(label);
  if (!match) return null;
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return { year: match[1], month: monthName(new Date(Number(match[1]), month - 1, 1)) };
}

/**
 * How to write the labels along a time axis. Months read as "Jul" within one year, and carry the
 * year ("Dec 2026") once the range crosses one, where the month alone would be ambiguous.
 * Anything that is not a `YYYY-MM` label is left exactly as the metric wrote it.
 */
export function periodFormatter(labels: string[]): (label: string) => string {
  const years = new Set(labels.map((label) => asMonth(label)?.year).filter(Boolean));
  const withYear = years.size > 1;
  return (label) => {
    const month = asMonth(label);
    if (!month) return label;
    return withYear ? `${month.month} ${month.year}` : month.month;
  };
}

/**
 * Tick values up a value axis that read as round numbers — 0, 50, 100 — rather than wherever the
 * data happens to stop. Returns the ticks and the top of the axis, so the two agree.
 */
export function niceTicks(max: number, count = 5): { ticks: number[]; top: number } {
  if (!Number.isFinite(max) || max <= 0) return { ticks: [0, 1], top: 1 };
  const rough = max / count;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((one) => one * magnitude).find((one) => one >= rough) ?? max;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let tick = 0; tick <= top + step / 2; tick += step) ticks.push(Number(tick.toFixed(10)));
  return { ticks, top };
}

/** The largest value drawn, so an axis can be sized to it. */
export function highest(rows: ChartRow[], keys: string[]): number {
  return rows.reduce((top, row) => {
    for (const key of keys) {
      const value = row[key];
      if (typeof value === 'number' && value > top) top = value;
    }
    return top;
  }, 0);
}

/**
 * A category label as the lines it should be drawn on under a bar. Words move to the next line
 * rather than being cut mid-word; a word longer than a line is cut with an ellipsis, and a label
 * with more left than there are lines ends in one. The tick keeps the whole label as a tooltip.
 */
export function wrapLabel(label: string, perLine = 10, lines = 2): string[] {
  const cut = (text: string) => (text.length > perLine ? `${text.slice(0, perLine - 1)}…` : text);
  const words = label.split(/\s+/).filter(Boolean);
  const wrapped: string[] = [];
  let line = '';
  let word = 0;

  while (word < words.length && wrapped.length < lines) {
    const joined = line ? `${line} ${words[word]}` : words[word];
    if (joined.length <= perLine) {
      line = joined;
      word += 1;
    } else if (line) {
      wrapped.push(line);
      line = '';
    } else {
      // One word longer than a line: it takes the line on its own and gets cut.
      wrapped.push(words[word]);
      word += 1;
    }
  }
  if (line && wrapped.length < lines) wrapped.push(line);

  const drawn = wrapped.map(cut);
  const more = word < words.length || (line !== '' && !wrapped.includes(line));
  const last = drawn.at(-1);
  if (more && last !== undefined && !last.endsWith('\u2026')) {
    drawn[drawn.length - 1] = cut(`${last}\u2026`);
  }
  return drawn.length > 0 ? drawn : [cut(label)];
}
