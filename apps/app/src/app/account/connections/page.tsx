import { connection } from 'next/server';
import { Connections } from '@/components/account/connections';
import { Shell } from '@/components/dashboard/shell';

export default async function ConnectionsPage() {
  await connection();
  return (
    <Shell fill>
      <div className="shrink-0 px-4 py-5 sm:px-6">
        <h1 className="sr-only">Connected apps</h1>
        <p className="text-sm text-muted-foreground">
          Apps you have allowed to use Zuko on your behalf. They can only do what your role allows.
        </p>
      </div>
      <Connections mcpUrl={`${process.env.FRONTEND_URL || 'http://localhost:4200'}/eve/v1/mcp`} />
    </Shell>
  );
}
