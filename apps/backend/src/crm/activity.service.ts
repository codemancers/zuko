import { Injectable } from '@nestjs/common';
import * as z from 'zod';
import { Prisma } from '../generated/prisma/client';
import type { TenantTransaction } from '../prisma/prisma.service';
import { recordLabel } from './associations.service';
import type { RequestContext } from './context';
import { notFound, parse, validationFailed } from './errors';
import { idField } from './ids';
import { assertCan, resolveScopes, visibilitySql } from './permissions';
import { RecordsService } from './records.service';
import { SchemaService, type ObjectWithFields } from './schema.service';
import { decodeCursor, encodeCursor, newestFirst, RANK, type Cursor, type Kind } from './timeline-cursor';

const DEFAULT_SINCE_MS = 24 * 60 * 60 * 1000;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

const query = z.object({
  since: z.coerce.date().optional(),
  scope: z.enum(['me', 'team', 'organization']).default('organization'),
  team_id: idField.optional(),
  object: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT),
  before: z.string().max(200).optional(),
});

/** Rows of `kind`, read through alias `alias`, that sort strictly before the cursor. */
function cursorSql(alias: 'c' | 'm', kind: Kind, cursor: Cursor | undefined): Prisma.Sql {
  if (!cursor) {
    return Prisma.empty;
  }
  const createdAt = Prisma.raw(`${alias}."created_at"`);
  const id = Prisma.raw(`${alias}."id"`);
  const rank =
    RANK[kind] < RANK[cursor.kind] ? Prisma.sql`TRUE` : RANK[kind] > RANK[cursor.kind] ? Prisma.sql`FALSE` : Prisma.sql`${id} < ${cursor.id}`;
  return Prisma.sql`AND (${createdAt} < ${cursor.at} OR (${createdAt} = ${cursor.at} AND ${rank}))`;
}

interface ChangeRow {
  id: bigint;
  record_id: bigint;
  object_type_id: bigint;
  action: string;
  changes: unknown;
  actor_type: string;
  actor_id: bigint | null;
  created_at: Date;
  record_properties: unknown;
}

interface CommentRow {
  id: bigint;
  record_id: bigint;
  object_type_id: bigint;
  body: string;
  actor_type: string;
  actor_id: bigint | null;
  created_at: Date;
  record_properties: unknown;
}

type Item =
  | { kind: 'change'; at: Date; id: bigint; row: ChangeRow }
  | { kind: 'comment'; at: Date; id: bigint; row: CommentRow };

const idOrNull = (id: bigint | null) => (id === null ? null : String(id));

@Injectable()
export class ActivityService {
  constructor(
    private readonly records: RecordsService,
    private readonly schema: SchemaService,
  ) {}

  /** Every object type in the organization, with its fields, the same shape schema.loadObject returns. */
  private async loadAllObjects(tx: TenantTransaction, ctx: RequestContext): Promise<ObjectWithFields[]> {
    const rows = await tx.objectType.findMany({
      where: { organizationId: ctx.organizationId },
      include: { fields: { orderBy: { id: 'asc' } } },
    });
    return rows.map(({ fields, ...rest }) => ({
      ...rest,
      fields: fields.filter((f) => f.deletedAt === null),
      removedFields: fields.filter((f) => f.deletedAt !== null),
    }));
  }

  /** Which members belong to this organization's team, or 404 if it names no team here. */
  private async teamMemberIds(tx: TenantTransaction, ctx: RequestContext, teamId: bigint) {
    const team = await tx.team.findFirst({ where: { id: teamId, organizationId: ctx.organizationId } });
    if (!team) {
      throw notFound('No such team');
    }
    const members = await tx.teamMember.findMany({ where: { teamId }, select: { userId: true } });
    return members.map((m) => m.userId);
  }

  private async actorNames(tx: TenantTransaction, ids: (bigint | null)[]) {
    const wanted = [...new Set(ids.filter((id): id is bigint => id !== null))];
    const users = wanted.length === 0 ? [] : await tx.user.findMany({ where: { id: { in: wanted } }, select: { id: true, name: true } });
    return new Map(users.map((u) => [u.id, u.name]));
  }

  private changeDto(row: ChangeRow, object: ObjectWithFields, names: Map<bigint, string>) {
    return {
      type: 'change' as const,
      id: String(row.id),
      object: object.slug,
      record_id: String(row.record_id),
      record_label: recordLabel(object, row.record_id, row.record_properties),
      action: row.action,
      changes: row.changes,
      actor_type: row.actor_type,
      actor_id: idOrNull(row.actor_id),
      actor_name: row.actor_id === null ? null : (names.get(row.actor_id) ?? null),
      created_at: row.created_at.toISOString(),
    };
  }

  private commentDto(row: CommentRow, object: ObjectWithFields, names: Map<bigint, string>) {
    return {
      type: 'comment' as const,
      id: String(row.id),
      object: object.slug,
      record_id: String(row.record_id),
      record_label: recordLabel(object, row.record_id, row.record_properties),
      body: row.body,
      actor_type: row.actor_type,
      actor_id: idOrNull(row.actor_id),
      actor_name: row.actor_id === null ? null : (names.get(row.actor_id) ?? null),
      created_at: row.created_at.toISOString(),
    };
  }

