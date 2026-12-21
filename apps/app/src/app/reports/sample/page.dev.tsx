import { ReportView } from '@/components/reports/report-view';
import { ThemeToggle } from '@/components/theme-toggle';
import {
  salesOverviewHeader,
  salesOverviewSpec,
  salesOverviewState,
} from '@/lib/reports/samples/sales-overview';

/**
 * The sample report, for building and checking the report components. `page.dev.tsx` is only a
 * route under `next dev` (see next.config.js), so it is never built or navigable in production.
 * It carries its own theme switch because it is deliberately outside the dashboard shell.
 */
export default function SampleReportPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {salesOverviewHeader.title}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">{salesOverviewHeader.description}</p>
        </div>
        <ThemeToggle />
      </div>
      <ReportView spec={salesOverviewSpec} state={salesOverviewState} />
    </main>
  );
}
