import { openui } from '@/lib/reports/openui';
import { failed } from '@/lib/reports/failure';
import { viewer } from '@/lib/reports/viewer';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const context = await viewer(request);
  if (!context) return new Response('Unauthorized', { status: 401 });

  try {
    const token = await openui.createFrontendToken(
      { userId: context.userId, groupIds: context.groupIds },
      { signal: request.signal },
    );
    return Response.json(token, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (failure) {
    const { body, status } = failed(failure, 'Could not create a dashboard token.');
    return Response.json(body, { status });
  }
}
