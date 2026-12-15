import { z } from 'zod';
import { definitionOf, run } from '@/lib/metrics/engine';
import { reader } from '@/lib/metrics/reader';
import { loadMetrics } from '@/lib/metrics/store';
import type { DataTool } from '@openuidev/server';
import type { Metric } from '@zuko/metrics';
import type { Viewer } from './viewer';

/** The viewer every data tool runs as: a shared report shows each reader their own rows. */
export type Context = Viewer;

const dataTool = <Schema extends z.ZodType>(
  description: string,
  parameters: Schema,
  output: unknown,
  execute: (args: z.infer<Schema>, context: Context, signal?: AbortSignal) => Promise<unknown>,
): DataTool<Context> => ({
  description,
  parameters: z.toJSONSchema(parameters),
  output,
  // An unpicked filter arrives as "" or null, so the schemas below treat those as unset.
  execute: (args, context, { signal }) => execute(parameters.parse(args ?? {}), context, signal),
});

/** An empty filter is an absent one, not a value to look for. */
const optionalMonth = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value) => (value ? value : undefined))
  .pipe(z.string().regex(/^\d{4}-\d{2}$/, 'A month is YYYY-MM').optional());

const thisMonth = () => new Date().toISOString().slice(0, 7);

const as = (context: Context) => ({ headers: { cookie: context.cookie } });

const defined = async (context: Context, signal?: AbortSignal) => {
  const { metrics } = await loadMetrics({ ...as(context), signal });
  return metrics.map((stored) => stored.metric);
};

/**
 * Exact name only. A near match used to be accepted, but "Prospects per campaign" and
 * "Prospects per sector" share two words of three: the panel kept its own title and drew
 * another metric's numbers, with nothing to show it had happened.
 */
const pick = (metrics: Metric[], name: string) => {
  const wanted = name.trim().toLowerCase();
  return metrics.find((metric) => metric.name.toLowerCase() === wanted);
};

/** A panel for a metric that is no longer defined, in the shape every panel reads. */
const missing = (name: string, defined: string[]) => ({
  name,
  population: { count: null, label: name },
  coverage: 0,
  verdict: 'no field' as const,
  caveat: null,
  blockedBy: defined.length
    ? `no metric named "${name}" is defined. The defined ones are: ${defined.join(', ')}.`
    : `no metric named "${name}" is defined, and this team has defined none.`,
  definition: '',
  dimensionLabel: null,
  measure: null,
  horizontal: false,
  truncated: null,
  period: 'every record, no date limit',
  periodApplies: false,
  rows: [],
});

const sample = {
  name: 'Prospects per campaign',
  population: { count: 882, label: 'prospects in a campaign' },
  coverage: 16,
  verdict: 'not viable',
  caveat: 'Covers only the 16% of records that have a status. The rest are not shown.',
  blockedBy: null,
  definition: 'prospects with a campaigns, grouped by campaigns, split by status',
  dimensionLabel: 'campaigns',
  measure: 'Prospects',
  horizontal: true,
  period: '2026-12 to 2026-12',
  periodApplies: true,
  truncated: null,
  rows: [
    { series: 'contacted', label: 'BTS', value: 4 },
    { series: 'engaged', label: 'BTS', value: 3 },
  ],
};

export const reportTools: Record<string, DataTool<Context>> = {
  list_sales_metrics: dataTool(
    'The sales metrics this team has defined, each with its scope in plain words. Call this first. It reads no numbers, so it is instant.',
    z.object({}),
    {
      metrics: [
        { name: 'Prospects per campaign', definition: '…', population: '…', measure: 'Prospects' },
      ],
    },
    async (_args, context, signal) => ({
      metrics: (await defined(context, signal)).map((metric) => ({
        name: metric.name,
        object: metric.object,
        definition: definitionOf(metric),
        population: metric.scopeLabel ?? metric.object,
        measure: metric.measure,
      })),
    }),
  ),

  get_sales_metric: dataTool(
    "One metric's live numbers. Show population above the chart, caveat below it, and definition so the reader can see which records the number covers. A metric with blockedBy has nothing to draw and the reason must be shown instead. Narrow with from and to.",
    z.object({
      metric: z.string().min(1).describe('Metric name from list_sales_metrics, exactly as given'),
      from: optionalMonth.describe('Earliest month as YYYY-MM. Omit for every record.'),
      to: optionalMonth.describe('Latest month as YYYY-MM'),
    }),
    sample,
    async (args, context, signal) => {
      const metrics = await defined(context, signal);
      const metric = pick(metrics, args.metric);
      // A saved report keeps the names it was built with. Renaming or deleting a metric
      // must leave one panel saying so, not fail the whole report: at render time there
      // is no model here to be told to pick a different name.
      if (!metric) return missing(args.metric, metrics.map((defined) => defined.name));

      const { from, to } = args;
      const period =
        from || to ? { from: from ?? '2000-01', to: to ?? from ?? thisMonth() } : undefined;

      const result = await run(metric, { reader: reader(as(context)), period, signal });

      // Report the months actually drawn, not the ones asked for. A metric with no
      // period field is not narrowed by the filter, and saying "2026-12 to 2026-12"
      // over a chart of six months is the kind of claim this report exists to avoid.
      const applies = Boolean(metric.period);
      const drawn = result.rows
        .map((row) => row.month)
        .filter((month): month is string => Boolean(month))
        .sort();
      const covered = drawn.length ? `${drawn[0]} to ${drawn[drawn.length - 1]}` : null;

      return {
        ...result,
        period:
          (applies && period ? `${period.from} to ${period.to}` : covered) ??
          'every record, no date limit',
        periodApplies: applies,
      };
    },
  ),
};