  /** Who did it, by `scope`: just the caller, one team's members, or no actor filter at all. */
  private async actorIdsFor(
    tx: TenantTransaction,
    ctx: RequestContext,
    scope: 'me' | 'team' | 'organization',
    teamId: bigint | undefined,
  ): Promise<bigint[] | undefined> {
    if (scope === 'me') {
      return [ctx.userId];
    }
    if (scope === 'team') {
      if (teamId === undefined) {
        throw validationFailed([{ field: 'team_id', code: 'REQUIRED', message: "scope 'team' needs a team_id" }]);
      }
      return this.teamMemberIds(tx, ctx, teamId);
    }
    return undefined;
  }

  /**
   * Every change and comment across the organization's records since `since` (default: the last
   * day), oldest-permission-checked the same way a record listing is: only what the caller's role
   * scopes (and any direct shares or assignments) let them see, type by type. `scope` narrows whose
   * activity it is: the caller's own, one team's (with `team_id`), or everyone's (default). Narrow
   * to one object type too, when asked. Newest first, paged like a record's own activity feed.
   */
  async list(ctx: RequestContext, rawQuery: unknown) {
    assertCan(ctx, { record: ['read'] }, 'view records');
    const input = parse(query, rawQuery);
    const since = input.since ?? new Date(Date.now() - DEFAULT_SINCE_MS);
    const cursor = decodeCursor(input.before);

    return this.records.tenant(ctx, async (tx) => {
      const objects = input.object ? [await this.schema.loadObject(tx, ctx, input.object)] : await this.loadAllObjects(tx, ctx);
      const objectsById = new Map(objects.map((o) => [o.id, o]));
      if (objectsById.size === 0) {
        return { results: [], next_before: null, since: since.toISOString() };
      }

      const visibilityParts: Prisma.Sql[] = [];
      for (const object of objects) {
        const scopes = await resolveScopes(tx, ctx, object.id, 'read');
        visibilityParts.push(Prisma.sql`(r."object_type_id" = ${object.id} AND ${visibilitySql(ctx, scopes, 'read')})`);
      }
      const visibility = Prisma.join(visibilityParts, ' OR ');

      const actorIds = await this.actorIdsFor(tx, ctx, input.scope, input.team_id);
      const changeActorFilter = actorIds === undefined ? Prisma.empty : Prisma.sql`AND c."actor_id" = ANY(${actorIds}::bigint[])`;
      const commentActorFilter = actorIds === undefined ? Prisma.empty : Prisma.sql`AND m."author_id" = ANY(${actorIds}::bigint[])`;

      const [changes, comments] = await Promise.all([
        tx.$queryRaw<ChangeRow[]>(Prisma.sql`
          SELECT c."id", c."record_id", c."object_type_id", c."action", c."changes",
                 c."actor_type", c."actor_id", c."created_at", r."properties" AS record_properties
          FROM record_change c
          JOIN object_record r ON r."organization_id" = c."organization_id" AND r."id" = c."record_id"
          WHERE c."organization_id" = ${ctx.organizationId}
            AND c."created_at" >= ${since}
            AND r."deleted_at" IS NULL
            AND (${visibility})
            ${changeActorFilter}
            ${cursorSql('c', 'change', cursor)}
          ORDER BY c."created_at" DESC, c."id" DESC
          LIMIT ${input.limit + 1}`),
        tx.$queryRaw<CommentRow[]>(Prisma.sql`
          SELECT m."id", m."record_id", m."object_type_id", m."body",
                 m."actor_type", m."author_id" AS actor_id, m."created_at", r."properties" AS record_properties
          FROM record_comment m
          JOIN object_record r ON r."organization_id" = m."organization_id" AND r."id" = m."record_id"
          WHERE m."organization_id" = ${ctx.organizationId}
            AND m."created_at" >= ${since}
            AND m."deleted_at" IS NULL
            AND r."deleted_at" IS NULL
            AND (${visibility})
            ${commentActorFilter}
            ${cursorSql('m', 'comment', cursor)}
          ORDER BY m."created_at" DESC, m."id" DESC
          LIMIT ${input.limit + 1}`),
      ]);

      const merged: Item[] = [
        ...changes.map((row): Item => ({ kind: 'change', at: row.created_at, id: row.id, row })),
        ...comments.map((row): Item => ({ kind: 'comment', at: row.created_at, id: row.id, row })),
      ].sort(newestFirst);
      const hasMore = merged.length > input.limit;
      const page = merged.slice(0, input.limit);
      const names = await this.actorNames(tx, page.map((i) => i.row.actor_id));
      const last = page[page.length - 1];

      return {
        results: page.map((i) =>
          i.kind === 'change'
            ? this.changeDto(i.row, objectsById.get(i.row.object_type_id)!, names)
            : this.commentDto(i.row, objectsById.get(i.row.object_type_id)!, names),
        ),
        next_before: hasMore && last ? encodeCursor({ at: last.at, kind: last.kind, id: last.id }) : null,
        since: since.toISOString(),
      };
    });
  }
}
