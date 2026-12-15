import { cookies } from 'next/headers';
import Link from 'next/link';
import { loadMetrics } from '@/lib/metrics/store';

/**
 * A Server Component: it only reads, so there is nothing for the browser to do here
 * and no reason to send it the metric list twice.
 */
export async function MetricsPanel() {
  const { metrics, broken } = await loadMetrics({
    headers: { cookie: (await cookies()).toString() },
  });

  return (
    <section className="text-muted-foreground mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <span>
        {metrics.length} {metrics.length === 1 ? 'metric' : 'metrics'} defined
      </span>
      {broken.length > 0 && (
        <span className="text-destructive">
          · {broken.length} not charted ({broken.map((bad) => bad.name).join(', ')})
        </span>
      )}
      <span>·</span>
      <Link
        href="/records/sales_metric"
        className="hover:text-foreground cursor-pointer underline-offset-4 hover:underline"
      >
        Add or change a metric
      </Link>
    </section>
  );
}
