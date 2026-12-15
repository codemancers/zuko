import { Shell } from '@/components/dashboard/shell';
import { Skeleton } from '@/components/ui/skeleton';

export default function ReportsLoading() {
  return (
    <Shell>
      <div className="flex flex-col gap-4 pb-2">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-4 w-full max-w-xl" />
      </div>
      <Skeleton className="mt-6 h-96 w-full" />
    </Shell>
  );
}
