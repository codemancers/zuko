'use client';

import { Button } from '@/components/ui/button';

export default function ReportsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-4 p-6 text-center">
      <div>
        <p className="font-medium">The reports page could not load</p>
        <p className="text-muted-foreground mt-1 text-sm">{error.message}</p>
      </div>
      <Button className="cursor-pointer" onClick={reset}>
        Try again
      </Button>
    </main>
  );
}
