import { SYSTEM_FIELDS } from '@zuko/metrics';
import type { Condition, Metric } from '@zuko/metrics';

export type Json = Record<string, unknown>;

const WEAK_FLOOR = 25;
const VIABLE_FLOOR = 75;

export type Verdict = 'viable' | 'weak' | 'not viable' | 'impossible' | 'no field';

export type Row = { series: string; label: string; month?: string; value: number };

export type MetricResult = {
  name: string;
  population: { count: number | null; label: string };
  coverage: number;
  verdict: Verdict;
  caveat: string | null;
  blockedBy: string | null;
  definition: string;
  dimensionLabel: string | null;
  measure: string | null;
  horizontal: boolean;
  rows: Row[];
};

export type FieldInfo = {
  name: string;
  label?: string;
  type: string;
  config?: { options?: string[] };
};

export type Reader = {
  count(object: string, groups: Json[], signal?: AbortSignal): Promise<number>;
  facets(
    object: string,
    field: string,
    groups: Json[],
    signal?: AbortSignal,
  ): Promise<{ results: Facet[]; truncated?: boolean }>;
  describe(object: string, signal?: AbortSignal): Promise<{ fields?: FieldInfo[] }>;
};

export type RunOptions = {
  reader: Reader;
  signal?: AbortSignal;
  period?: Period;
};

const MONTHS_BACK = 6;
const MAX_AXIS_VALUES = 60;
const CONCURRENCY = 6;

type Filter = Json;

function group(filters: Filter[]): Json[] {
  return filters.length ? [{ logical_operator: 'AND', filters }] : [];
}

function asFilter(condition: Condition): Filter {
  switch (condition.op) {
    case 'present':
      return { field_path: condition.field, operator: 'IS_NOT_NULL' };
    case 'absent':
      return { field_path: condition.field, operator: 'IS_NULL' };
    case 'in':
      return {
        field_path: condition.field,
        operator: 'IN',
        values: condition.values,
      };
    case 'not':
      return {
        field_path: condition.field,
        operator: 'NOT_EQUALS',
        value: condition.value,
      };
  }
}

const scopeFilters = (metric: Metric): Filter[] => (metric.scope ?? []).map(asFilter);

export type Period = { from?: string; to?: string };

function periodFilters(metric: Metric, period?: Period): Filter[] {
  if (!metric.period || !period || (!period.from && !period.to)) return [];
  const from = period.from ? `${period.from}-01` : '2000-01-01';
  const to = period.to
    ? new Date(Date.UTC(Number(period.to.slice(0, 4)), Number(period.to.slice(5, 7)), 0))
        .toISOString()
        .slice(0, 10)
    : '2100-01-01';
  return [span(metric.period.field, from, to)];
}

function span(field: string, start: string, end: string): Filter {
  return {
    field_path: field,
    operator: 'BETWEEN',
    values: [start, `${end}T23:59:59.999Z`],
  };
}

const count = (reader: Reader, object: string, filters: Filter[], signal?: AbortSignal) =>
  reader.count(object, group(filters), signal);

type Facet = { value: string | null; label?: string | null; count: number };

async function facets(
  reader: Reader,
  object: string,
  field: string,
  filters: Filter[],
  signal?: AbortSignal,
): Promise<Facet[]> {
  const reply = await reader.facets(object, field, group(filters), signal);
  if (reply.truncated) {
    throw new Error(
      `too many distinct values of ${object}.${field} to count in one call; the list would be short and look complete`,
    );
  }
  return reply.results;
}

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function monthsBetween(from: string, to: string) {
  const out: { label: string; from: string; to: string; month: string }[] = [];
  const [startYear, startMonth] = from.split('-').map(Number);
  const [endYear, endMonth] = to.split('-').map(Number);
  let year = startYear ?? 0;
  let month = startMonth ?? 1;
  while (
    (year < (endYear ?? 0) || (year === (endYear ?? 0) && month <= (endMonth ?? 12))) &&
    out.length < 24
  ) {
    const first = new Date(Date.UTC(year, month - 1, 1));
    const last = new Date(Date.UTC(year, month, 0));
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    out.push({
      label: `${MONTH_NAMES[first.getUTCMonth()]} ${first.getUTCFullYear()}`,
      from: iso(first),
      to: iso(last),
      month: iso(first).slice(0, 7),
    });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return out;
}

export function monthsBack(
  count = MONTHS_BACK,
  today = new Date(),
): {
  label: string;
  from: string;
  to: string;
  month: string;
}[] {
  const out = [];
  for (let back = 0; back < count; back++) {
    const first = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - back, 1));
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    out.push({
      label: `${MONTH_NAMES[first.getUTCMonth()]} ${first.getUTCFullYear()}`,
      from: iso(first),
      to: iso(last),
      month: iso(first).slice(0, 7),
    });
  }
  return out.reverse();
}

