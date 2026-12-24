import * as z from 'zod';
import type { FieldError } from './errors';

/** An element, metric or filter is named like a slug. */
const KEY = /^[a-z][a-z0-9_-]{0,63}$/;


/** The named spans a date filter may hold, as apps/app/src/lib/date-ranges.ts resolves them. */
export const REPORT_PRESETS = ['today', 'yesterday', '7d', '30d', '90d', 'mtd', 'qtd', 'ytd'] as const;

// The name of a span, never the days it means today, so a report read next quarter reads it.
// Days someone picked stay where they were put, as the two ends the filter holds (DateSpan).
const period = z.union([
  z.strictObject({ preset: z.enum(REPORT_PRESETS) }),
  z.strictObject({ min: z.iso.datetime({ offset: true }), max: z.iso.datetime({ offset: true }) }),
]);

/** What one number counts. The days, the timezone and a segment's value are sent per read. */
const metricDefinition = z.strictObject({
  object: z.string().regex(KEY),
  date_field: z.string().min(1).max(64).default('created_at'),
  series: z.string().min(1).max(100).optional(),
  group_by: z.string().min(1).max(64).optional(),
  bucket: z.enum(['day', 'week', 'month']).optional(),
  segment: z.strictObject({ field: z.enum(['owner', 'campaign', 'source']) }).optional(),
  filter_groups: z.array(z.unknown()).max(20).optional(),
  assigned_to: z.string().min(1).max(64).optional(),
  owned_by: z.string().min(1).max(64).optional(),
});

export type MetricDefinition = z.infer<typeof metricDefinition>;

/** Its props are the catalog's business; this is the shape around them. */
const element = z.strictObject({
  type: z.string().min(1).max(64),
  props: z.record(z.string(), z.unknown()).optional(),
  children: z.array(z.string().regex(KEY)).max(100).optional(),
  slots: z.record(z.string(), z.array(z.string().regex(KEY)).max(100)).optional(),
});

/** Where things go, what each counts, and what the filters start at. Never the numbers. */
export const reportContent = z.strictObject({
  spec: z.strictObject({
    root: z.string().regex(KEY),
    elements: z.record(z.string().regex(KEY), element),
  }),
  metrics: z.record(z.string().regex(KEY), metricDefinition).default({}),
  filters: z
    .object({ period: period.optional() })
    .catchall(z.union([z.string().max(200), z.number(), z.boolean(), z.null()]))
    .default({}),
});

export type ReportContent = z.infer<typeof reportContent>;

const LIMITS = { elements: 500, metrics: 100 };

/** Every state path a spec reads, wherever in its props it reads it. */
function statePaths(value: unknown, found: Set<string>): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) statePaths(item, found);
    return found;
  }
  if (!value || typeof value !== 'object') return found;
  for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
    if ((key === '$state' || key === '$bindState') && typeof inner === 'string') found.add(inner);
    else statePaths(inner, found);
  }
  return found;
}

/** What would stop a report being read back. How it is arranged is the app's own check. */
export function reportIssues(content: ReportContent): FieldError[] {
  const errors: FieldError[] = [];
  const add = (field: string, message: string) => errors.push({ field, code: 'INVALID_FIELD', message });

  const { elements, root } = content.spec;
  const names = Object.keys(elements);

  if (names.length === 0) add('content.spec.elements', 'A report has no elements.');
  if (names.length > LIMITS.elements)
    add('content.spec.elements', `A report holds at most ${LIMITS.elements} elements.`);
  if (Object.keys(content.metrics).length > LIMITS.metrics)
    add('content.metrics', `A report holds at most ${LIMITS.metrics} metrics.`);

  if (!elements[root]) add('content.spec.root', `The root element ${root} is not in the elements map.`);

  for (const [name, el] of Object.entries(elements)) {
    for (const child of [...(el.children ?? []), ...Object.values(el.slots ?? {}).flat()]) {
      if (!elements[child]) add(`content.spec.elements.${name}`, `It holds ${child}, which is not an element.`);
    }
  }

  for (const path of statePaths(elements, new Set())) {
    const metric = /^\/results\/([^/]+)$/.exec(path);
    if (metric && !content.metrics[metric[1]])
      add('content.metrics', `The spec reads ${path}, but no metric is called ${metric[1]}.`);
  }

  for (const [name, metric] of Object.entries(content.metrics)) {
    if (metric.group_by && metric.bucket)
      add(`content.metrics.${name}`, 'A metric counts by a field or by periods, not by both.');
  }

  return errors;
}
