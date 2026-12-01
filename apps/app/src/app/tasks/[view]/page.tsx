import { notFound, redirect } from 'next/navigation';

// The old tabs, kept so bookmarks still land somewhere sensible.
const VIEWS: Record<string, string> = {
  yours: '/tasks?owner=me',
  collaborating: '/tasks?assigned=me',
  all: '/tasks',
};

export default async function LegacyTasksPage({ params }: { params: Promise<{ view: string }> }) {
  const { view } = await params;
  if (!Object.hasOwn(VIEWS, view)) notFound();
  redirect(VIEWS[view]);
}
