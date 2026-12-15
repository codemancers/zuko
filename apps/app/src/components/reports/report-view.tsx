'use client';

import { useState } from 'react';
import { ThemeProvider, library } from '@openuidev/dashboard-library';
import {
  LiveArtifactRenderer,
  OpenUICloudProvider,
  useArtifactList,
} from '@openuidev/react-ui/cloud';
import { BarChart3, Loader2, Pencil } from 'lucide-react';
import { useTheme } from 'next-themes';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';

const INTERPRETER = { url: '/api/reports/interpreter' } as const;

const FIRST_REPORT =
  'Build the monthly sales report: a panel for every metric from list_sales_metrics, each with its population, caveat and definition, and one date range filter at the top.';

/** What a failed /api/reports/* call says, and where the reader can go about it. */
type ReportFailure = { error?: { message?: string; fix?: string }; id?: string };

function Reports() {
  // An open report polls for changes, so a delete or an unshare drops it from this
  // list on its own: nothing here has to track which reports have gone.
  const { artifacts, isLoading, refresh } = useArtifactList({ filter: { type: 'dashboard' } });
  const [openId, setOpenId] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [change, setChange] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reports = artifacts ?? [];
  const current = openId ?? reports[0]?.id ?? null;
  // Only an editor may change a report; for everyone else the button would 403.
  const editable = reports.find((report) => report.id === current)?.isEditable ?? false;

  async function send(prompt: string, id?: string) {
    setWorking(true);
    setError(null);
    try {
      const response = await fetch('/api/reports/create', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id, prompt }),
      });
      const body = (await response.json()) as ReportFailure;
      if (!response.ok || !body.id) {
        const said = body.error?.message ?? 'Could not build the report.';
        throw new Error(body.error?.fix ? `${said} ${body.error.fix}` : said);
      }
      setOpenId(body.id);
      setChange('');
      setChanging(false);
      await refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setWorking(false);
    }
  }

  if (isLoading) return <Skeleton className="h-96 w-full" />;

  if (!current) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-16 text-center">
          <BarChart3 className="text-muted-foreground size-8" aria-hidden />
          <div>
            <p className="font-medium">No report yet</p>
            <p className="text-muted-foreground mt-1 text-sm">
              Create one from your sales metrics. Takes about a minute.
            </p>
          </div>
          <Button className="cursor-pointer" onClick={() => send(FIRST_REPORT)} disabled={working}>
            {working ? 'Building…' : 'Build the sales report'}
          </Button>
          {error && (
            <p role="alert" className="text-destructive line-clamp-2 text-sm">
              {error}
            </p>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* One row above the report: which report, and the one thing you can do to it. */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {reports.length > 1 &&
            reports.map((report) => (
              <Button
                key={report.id}
                variant={report.id === current ? 'default' : 'outline'}
                size="sm"
                className="cursor-pointer"
                aria-pressed={report.id === current}
                onClick={() => setOpenId(report.id)}
              >
                {report.title}
              </Button>
            ))}
        </div>

        {editable && !changing && (
          <Button
            variant="outline"
            size="sm"
            className="cursor-pointer"
            onClick={() => setChanging(true)}
          >
            <Pencil aria-hidden />
            Change this report
          </Button>
        )}
      </div>

      {editable && changing && (
        <div className="bg-muted/40 flex flex-col gap-2 rounded-lg border p-3">
          <label htmlFor="report-change" className="text-sm font-medium">
            What should change?
          </label>
          <div className="flex flex-wrap gap-2">
            <Input
              id="report-change"
              value={change}
              onChange={(event) => setChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && change.trim()) void send(change, current);
                if (event.key === 'Escape') setChanging(false);
              }}
              placeholder="For example: put sector first"
              disabled={working}
              className="min-w-60 flex-1"
            />
            <Button
              className="cursor-pointer"
              onClick={() => send(change, current)}
              disabled={working || !change.trim()}
            >
              {working ? 'Changing\u2026' : 'Change it'}
            </Button>
            <Button
              variant="ghost"
              className="cursor-pointer"
              onClick={() => setChanging(false)}
              disabled={working}
            >
              Cancel
            </Button>
          </div>
          <p className="text-muted-foreground text-xs">
            This changes the layout. To change what a metric counts, ask the zuko assistant.
          </p>
        </div>
      )}

      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}

      {working && (
        <output className="text-muted-foreground flex items-center gap-2 text-sm">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Rebuilding the report. It takes about a minute, and the one below stays until the new
          one is ready.
        </output>
      )}

      <LiveArtifactRenderer
        id={current}
        preview={false}
        library={library}
        interpreter={INTERPRETER}
        // The default is 30s, so a change you just asked for sits invisible for half a
        // minute. While one is in flight, look often enough to show it building.
        pollInterval={working ? 3000 : undefined}
      />
    </div>
  );
}

export function ReportView() {
  const { resolvedTheme } = useTheme();
  return (
    <OpenUICloudProvider token="/api/reports/token">
      <ThemeProvider mode={resolvedTheme === 'dark' ? 'dark' : 'light'}>
        <Reports />
      </ThemeProvider>
    </OpenUICloudProvider>
  );
}
