import { OpenUIApiError } from '@openuidev/server';
import { z } from 'zod';
import { dashboards, openui } from '@/lib/reports/openui';
import { failed } from '@/lib/reports/failure';
import { viewer } from '@/lib/reports/viewer';

export const runtime = 'nodejs';
export const maxDuration = 300;

const REPORT_TITLE = 'Sales report';

/**
 * The browser's own words reach the model from here, so they are checked rather than
 * cast: an unbounded prompt is a bill, and an id of the wrong shape is a wasted call.
 */
const body = z.object({
  id: z.string().min(1).max(128).optional(),
  prompt: z.string().min(1, 'Say what the report should show.').max(2000),
});

export async function POST(request: Request) {
  const context = await viewer(request);
  if (!context) return new Response('Unauthorized', { status: 401 });

  const asked = body.safeParse(await request.json().catch(() => null));
  if (!asked.success) {
    return Response.json(
      {
        error: {
          code: 'invalid_input',
          message: asked.error.issues[0]?.message ?? 'Say what the report should show.',
        },
      },
      { status: 400 },
    );
  }
  const { id, prompt } = asked.data;

  const act = { ...context, signal: request.signal };
  const [group] = context.groupIds;

  try {
    const existing =
      id ?? (await openui.artifacts.list({ ...act, name: REPORT_TITLE, limit: 1 })).data[0]?.id;

    const build = () =>
      dashboards.create({ title: REPORT_TITLE, prompt }, context, { signal: request.signal });

    const artifact = existing
      ? await dashboards
          .edit({ id: existing, prompt }, context, { signal: request.signal })
          .catch((failure: unknown) => {
            // 404: the report is gone, so build a new one. 403 means the viewer may open
            // it but not change it — say so instead of quietly giving them a second report.
            if (failure instanceof OpenUIApiError && failure.status === 404) return build();
            throw failure;
          })
      : await build();

    try {
      await openui.artifacts.share(artifact, {
        type: 'group',
        id: group,
        access: 'edit',
      });
    } catch (failure) {
      console.error('reports: could not share with the organization', failure);
    }

    return Response.json({ id: artifact });
  } catch (failure) {
    const { body, status } = failed(failure, 'Could not build the report.');
    return Response.json(body, { status });
  }
}
