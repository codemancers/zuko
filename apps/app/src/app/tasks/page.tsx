'use client';

import { RecordsPage } from '@/components/records/records-page';

// Every task you can see, with All, My tasks (you asked for them) and Collaborating (assigned to you) as one switch.
export default function TasksPage() {
  return <RecordsPage object="task" path="/tasks" assignedView />;
}
