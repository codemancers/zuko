import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { TenantTransaction } from '../prisma/tenant-transaction';
import type { RequestContext } from './context';
import { notFound, parse, validationFailed } from './errors';
import { layoutBody, mergeLayouts, parseSheetKey, type Layout } from './sheet-layouts';

/**
 * How a person's sheets are laid out. Each person reads and writes only their own layout. An
 * organization default (a row without a user) is read, when there is one, under the person's own
 * keys; nothing writes defaults yet.
 */
@Injectable()
export class SheetLayoutsService {
  constructor(private readonly prisma: PrismaService) {}

  private tenant<T>(ctx: RequestContext, fn: (tx: TenantTransaction) => Promise<T>) {
    return this.prisma.withTenant({ organizationId: ctx.organizationId, actorId: ctx.userId }, fn);
  }

  private key(rawKey: string) {
    const key = parseSheetKey(rawKey);
    if (!key)
      throw validationFailed([
        { field: 'sheet_key', code: 'INVALID', message: `'${rawKey}' is not a sheet` },
      ]);
    return key;
  }

  async get(ctx: RequestContext, rawKey: string) {
    const { key } = this.key(rawKey);
    return this.tenant(ctx, async (tx) => {
      const rows = await tx.sheetLayout.findMany({
        where: {
          organizationId: ctx.organizationId,
          sheetKey: key,
          OR: [{ userId: ctx.userId }, { userId: null }],
        },
      });
      const layoutOf = (userId: bigint | null) => {
        const row = rows.find((r) => r.userId === userId);
        return row ? (row.layout as Layout) : null;
      };
      // `own` is whether this person has saved a layout of their own, which a reset would remove.
      return {
        sheet_key: key,
        layout: mergeLayouts(layoutOf(null), layoutOf(ctx.userId)),
        own: layoutOf(ctx.userId) !== null,
      };
    });
  }

  async put(ctx: RequestContext, rawKey: string, body: unknown) {
    const sheet = this.key(rawKey);
    const layout = parse(layoutBody, body);
    return this.tenant(ctx, async (tx) => {
      if (sheet.kind === 'records') {
        const object = await tx.objectType.findFirst({
          where: { organizationId: ctx.organizationId, slug: sheet.object },
          select: { id: true },
        });
        if (!object) throw notFound(`Object type '${sheet.object}' does not exist`);
      }
      // The unique index is partial (a person's row only), which an upsert can't name.
      await tx.$executeRaw`
        INSERT INTO "sheet_layout" ("organization_id", "user_id", "sheet_key", "layout", "updated_at")
        VALUES (${ctx.organizationId}, ${ctx.userId}, ${sheet.key}, ${JSON.stringify(layout)}::jsonb, timezone('utc'::text, now()))
        ON CONFLICT ("organization_id", "user_id", "sheet_key") WHERE "user_id" IS NOT NULL
        DO UPDATE SET "layout" = EXCLUDED."layout", "updated_at" = EXCLUDED."updated_at"`;
      return { sheet_key: sheet.key, layout, own: true };
    });
  }

  /** Back to the organization's default, or to the app's own layout when there is none. */
  async reset(ctx: RequestContext, rawKey: string) {
    const { key } = this.key(rawKey);
    await this.tenant(ctx, (tx) =>
      tx.sheetLayout.deleteMany({
        where: { organizationId: ctx.organizationId, userId: ctx.userId, sheetKey: key },
      }),
    );
  }
}
