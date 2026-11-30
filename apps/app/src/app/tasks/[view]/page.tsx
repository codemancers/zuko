'use client';

import { notFound, useParams } from 'next/navigation';
import { RecordsPage } from '@/components/records/records-page';
import type { RecordScope } from '@/lib/records';

// Tasks you asked for, tasks you are assigned to, and every task you can see.
const VIEWS: Record<string, RecordScope | undefined> = {
  yours: 'owned',
  collaborating: 'assigned',
  all: undefined,
};

export default function TasksPage() {
  const { view } = useParams<{ view: string }>();
  if (!Object.hasOwn(VIEWS, view)) notFound();
  return <RecordsPage object="task" path={`/tasks/${view}`} scope={VIEWS[view]} />;
}
