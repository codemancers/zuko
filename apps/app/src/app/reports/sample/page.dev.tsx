import { ReportView } from '@/components/reports/report-view';
import { ThemeToggle } from '@/components/theme-toggle';
import { salesOverviewSpec, salesOverviewState } from '@/lib/reports/samples/sales-overview';

/**
 * The sample report, for building and checking the report components. `page.dev.tsx` is only a
 * route under `next dev` (see next.config.js), so it is never built or navigable in production.
 * It carries its own theme switch because it is deliberately outside the dashboard shell.
 */
export default function SampleReportPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-4 flex justify-end">
        <ThemeToggle />
      </div>
      <ReportView spec={salesOverviewSpec} state={salesOverviewState} />
    </main>
  );
}
