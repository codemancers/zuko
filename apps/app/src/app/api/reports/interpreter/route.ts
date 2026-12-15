import { dashboards } from '@/lib/reports/openui';
import { failed } from '@/lib/reports/failure';
import { viewer } from '@/lib/reports/viewer';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function POST(request: Request) {
  const context = await viewer(request);
  if (!context) return new Response('Unauthorized', { status: 401 });

  const body = (await request.json().catch(() => null)) as {
    name?: string;
    arguments?: Record<string, unknown>;
    id?: string;
    version?: string;
  } | null;
  if (!body?.name) {
    return Response.json(
      { error: { code: 'invalid_input', message: 'No tool was named.' } },
      { status: 400 },
    );
  }

  try {
    const result = await dashboards.interpreter.execute({ ...body, name: body.name }, context, {
      signal: request.signal,
    });
    // The renderer reads `body.result`, so a bare result reaches it as undefined.
    return Response.json({ result }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (failure) {
    const { body: error, status } = failed(failure, 'The report could not read its data.');
    return Response.json(error, { status });
  }
}
