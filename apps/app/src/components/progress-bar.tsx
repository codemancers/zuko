'use client';

import { useEffect } from 'react';
import { useIsFetching } from '@tanstack/react-query';
import { ProgressProvider } from '@bprogress/next/app';
import { useProgress } from '@bprogress/next';

/** How long a load must last before the bar appears, so instant cache hits do not flash it. */
const SHOW_AFTER_MS = 150;

/** Keeps the bar moving for as long as any query is loading. */
export function DataProgress() {
  const fetching = useIsFetching() > 0;
  const { start, stop } = useProgress();
  useEffect(() => {
    if (!fetching) return;
    // The last argument keeps the bar up after navigation ends, until the data has arrived.
    start(0, SHOW_AFTER_MS, true);
    return () => stop();
  }, [fetching, start, stop]);
  return null;
}

/** A thin bar at the top of the page: while a page loads, and while data is loading. */
export function ProgressBar({ children }: { children: React.ReactNode }) {
  return (
    <ProgressProvider
      color="var(--muted-foreground)"
      height="2px"
      options={{ showSpinner: false }}
      delay={SHOW_AFTER_MS}
    >
      {children}
    </ProgressProvider>
  );
}
