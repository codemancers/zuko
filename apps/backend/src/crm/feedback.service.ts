import { Injectable } from '@nestjs/common';
import * as z from 'zod';
import type { Feedback } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { TenantTransaction } from '../prisma/tenant-transaction';
import type { RequestContext } from './context';
import { parse } from './errors';

export const FEEDBACK_KINDS = ['bug', 'idea', 'confusing', 'praise', 'other'] as const;
const MAX_BODY_LENGTH = 4000;
const MAX_CONTEXT_LENGTH = 500;
const MAX_SESSION_ID_LENGTH = 200;

const trimmed = (max: number) =>
  z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().max(max));

const createBody = z.object({
  kind: z.enum(FEEDBACK_KINDS).default('other'),
  body: trimmed(MAX_BODY_LENGTH).pipe(z.string().min(1, 'Feedback needs text')),
  context: trimmed(MAX_CONTEXT_LENGTH).optional(),
  // The eve chat session this came from (ctx.session.id, read by the harness tool itself, never
  // the model), so the conversation can be opened again at /chat/s/<session_id>.
  session_id: trimmed(MAX_SESSION_ID_LENGTH).optional(),
});

/**
 * Feedback about Zuko itself, from a person (or the agent on their behalf) to the Zuko team.
 * Write-only from the API's side: there is no list or read endpoint yet, since nothing reads
 * it back through the product. See the Feedback model for why it still carries organizationId.
 */
@Injectable()
export class FeedbackService {
  constructor(private readonly prisma: PrismaService) {}

  private tenant<T>(ctx: RequestContext, fn: (tx: TenantTransaction) => Promise<T>) {
    return this.prisma.withTenant({ organizationId: ctx.organizationId, actorId: ctx.userId }, fn);
  }

  private dto(row: Feedback) {
    return {
      id: String(row.id),
      kind: row.kind,
      body: row.body,
      context: row.context,
      session_id: row.sessionId,
      created_at: row.createdAt.toISOString(),
    };
  }

  async create(ctx: RequestContext, input: unknown) {
    const data = parse(createBody, input);
    return this.tenant(ctx, async (tx) => {
      const row = await tx.feedback.create({
        data: {
          organizationId: ctx.organizationId,
          userId: ctx.userId,
          actorType: ctx.actorType,
          kind: data.kind,
          body: data.body,
          context: data.context ?? null,
          sessionId: data.session_id ?? null,
        },
      });
      return this.dto(row);
    });
  }
}
