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

    // The record's own name column wins, so a definition that omits it is not broken.
    const result = metricSchema.safeParse({ ...(parsed as Record<string, unknown> | null), name });
    if (!result.success) {
      broken.push({ id: row.id, name, problem: problemsOf(result.error).join('; ') });
      continue;
    }

    metrics.push({ id: row.id, metric: withNeeds(result.data) });
  }

  return { metrics, broken };
}

const PAGE_SIZE = 200;
/** Enough for 20k metrics; a reply that never shrinks stops here rather than never. */
const MAX_PAGES = 100;

/**
 * Every metric, not the first page of them: a report that quietly left out the metrics
 * past the page size would still look complete.
 */
export async function loadMetrics(as: As = {}): Promise<DefinedMetrics> {
  const rows: MetricRecord[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const reply = await api<{
      results: MetricRecord[];
      metadata?: { total_elements?: number };
    }>(`${RECORDS}/filter`, {
      ...as,
      cache: 'no-store',
      method: 'POST',
      json: { pagination: { page, page_size: PAGE_SIZE } },
    });
    rows.push(...reply.results);
    const total = reply.metadata?.total_elements;
    if (reply.results.length < PAGE_SIZE || (typeof total === 'number' && rows.length >= total)) {
      break;
    }
  }
  return parseMetrics(rows);
}
