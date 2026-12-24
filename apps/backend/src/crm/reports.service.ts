import { Injectable } from '@nestjs/common';
import * as z from 'zod';
import { Prisma, type Report } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { TenantTransaction } from '../prisma/tenant-transaction';
import type { RequestContext } from './context';
import { notFound, parse, validationFailed } from './errors';
import { toId } from './records.service';
import { reportContent, reportIssues, type ReportContent } from './reports';

const createBody = z.strictObject({
  title: z.string().trim().min(1).max(200),
  content: reportContent,
});

const updateBody = z
  .strictObject({
    title: z.string().trim().min(1).max(200).optional(),
    content: reportContent.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, 'Nothing to update');

/**
 * Saved reports. No create route: a report is written by the agent tool that makes it, through
 * create() here. Everyone in the organization may read and change any of them; owner_id says who
 * made it and gates nothing. Tenant isolation is the only rule, and the numbers are still counted
 * per reader, so the same report shows each person their own records.
 */
@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  private tenant<T>(ctx: RequestContext, fn: (tx: TenantTransaction) => Promise<T>) {
    return this.prisma.withTenant({ organizationId: ctx.organizationId, actorId: ctx.userId }, fn);
  }

  private dto(row: Report) {
    return {
      id: String(row.id),
      title: row.title,
      type: row.type,
      /** A string, as OpenUI's version is, though the column counts up. */
      version: String(row.version),
      content: row.content,
      created_at: row.createdAt.toISOString(),
      updated_at: row.updatedAt.toISOString(),
    };
  }

  private checked(content: ReportContent): ReportContent {
    const issues = reportIssues(content);
    if (issues.length > 0) throw validationFailed(issues);
    return content;
  }

  private async load(tx: TenantTransaction, ctx: RequestContext, rawId: string) {
    const row = await tx.report.findFirst({
      where: { id: toId(rawId, 'report'), organizationId: ctx.organizationId },
    });
    if (!row) throw notFound('No such report');
    return row;
  }

  async create(ctx: RequestContext, input: unknown) {
    const body = parse(createBody, input);
    const content = this.checked(body.content);
    const row = await this.tenant(ctx, (tx) =>
      tx.report.create({
        data: {
          organizationId: ctx.organizationId,
          ownerId: ctx.userId,
          title: body.title,
          content: content as Prisma.InputJsonValue,
        },
      }),
    );
    return this.dto(row);
  }

  async get(ctx: RequestContext, rawId: string) {
    return this.dto(await this.tenant(ctx, (tx) => this.load(tx, ctx, rawId)));
  }

  /** Content makes a new version; renaming alone does not. */
  async update(ctx: RequestContext, rawId: string, input: unknown) {
    const body = parse(updateBody, input);
    const content = body.content === undefined ? undefined : this.checked(body.content);
    const row = await this.tenant(ctx, async (tx) => {
      const current = await this.load(tx, ctx, rawId);
      return tx.report.update({
        where: { id: current.id },
        data: {
          ...(body.title === undefined ? {} : { title: body.title }),
          ...(content === undefined ? {} : { content: content as Prisma.InputJsonValue, version: { increment: 1 } }),
        },
      });
    });
    return this.dto(row);
  }
}