async function pooled<T>(tasks: (() => Promise<T>)[], limit = CONCURRENCY): Promise<T[]> {
  const out: T[] = Array.from({ length: tasks.length });
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, tasks.length) }, async () => {
    while (next < tasks.length) {
      const index = next++;
      out[index] = await tasks[index]!();
    }
  });
  await Promise.all(workers);
  return out;
}

const described = new Map<
  string,
  {
    name: string;
    label?: string;
    type: string;
    config?: { options?: string[] };
  }[]
>();

export function forgetSchema() {
  described.clear();
}

async function fields(reader: Reader, object: string, signal?: AbortSignal) {
  const hit = described.get(object);
  if (hit) return hit;
  const reply = await reader.describe(object, signal);
  if (!Array.isArray(reply.fields) || reply.fields.length === 0) return [];
  described.set(object, reply.fields);
  return reply.fields;
}

async function labelled(reader: Reader, object: string, field: string, signal?: AbortSignal) {
  const label = (await fields(reader, object, signal)).find((f) => f.name === field)?.label;
  return label ? label.toLowerCase() : readable(field);
}

async function assertChartable(
  reader: Reader,
  object: string,
  field: string,
  signal?: AbortSignal,
) {
  const type = (await fields(reader, object, signal)).find((f) => f.name === field)?.type;
  if (type === 'ENUM' || type === 'LINK') return;
  if (type === 'EMAIL' || type === 'PHONE') {
    throw new Error(`${object}.${field} holds one value per person, so it cannot be a chart axis.`);
  }
}

async function seriesValues(
  reader: Reader,
  metric: Metric,
  signal?: AbortSignal,
): Promise<string[]> {
  const field = metric.series!.field;
  const scoped = metric.scope?.find((c) => c.field === field && c.op === 'in');
  if (scoped && scoped.op === 'in') return scoped.values;
  const described = await reader.describe(metric.object, signal);
  return described.fields?.find((f) => f.name === field)?.config?.options ?? [];
}

async function monthRows(
  reader: Reader,
  metric: Metric,
  base: Filter[],
  period?: Period,
  signal?: AbortSignal,
): Promise<Row[]> {
  const dimension = metric.dimension as {
    kind: 'month';
    field: string;
    months?: number;
  };
  const months =
    period?.from && period.to && metric.period
      ? monthsBetween(period.from, period.to)
      : monthsBack(dimension.months ?? MONTHS_BACK);
  const splits = metric.series
    ? (await seriesValues(reader, metric, signal)).map((value) => ({
        name: value,
        filter: { field_path: metric.series!.field, operator: 'EQUALS', value },
      }))
    : [{ name: metric.measure?.toLowerCase() ?? 'records', filter: null }];

  const tasks = months.flatMap((m) =>
    splits.map((split) => async (): Promise<Row> => {
      const filters = [...base, span(dimension.field, m.from, m.to)];
      if (split.filter) filters.push(split.filter);
      return {
        series: split.name,
        label: m.label,
        month: m.month,
        value: await count(reader, metric.object, filters, signal),
      };
    }),
  );
  return pooled(tasks);
}

async function valueRows(
  reader: Reader,
  metric: Metric,
  base: Filter[],
  signal?: AbortSignal,
): Promise<Row[]> {
  const dimension = metric.dimension as { kind: 'value'; field: string };

  await assertChartable(reader, metric.object, dimension.field, signal);

  if (metric.series) {
    await assertChartable(reader, metric.object, metric.series.field, signal);
    const values = await seriesValues(reader, metric, signal);
    const perSeries = await pooled(
      values.map((value) => async () => {
        const rows = await facets(
          reader,
          metric.object,
          dimension.field,
          [...base, { field_path: metric.series!.field, operator: 'EQUALS', value }],
          signal,
        );
        return rows
          .filter((row) => row.value !== null && row.value !== '')
          .map((row) => ({
            series: value,
            label: String(row.label ?? row.value),
            value: row.count,
          }));
      }),
    );
    return perSeries.flat().filter((row) => row.value > 0);
  }

  const found = await facets(reader, metric.object, dimension.field, base, signal);
  if (found.length > MAX_AXIS_VALUES) {
    throw new Error(
      `${metric.object}.${dimension.field} has ${found.length} different values, too many for one axis and close enough to one per record to be a list of people rather than a chart.`,
    );
  }
  return found
    .filter((row) => row.value !== null && row.value !== '')
    .map((row) => ({
      series: metric.measure?.toLowerCase() ?? 'records',
      label: String(row.label ?? row.value),
      value: row.count,
    }))
    .sort((a, b) => a.value - b.value);
}

