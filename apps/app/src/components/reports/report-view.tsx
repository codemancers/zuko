'use client';

import { useState } from 'react';
import { library } from '@openuidev/dashboard-library';
import { OpenUICloudProvider } from '@openuidev/react-headless';
import { LiveArtifactRenderer, useArtifactList } from '@openuidev/react-ui/cloud';
import { BarChart3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';

const FIRST_REPORT =
  'Build the monthly sales report: a panel for every metric from list_sales_metrics, each with its population, caveat and definition, and one date range filter at the top.';

function Reports() {
  const { artifacts, isLoading, refresh } = useArtifactList();
  const [openId, setOpenId] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [change, setChange] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const [renderError, setRenderError] = useState<string | null>(null);

  const reports = (artifacts ?? []).filter((report) => !missing.includes(report.id));
  const current = openId ?? reports[0]?.id ?? null;

  async function send(prompt: string, id?: string) {
    setWorking(true);
    setError(null);
    try {
      const response = await fetch('/api/reports/create', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id, prompt }),
      });
      const body = (await response.json()) as { id?: string; error?: string };
      if (!response.ok || !body.id) throw new Error(body.error ?? 'Could not build the report.');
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
          {error && <p className="text-destructive line-clamp-2 text-sm">{error}</p>}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {reports.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {reports.map((report) => (
            <Button
              key={report.id}
              variant={report.id === current ? 'default' : 'outline'}
              size="sm"
              className="cursor-pointer"
              onClick={() => setOpenId(report.id)}
            >
              {report.title}
            </Button>
          ))}
        </div>
      )}

      <LiveArtifactRenderer
        id={current}
        preview={false}
        library={library}
        interpreter={{ url: '/api/reports/interpreter' }}
        onError={(errors) => {
          const message = [...new Set(errors.map((failure) => failure.message))]
            .join(' ')
            .slice(0, 200);
          setRenderError(message || 'The report could not be drawn.');
          if (/deleted|can't see|not found|forbidden/i.test(message)) {
            setMissing((ids) => (ids.includes(current) ? ids : [...ids, current]));
            setOpenId(null);
          }
        }}
      />

      <div className="flex flex-col gap-2 border-t pt-4">
        {changing ? (
          <div className="flex gap-2">
            <Input
              value={change}
              onChange={(event) => setChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && change.trim()) void send(change, current);
                if (event.key === 'Escape') setChanging(false);
              }}
              placeholder="Change the layout — for example: put sector first. To change what a metric counts, ask the assistant."
              disabled={working}
            />
            <Button
              className="cursor-pointer"
              onClick={() => send(change, current)}
              disabled={working || !change.trim()}
            >
              {working ? 'Changing…' : 'Change it'}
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
        ) : (
          <button
            type="button"
            onClick={() => setChanging(true)}
            className="text-muted-foreground hover:text-foreground cursor-pointer self-start text-sm underline-offset-4 hover:underline"
          >
            Change this report
          </button>
        )}
        {(error || renderError) && (
          <p className="text-destructive line-clamp-2 text-sm" title={error ?? renderError ?? ''}>
            {error ?? renderError}
          </p>
        )}
      </div>
    </div>
  );
}

export function ReportView() {
  return (
    <OpenUICloudProvider token="/api/reports/token">
      <Reports />
    </OpenUICloudProvider>
  );
}
