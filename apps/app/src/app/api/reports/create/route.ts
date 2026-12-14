import { dashboards, openui } from '@/lib/reports/openui';
import { viewer } from '@/lib/reports/viewer';

export const runtime = 'nodejs';
export const maxDuration = 300;

const REPORT_TITLE = 'Sales report';

export async function POST(request: Request) {
  const context = await viewer(request);
  if (!context) return new Response('Unauthorized', { status: 401 });

  const { id, prompt } = (await request.json().catch(() => ({}))) as {
    id?: string;
    prompt?: string;
  };
  if (!prompt) return Response.json({ error: 'Say what the report should show.' }, { status: 400 });

  const act = { userId: context.userId, groupIds: [context.groupId], signal: request.signal };

  try {
    const existing =
      id ?? (await openui.artifacts.list({ ...act, name: REPORT_TITLE, limit: 1 })).data[0]?.id;

    const build = () =>
      dashboards.create({ title: REPORT_TITLE, prompt }, context, { signal: request.signal });

    const artifact = existing
      ? await dashboards
          .edit({ id: existing, prompt }, context, { signal: request.signal })
          .catch((failure: unknown) => {
            const message = failure instanceof Error ? failure.message : '';
            if (!/not found|deleted|forbidden/i.test(message)) throw failure;
            return build();
          })
      : await build();

    try {
      await openui.artifacts.share(artifact, {
        type: 'group',
        id: context.groupId,
        access: 'edit',
      });
    } catch (failure) {
      console.error('reports: could not share with the organization', failure);
    }

    return Response.json({ id: artifact });
  } catch (failure) {
    return Response.json(
      { error: failure instanceof Error ? failure.message : 'Could not build the report.' },
      { status: 502 },
    );
  }
}