function verdictOf(coverage: number): Verdict {
  if (coverage <= 0) return 'impossible';
  if (coverage < WEAK_FLOOR) return 'not viable';
  if (coverage < VIABLE_FLOOR) return 'weak';
  return 'viable';
}

const readable = (field: string) => field.split('.').pop()!.replace(/_/g, ' ');

export const plural = (word: string) =>
  word.endsWith('y') ? `${word.slice(0, -1)}ies` : `${word}s`;

const article = (word: string) => (word && 'aeiou'.includes(word[0]!.toLowerCase()) ? 'an' : 'a');

export function definitionOf(metric: Metric, label: (field: string) => string = readable): string {
  const parts = (metric.scope ?? []).map((c) => {
    if (c.as) return c.as;
    switch (c.op) {
      case 'present':
        return `with a ${label(c.field)}`;
      case 'absent':
        return `with no ${label(c.field)}`;
      case 'in':
        return `whose ${label(c.field)} is ${c.values.join(', ')}`;
      case 'not':
        return `whose ${label(c.field)} is not "${c.value}"`;
    }
  });
  const where = parts.length ? ` ${parts.join(' and ')}` : '';
  const along =
    metric.dimension?.kind === 'month'
      ? `, by ${label(metric.dimension.field)} per month`
      : metric.dimension
        ? `, grouped by ${label(metric.dimension.field)}`
        : '';
  const split = metric.series ? `, split by ${label(metric.series.field)}` : '';
  return `${plural(metric.object)}${where}${along}${split}`;
}

export async function run(
  metric: Metric,
  { signal, reader, period }: RunOptions,
): Promise<MetricResult> {
  const label = metric.scopeLabel ?? plural(metric.object);

  const schema = await fields(reader, metric.object, signal);
  const naming = (field: string) =>
    schema.find((f) => f.name === field)?.label?.toLowerCase() ?? readable(field);
  const definition = definitionOf(metric, naming);

  const absent = schema.length
    ? metric.needs.filter(
        (f) => !SYSTEM_FIELDS.includes(f) && !schema.some((field) => field.name === f),
      )
    : [];
  if (absent.length) {
    return {
      name: metric.name,
      population: { count: null, label },
      coverage: 0,
      verdict: 'no field',
      caveat: null,
      blockedBy: `${plural(metric.object)} have no ${absent.map(readable).join(' or ')} field yet`,
      definition,
      dimensionLabel: null,
      measure: null,
      horizontal: false,
      rows: [],
    };
  }

  const base = [...scopeFilters(metric), ...periodFilters(metric, period)];
  const inScope = await count(reader, metric.object, base, signal);

  const missing = await pooled(
    metric.needs.map(
      (field) => () =>
        count(reader, metric.object, [...base, { field_path: field, operator: 'IS_NULL' }], signal),
    ),
  );
  const worst = Math.max(0, ...missing);
  const coverage = inScope ? ((inScope - worst) / inScope) * 100 : 0;
  const verdict = verdictOf(coverage);
  const weakest = metric.needs[missing.indexOf(worst)] ?? metric.needs[0] ?? '';

  const weakestLabel = weakest ? await labelled(reader, metric.object, weakest, signal) : '';
  const dimensionLabel = metric.dimension
    ? await labelled(reader, metric.object, metric.dimension.field, signal)
    : null;

  const rows =
    verdict === 'impossible'
      ? []
      : metric.dimension?.kind === 'month'
        ? await monthRows(reader, metric, base, period, signal)
        : metric.dimension
          ? await valueRows(reader, metric, base, signal)
          : [];

  return {
    name: metric.name,
    population: { count: inScope, label },
    coverage: Math.round(coverage),
    verdict,
    caveat:
      verdict === 'weak' || verdict === 'not viable'
        ? [
            `Covers only the ${Math.round(coverage)}% of records that have ${article(weakestLabel)} ${weakestLabel}. The rest are not shown.`,
            metric.always,
          ]
            .filter(Boolean)
            .join(' ')
        : (metric.always ?? null),
    blockedBy:
      verdict === 'impossible'
        ? `no record has ${article(weakestLabel)} ${weakestLabel}`
        : rows.length
          ? null
          : 'no data',
    definition,
    dimensionLabel,
    measure: metric.measure ?? null,
    horizontal: metric.horizontal ?? false,
    rows,
  };
}
