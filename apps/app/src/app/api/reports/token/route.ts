import { openui } from '@/lib/reports/openui';
import { viewer } from '@/lib/reports/viewer';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const context = await viewer(request);
  if (!context) return new Response('Unauthorized', { status: 401 });

  try {
    const token = await openui.createFrontendToken(
      { userId: context.userId, groupIds: [context.groupId] },
      { signal: request.signal },
    );
    return Response.json(token, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return Response.json({ error: 'Could not create a dashboard token.' }, { status: 502 });
  }
}
