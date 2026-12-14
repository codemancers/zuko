'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { salesMetricsQuery } from '@/lib/queries';

export function MetricsPanel() {
  const defined = useQuery(salesMetricsQuery);

  if (defined.isPending || defined.isError) return null;
  const { metrics, broken } = defined.data;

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
