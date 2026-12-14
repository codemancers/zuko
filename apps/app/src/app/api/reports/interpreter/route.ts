import { dashboards } from '@/lib/reports/openui';
import { viewer } from '@/lib/reports/viewer';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function POST(request: Request) {
  const context = await viewer(request);
  if (!context) return new Response('Unauthorized', { status: 401 });

  const body = (await request.json()) as {
    name: string;
    arguments?: Record<string, unknown>;
    id?: string;
    version?: string;
  };

  try {
    const result = await dashboards.interpreter.execute(body, context, { signal: request.signal });
    return Response.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (failure) {
    const status =
      failure && typeof failure === 'object' && 'status' in failure
        ? Number(failure.status) || 500
        : 500;
    return Response.json(
      { error: failure instanceof Error ? failure.message : 'The report could not read its data.' },
      { status },
    );
  }
}
