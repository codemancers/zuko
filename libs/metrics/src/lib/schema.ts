import { z } from 'zod';

const condition = z.intersection(
  z.object({ as: z.string().optional() }),
  z.union([
    z.object({ field: z.string(), op: z.literal('present') }),
    z.object({ field: z.string(), op: z.literal('absent') }),
    z.object({ field: z.string(), op: z.literal('in'), values: z.array(z.string()) }),
    z.object({ field: z.string(), op: z.literal('not'), value: z.string() }),
  ]),
);

export const metricSchema = z.object({
  name: z.string().min(1),
  object: z.string().min(1),
  needs: z.array(z.string()).default([]),
  scope: z.array(condition).optional(),
  scopeLabel: z.string().optional(),
  dimension: z.union([
    z.object({ kind: z.literal('month'), field: z.string() }),
    z.object({ kind: z.literal('value'), field: z.string() }),
  ]),
  series: z.object({ field: z.string() }).optional(),
  period: z.object({ field: z.string() }).optional(),
  measure: z.string().min(1),
  horizontal: z.boolean().optional(),
  always: z.string().optional(),
});

/** Columns every record has, so they are never a field an object can be missing. */
export const SYSTEM_FIELDS = [
  'id',
  'owner_id',
  'team_id',
  'created_by',
  'updated_by',
  'created_at',
  'updated_at',
];

export function withNeeds<
  T extends { needs: string[]; dimension: { field: string }; series?: { field: string } },
>(metric: T): T {
  const named = new Set(metric.needs);
  for (const field of [metric.dimension.field, metric.series?.field]) {
    if (field && !field.startsWith('reverse:') && !SYSTEM_FIELDS.includes(field)) named.add(field);
  }
  return { ...metric, needs: [...named] };
}

export function parseMetric(value: unknown) {
  const result = metricSchema.safeParse(value);
  return result.success ? { ...result, data: withNeeds(result.data) } : result;
}

export function problemsOf(error: z.ZodError) {
  return error.issues.map((issue) => `${issue.path.join('.') || 'definition'}: ${issue.message}`);
}
