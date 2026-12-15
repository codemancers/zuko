const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:3000';
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:4200';

/**
 * `groupIds` rides on the frontend token and on every server call: it is how OpenUI
 * resolves what the organization's reports are shared with. Leave it off one call and
 * that call sees only the viewer's own reports.
 */
export type Viewer = { userId: string; groupIds: [string, ...string[]]; cookie: string };

/**
 * One artifact store serves every deployment, so a group id carries the host as
 * well as the organization: local and the lab both have an organization 11.
 */
export const groupFor = (organizationId: string) =>
  `${new URL(FRONTEND_URL).host}:${organizationId}`;

export async function viewer(request: Request): Promise<Viewer | null> {
  const cookie = request.headers.get('cookie') ?? '';
  if (!cookie) return null;

  const response = await fetch(`${BACKEND_URL}/auth/get-session`, {
    headers: { cookie },
    cache: 'no-store',
    signal: request.signal,
  });
  if (!response.ok) return null;

  const session = (await response.json()) as {
    user?: { id?: string | number };
    session?: { activeOrganizationId?: string | number };
  } | null;

  const userId = session?.user?.id;
  const orgId = session?.session?.activeOrganizationId;
  return userId && orgId
    ? { userId: String(userId), groupIds: [groupFor(String(orgId))], cookie }
    : null;
}
