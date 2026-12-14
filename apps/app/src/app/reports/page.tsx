import { Shell } from '@/components/dashboard/shell';
import { MetricsPanel } from '@/components/reports/metrics-panel';
import { ReportView } from '@/components/reports/report-view';

export const metadata = { title: 'Reports' };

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

      <MetricsPanel />

      <div className="mt-6">
        <ReportView />
      </div>
    </Shell>
  );
}
