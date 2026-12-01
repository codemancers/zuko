'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { sectionFor } from '@/components/dashboard/sections';
import { Shell } from '@/components/dashboard/shell';
import { RecordsView } from '@/components/records/records-view';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/lib/auth-client';

/** One kind of record as a full-page sheet; `path` is where the page lives, for the login return. */
export function RecordsPage({
  object,
  path,
  assignedView,
}: {
  object: string;
  path: string;
  /** Offer "Collaborating" beside All and My (tasks and the like). */
  assignedView?: boolean;
}) {
  const { data: session, isPending } = useSession();
  // A section's tab bar already titles the page.
  const titled = (sectionFor(path)?.tabs.length ?? 0) > 0;

  if (!isPending && !session) {
    return (
      <main className="flex min-h-svh items-center justify-center p-6">
        <Button asChild>
          <Link href={`/login?next=${path}`}>Log in</Link>
        </Button>
      </main>
    );
  }

  return (
    <Shell fill>
      {/* key: moving between objects starts a fresh list. Suspense: the view reads the URL's query. */}
      <Suspense fallback={<Skeleton className="m-6 h-64" />}>
        <RecordsView key={object} object={object} showTitle={!titled} assignedView={assignedView} />
      </Suspense>
    </Shell>
  );
}
