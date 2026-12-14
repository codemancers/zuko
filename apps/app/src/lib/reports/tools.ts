import { z } from 'zod';
import { definitionOf, run } from '@/lib/metrics/engine';
import { reader } from '@/lib/metrics/reader';
import { loadMetrics } from '@/lib/metrics/store';
import type { DataTool } from '@openuidev/server';
import type { Metric } from '@zuko/metrics';

export type Context = { userId: string; groupId: string; cookie: string };

const dataTool = (
  description: string,
  parameters: z.ZodObject,
  output: unknown,
  execute: (
    args: Record<string, unknown>,
    context: Context,
    signal?: AbortSignal,
  ) => Promise<unknown>,
): DataTool<Context> => ({
  description,
  parameters: z.toJSONSchema(parameters),
  output,
  execute: (args, context, { signal }) => execute(args ?? {}, context, signal),
});

const thisMonth = () => new Date().toISOString().slice(0, 7);

const as = (context: Context) => ({ headers: { cookie: context.cookie } });

const defined = async (context: Context, signal?: AbortSignal) => {
  const { metrics } = await loadMetrics({ ...as(context), signal });
  return metrics.map((stored) => stored.metric);
};

const words = (name: string) =>
  new Set(
    name
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean),
  );

const pick = (metrics: Metric[], name: string) => {
  const wanted = name.trim().toLowerCase();
  const exact = metrics.find((metric) => metric.name.toLowerCase() === wanted);
  if (exact) return exact;

  const asked = words(wanted);
  const scored = metrics
    .map((metric) => {
      const has = words(metric.name);
      const shared = [...asked].filter((word) => has.has(word)).length;
      return { metric, score: shared / Math.max(asked.size, has.size) };
    })
    .sort((a, b) => b.score - a.score)[0];

  return scored && scored.score >= 0.5 ? scored.metric : undefined;
};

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
      metric: z.string().describe('Metric name from list_sales_metrics'),
      from: z.string().optional().describe('Earliest month as YYYY-MM. Omit for every record.'),
      to: z.string().optional().describe('Latest month as YYYY-MM'),
    }),
    sample,
    async (args, context, signal) => {
      const metric = pick(await defined(context, signal), String(args.metric ?? ''));
      if (!metric) {
        const names = (await defined(context, signal)).map((defined) => defined.name);
        throw new Error(
          `No metric named "${args.metric}". The defined ones are: ${names.join(', ')}.`,
        );
      }

      const from = args.from ? String(args.from) : undefined;
      const to = args.to ? String(args.to) : undefined;
      const period =
        from || to ? { from: from ?? '2000-01', to: to ?? from ?? thisMonth() } : undefined;

      const result = await run(metric, { reader: reader(as(context)), period, signal });

      return {
        ...result,
        period: period ? `${period.from} to ${period.to}` : 'every record, no date limit',
        periodApplies: Boolean(metric.period),
      };
    },
  ),
};
