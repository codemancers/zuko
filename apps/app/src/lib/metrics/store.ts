import { metricSchema, problemsOf, withNeeds } from '@zuko/metrics';
import { api } from '@/lib/api';
import type { Metric } from '@zuko/metrics';

export const METRIC_OBJECT = 'sales_metric';

const RECORDS = `/api/v1/objects/${METRIC_OBJECT}/records`;

export type MetricRecord = { id: string; properties: Record<string, unknown> };
export type StoredMetric = { id: string; metric: Metric };
export type BadMetric = { id: string; name: string; problem: string };
export type DefinedMetrics = { metrics: StoredMetric[]; broken: BadMetric[] };

/** Session to read as. The browser sends its own cookie; the server passes one. */
type As = { headers?: HeadersInit; signal?: AbortSignal };

export function parseMetrics(rows: MetricRecord[]): DefinedMetrics {
  const metrics: StoredMetric[] = [];
  const broken: BadMetric[] = [];

  for (const row of rows) {
    const name = String(row.properties.name ?? row.id);
    const definition = row.properties.definition;
    let parsed: unknown;
    try {
      parsed = JSON.parse(typeof definition === 'string' ? definition : 'null');
    } catch {
      broken.push({ id: row.id, name, problem: 'its definition is not valid JSON' });
      continue;
    }

    const result = metricSchema.safeParse(parsed);
    if (!result.success) {
      broken.push({ id: row.id, name, problem: problemsOf(result.error).join('; ') });
      continue;
    }

    metrics.push({ id: row.id, metric: withNeeds({ ...result.data, name }) });
  }

  return { metrics, broken };
}

export async function loadMetrics(as: As = {}): Promise<DefinedMetrics> {
  const page = await api<{ results: MetricRecord[] }>(`${RECORDS}/filter`, {
    ...as,
    method: 'POST',
    json: { pagination: { page: 1, page_size: 200 } },
  });
  return parseMetrics(page.results);
}
