import { Suspense } from 'react';
import type { Metadata } from 'next';
import { Shell } from '@/components/dashboard/shell';
import { MetricsPanel } from '@/components/reports/metrics-panel';
import { ReportView } from '@/components/reports/report-view';
import { Skeleton } from '@/components/ui/skeleton';

export const metadata: Metadata = { title: 'Reports' };

export default function ReportsPage() {
  return (
    <Shell>
      <div className="pb-2">
        <p className="text-muted-foreground mb-2 text-xs font-medium tracking-widest uppercase">
          Sales
        </p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Reports</h1>
        <p className="text-muted-foreground mt-3 text-sm leading-relaxed">
          Built from zuko&apos;s own records. Every chart says which records it covers, and the
          numbers are read fresh each time this page opens.
        </p>
      </div>

      {/* The heading does not wait on the metric list. */}
      <Suspense fallback={<Skeleton className="mt-4 h-5 w-72" />}>
        <MetricsPanel />
      </Suspense>

      <div className="mt-6">
        <ReportView />
      </div>
    </Shell>
  );
}
