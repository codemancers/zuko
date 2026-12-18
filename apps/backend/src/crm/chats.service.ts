import { Injectable } from '@nestjs/common';
import * as z from 'zod';
import type { Chat } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { TenantTransaction } from '../prisma/tenant-transaction';
import { HarnessGrantsService } from '../libs/eve/harness-grants.service';
import { AGENT_SCOPE, CRM_SCOPES, FRONTEND_ORIGIN, HARNESS_ROUTE_RESOURCE } from '../libs/better-auth/constants';
import type { RequestContext } from './context';
import { CrmError, parse } from './errors';

const createBody = z.object({
  request_key: z.string().trim().min(1).max(200),
});

interface AuthSession {
  id: string;
  expiresAt: Date;
}

/**
 * A chat's durable record: just enough to create its eve session idempotently and to list
 * someone's own chats. Message history itself lives in eve, not here.
 */
@Injectable()
export class ChatsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly grants: HarnessGrantsService,
  ) {}

  private tenant<T>(ctx: RequestContext, fn: (tx: TenantTransaction) => Promise<T>) {
    return this.prisma.withTenant({ organizationId: ctx.organizationId, actorId: ctx.userId }, fn);
  }

  private dto(row: Chat) {
    return {
      id: String(row.id),
      eve_session_id: row.eveSessionId,
      title: row.title,
      created_at: row.createdAt.toISOString(),
    };
  }

  async list(ctx: RequestContext) {
    const rows = await this.tenant(ctx, (tx) =>
      tx.chat.findMany({ where: { userId: ctx.userId }, orderBy: { createdAt: 'desc' } }),
    );
    return rows.map((row) => this.dto(row));
  }

  /**
   * Create a chat, or return the one already created by a retried call with the same
   * request_key. If its eve session isn't up yet, (re)attempts it with an operationId derived
   * from the chat's own id, so a retry here never creates a second eve session either.
   */
  async create(ctx: RequestContext, input: unknown, session: AuthSession) {
    const { request_key: requestKey } = parse(createBody, input);
    const chat = await this.tenant(ctx, (tx) =>
      tx.chat.upsert({
        where: {
          organizationId_userId_requestKey: { organizationId: ctx.organizationId, userId: ctx.userId, requestKey },
        },
        create: { organizationId: ctx.organizationId, userId: ctx.userId, requestKey },
        update: {},
      }),
    );
    if (chat.eveSessionId) return this.dto(chat);

    const eveSessionId = await this.createEveSession(ctx, chat.id, session);
    const updated = await this.tenant(ctx, (tx) => tx.chat.update({ where: { id: chat.id }, data: { eveSessionId } }));
    return this.dto(updated);
  }

  /**
   * Mirrors EveController.token(): a backend-signed, organization-bound eve token for this same
   * user, so the session eve creates here has the same member as the browser's own later calls.
   */
  private async eveToken(ctx: RequestContext, session: AuthSession) {
    const grant = await this.grants.create(
      ctx.userId,
      ctx.organizationId,
      'session',
      BigInt(session.id),
      [...Object.values(CRM_SCOPES), AGENT_SCOPE],
      session.expiresAt,
    );
    return this.grants.sign(grant, HARNESS_ROUTE_RESOURCE, 300);
  }

  private async createOnce(token: string, operationId: string): Promise<string> {
    const response = await fetch(`${FRONTEND_ORIGIN}/eve/v1/session`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ operationId }),
    });
    const body = (await response.json().catch(() => null)) as { sessionId?: string } | null;
    if (!response.ok || !body?.sessionId)
      throw new CrmError(503, 'CHAT_UNAVAILABLE', 'The chat agent is temporarily unavailable. Please try again.');
    return body.sessionId;
  }

  /**
   * eve can briefly hand two simultaneous creates with the same operationId different session
   * ids before they settle on one; asking again after the first resolves is eve's own documented
   * way to get the settled id, and catches that case instead of trusting the first answer.
   */
  private async createEveSession(ctx: RequestContext, chatId: bigint, session: AuthSession): Promise<string> {
    const { access_token: token } = await this.eveToken(ctx, session);
    const operationId = `chat:${chatId}`;
    const candidate = await this.createOnce(token, operationId);
    const canonical = await this.createOnce(token, operationId);
    if (candidate !== canonical)
      throw new CrmError(503, 'CHAT_STARTING', 'The chat is still starting. Please try again.');
    return canonical;
  }
}
