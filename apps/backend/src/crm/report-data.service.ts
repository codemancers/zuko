import { Injectable } from '@nestjs/common';
import * as z from 'zod';
import { CrmError, parse } from './errors';
import { RecordsQueryService } from './records-query.service';
import type { RequestContext } from './context';
import type { MetricDefinition, ReportContent } from './reports';
import { ReportsService } from './reports.service';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = z.string().regex(DAY);

const dataBody = z.strictObject({
  start: day,
  end: day,
  previous_start: day.optional(),
  previous_end: day.optional(),
  timezone: z.string().min(1).max(64),
  /** What the report is narrowed to right now, for the metrics that take a segment. */
  segment: z.strictObject({ field: z.enum(['owner', 'campaign', 'source']), value: z.string().min(1) }).optional(),
  /** Which of the report's metrics to run. All of them when left out. */
  metrics: z.array(z.string().min(1).max(64)).max(100).optional(),
});

/** How long a whole read may take before the metrics still running are given up on. */
const BUDGET_MS = 15_000;

/** How long an answer stays good for, and how many are kept. */
const CACHE_MS = 30_000;
const CACHE_MAX = 500;

interface Failure {
  code: string;
  message: string;
}

export interface ReportData {
  results: Record<string, unknown>;
  failed?: Record<string, Failure>;
  cached: boolean;
}

// ponytail: one Map per process, so a second instance has its own. Enough for a 30s window on a
// read someone is watching; move it to Redis if reports are ever read by more than their owner.
const cache = new Map<string, { at: number; data: ReportData }>();

const failure = (error: unknown): Failure =>
  error instanceof CrmError
    ? { code: error.code, message: error.message }
    : { code: 'METRIC_FAILED', message: 'This number could not be worked out.' };

/** Gives up on a metric still running when the request's time is up. */
export function withinBudget<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const expiry = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new CrmError(504, 'METRIC_TIMEOUT', 'This number took too long to work out.')), ms);
  });
  return Promise.race([work, expiry]).finally(() => clearTimeout(timer)) as Promise<T>;
}

/**
 * The numbers a saved report shows, worked out when it is opened. The report says what to count;
 * the reader's own scopes decide what there is to count, so the same report answers differently
 * for two people. One metric failing leaves the rest answered.
 */
@Injectable()
export class ReportDataService {
  constructor(
    private readonly reports: ReportsService,
    private readonly queries: RecordsQueryService,
  ) {}

  async read(ctx: RequestContext, rawId: string, input: unknown): Promise<ReportData> {
    const body = parse(dataBody, input);
    const report = await this.reports.get(ctx, rawId);
    const content = report.content as ReportContent;
    const wanted = body.metrics ?? Object.keys(content.metrics);

    const unknown = wanted.filter((name) => !content.metrics[name]);
    if (unknown.length > 0)
      throw new CrmError(400, 'NO_SUCH_METRIC', `This report has no metric called ${unknown[0]}.`);

    const key = JSON.stringify([String(ctx.userId), report.id, report.version, body, wanted.sort()]);
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return { ...hit.data, cached: true };

    const deadline = Date.now() + BUDGET_MS;
    const answers = await Promise.allSettled(
      wanted.map((name) =>
        withinBudget(
          this.queries.metrics(ctx, content.metrics[name].object, this.request(content.metrics[name], body)),
          Math.max(deadline - Date.now(), 1),
        ),
      ),
    );

    const results: Record<string, unknown> = {};
    const failed: Record<string, Failure> = {};
    answers.forEach((answer, i) => {
      if (answer.status === 'fulfilled') results[wanted[i]] = answer.value;
      else failed[wanted[i]] = failure(answer.reason);
    });

    const data: ReportData = { results, cached: false, ...(Object.keys(failed).length > 0 ? { failed } : {}) };
    if (!data.failed) this.remember(key, data);
    return data;
  }

  /** What one metric is asked for: what the report saved, and the days and segment of this read. */
  private request(metric: MetricDefinition, body: z.infer<typeof dataBody>) {
    const { object: _object, segment, ...saved } = metric;
    return {
      ...saved,
      start: body.start,
      end: body.end,
      ...(body.previous_start && body.previous_end
        ? { previous_start: body.previous_start, previous_end: body.previous_end }
        : {}),
      timezone: body.timezone,
      // A metric takes the segment only if the report said it narrows on that axis.
      ...(segment && body.segment?.field === segment.field ? { segment: body.segment } : {}),
    };
  }

  private remember(key: string, data: ReportData) {
    if (cache.size >= CACHE_MAX) {
      for (const [oldest] of cache) {
        cache.delete(oldest);
        if (cache.size < CACHE_MAX) break;
      }
    }
    cache.set(key, { at: Date.now(), data });
  }

  /** For tests: nothing remembered from an earlier read. */
  static forget() {
    cache.clear();
  }
}
