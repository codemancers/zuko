'use client';

import Link from 'next/link';
import { Shell } from '@/components/dashboard/shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DetailsList, DetailField } from '@/components/ui/details';
import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/lib/auth-client';

export default function ProfilePage() {
  const { data: session, isPending } = useSession();
  if (isPending)
    return (
      <Shell fill>
        <div className="p-4 sm:p-6">
          <Skeleton className="h-64" />
        </div>
      </Shell>
    );
  if (!session)
    return (
      <main className="flex min-h-svh items-center justify-center">
        <Button asChild>
          <Link href="/login?next=/account/profile">Log in</Link>
        </Button>
      </main>
    );
  const user = session.user;
  return (
    <Shell fill>
      <h1 className="sr-only">Profile</h1>
      <div className="min-h-0 overflow-auto p-4 sm:p-6">
        <DetailsList>
          <DetailField label="Name">{user.name}</DetailField>
          <DetailField label="Email">{user.email}</DetailField>
          <DetailField label="Email status">
            <Badge variant="secondary">{user.emailVerified ? 'Verified' : 'Unverified'}</Badge>
          </DetailField>
          <DetailField label="Member since">
            {new Date(user.createdAt).toLocaleDateString(undefined, {
              dateStyle: 'long',
            })}
          </DetailField>
        </DetailsList>
      </div>
    </Shell>
  );
}
