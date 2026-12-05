import { Injectable } from '@nestjs/common';
import * as z from 'zod';
import { Prisma } from '../generated/prisma/client';
import type { RequestContext } from './context';
import { AssociationsService, recordLabel } from './associations.service';
import { parse, validationFailed } from './errors';
import { holdsSeveralChoices, holdsSeveralMembers, type FieldDef } from './field-types';
import { idField } from './ids';
import { assertCan, resolveScopes, visibilitySql } from './permissions';
import {
  OPERATORS,
  choicesOf,
  filterSql,
  linkFieldsIn,
  linksFrom,
  REVERSE_PREFIX,
  reverseKindsIn,
  orderSql,
  resolveColumn,
  type FilterGroup,
  type LinkTarget,
  type LinkTargets,
} from './query';
import { RecordsService } from './records.service';
import type { TenantTransaction } from '../prisma/prisma.service';
import { SchemaService, type ObjectWithFields } from './schema.service';

const MAX_PAGE_SIZE = 100;

const pagination = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).default(20),
});

const sort = z.object({
  field: z.string().min(1),
  direction: z
    .string()
    .transform((d) => d.toUpperCase())
    .pipe(z.enum(['ASC', 'DESC'])),
});

/** Records a member is assigned to, in any role; nothing to narrow when no member is asked for. */
const assignedSql = (userId: bigint | undefined) =>
  userId === undefined
    ? Prisma.sql`TRUE`
    : Prisma.sql`EXISTS (
        SELECT 1 FROM record_assignment a
        WHERE a."organization_id" = r."organization_id" AND a."record_id" = r."id" AND a."user_id" = ${userId})`;

/** Records a member owns; nothing to narrow when no member is asked for. */
const ownedSql = (userId: bigint | undefined) =>
  userId === undefined ? Prisma.sql`TRUE` : Prisma.sql`r."owner_id" = ${userId}`;

const filterBody = z.object({
  filter_groups: z
    .array(
      z.object({
        logical_operator: z.enum(['AND', 'OR']).default('AND'),
        filters: z
          .array(
            z.object({
              field_path: z.string().min(1),
              operator: z.enum(OPERATORS),
              value: z.unknown().optional(),
              values: z.array(z.unknown()).optional(),
            }),
          )
          .max(50),
      }),
    )
    .max(20)
    .default([]),
  pagination: pagination.partial().optional(),
  sort: sort.optional(),
  // Only records this member is assigned to: 'me', or a member's user id.
  assigned_to: z.union([z.literal('me'), idField]).optional(),
  // Only records this member owns: 'me', or a member's user id.
  owned_by: z.union([z.literal('me'), idField]).optional(),
  // `associations` adds who each record is linked to, in the same response.
  // `assignments` adds who is assigned to each record, with their role.
  include: z.array(z.enum(['associations', 'assignments'])).default([]),
});

/** "created_at,desc" as used in ?sort= on the list endpoint. */
function parseSortParam(raw: string | undefined) {
  if (!raw) {
    return undefined;
  }
  const [field, direction = 'asc'] = raw.split(',');
  return parse(sort, { field, direction });
}

/** Columns that can be counted by member: who is assigned, owns, made or last changed a record. */
const MEMBER_FACETS = ['assignee', 'owner_id', 'created_by', 'updated_by'];

@Injectable()
export class RecordsQueryService {
  constructor(
    private readonly records: RecordsService,
    private readonly schema: SchemaService,
    private readonly associations: AssociationsService,
  ) {}

  list(ctx: RequestContext, objectName: string, query: Record<string, string | undefined>) {
    const page = parse(pagination.partial(), {
      page: query['page'],
      page_size: query['page_size'],
    });
    const include = (query['include'] ?? '').split(',');
    return this.search(ctx, objectName, [], page, parseSortParam(query['sort']), {
      associations: include.includes('associations'),
      assignments: include.includes('assignments'),
    });
  }

  filter(ctx: RequestContext, objectName: string, body: unknown) {
    const input = parse(filterBody, body);
    return this.search(
      ctx,
      objectName,
      input.filter_groups as FilterGroup[],
      input.pagination ?? {},
      input.sort,
      { associations: input.include.includes('associations'), assignments: input.include.includes('assignments') },
      input.assigned_to === 'me' ? ctx.userId : input.assigned_to,
      input.owned_by === 'me' ? ctx.userId : input.owned_by,
    );
  }

  /** What a link field's filter needs: its association definition, and the records it may reach. */
  private async linkTarget(
    tx: TenantTransaction,
    ctx: RequestContext,
    object: ObjectWithFields,
    field: Pick<FieldDef, 'config'>,
  ) {
    const { link, target } = (field.config ?? {}) as { link?: unknown; target?: unknown };
    if (typeof link !== 'string' || typeof target !== 'string') return undefined;
    const definition = await tx.associationDefinition.findFirst({
      where: {
        organizationId: ctx.organizationId,
        name: link,
        isActive: true,
        sourceObjectTypeId: object.id,
      },
      select: { id: true },
    });
    if (!definition) return undefined;
    const other = await this.schema.loadObject(tx, ctx, target);
    const scopes = await resolveScopes(tx, ctx, other.id, 'read');
    const visible = Prisma.sql`r."object_type_id" = ${other.id} AND ${visibilitySql(ctx, scopes, 'read')}`;
    return { other, target: { definitionId: definition.id, visible } as LinkTarget };
  }

  /**
   * What a filter on the other side of a link needs: the definition, with the links running towards
   * this object, and the records on the holding side the caller may see.
   */
  private async reverseTarget(
    tx: TenantTransaction,
    ctx: RequestContext,
    object: ObjectWithFields,
    name: string,
  ) {
    const definition = await tx.associationDefinition.findFirst({
      where: { organizationId: ctx.organizationId, name, isActive: true, targetObjectTypeId: object.id },
      select: { id: true, sourceObjectTypeId: true },
    });
    if (!definition) return undefined;
    const sourceType = await tx.objectType.findUnique({ where: { id: definition.sourceObjectTypeId } });
    if (!sourceType) return undefined;
    const other = await this.schema.loadObject(tx, ctx, sourceType.slug);
    const scopes = await resolveScopes(tx, ctx, other.id, 'read');
    const visible = Prisma.sql`r."object_type_id" = ${other.id} AND ${visibilitySql(ctx, scopes, 'read')}`;
    return { other, target: { definitionId: definition.id, visible, reverse: true } satisfies LinkTarget };
  }

  /** The link targets of every link field the filters ask about, for `filterSql`. */
  private async linkTargets(
    tx: TenantTransaction,
    ctx: RequestContext,
    object: ObjectWithFields,
    groups: FilterGroup[],
  ): Promise<LinkTargets> {
    const targets = new Map<string, LinkTarget>();
    for (const field of linkFieldsIn(groups, object.fields)) {
      const found = await this.linkTarget(tx, ctx, object, field);
      if (found) targets.set(field.name, found.target);
    }
    for (const name of reverseKindsIn(groups)) {
      const found = await this.reverseTarget(tx, ctx, object, name);
      if (found) targets.set(`${REVERSE_PREFIX}${name}`, found.target);
    }
    return targets;
  }

  /** Which records a link column is filled with, and how many of the matching records have each. */
  private async linkFacets(
    tx: TenantTransaction,
    ctx: RequestContext,
    object: ObjectWithFields,
    field: Pick<FieldDef, 'name' | 'config'>,
    where: Prisma.Sql,
  ) {
    const found = field.name.startsWith(REVERSE_PREFIX)
      ? await this.reverseTarget(tx, ctx, object, field.name.slice(REVERSE_PREFIX.length))
      : await this.linkTarget(tx, ctx, object, field);
    if (!found) {
      throw validationFailed([
        { field: field.name, code: 'INVALID_FIELD', message: 'This field cannot be used for a column filter' },
      ]);
    }
    // The records on the far side of the link: its target, or for the reverse side its source.
    const far = Prisma.raw(found.target.reverse ? '"source_id"' : '"target_id"');
    const counts = await tx.$queryRaw<{ id: bigint | null; count: bigint }[]>(Prisma.sql`
      SELECT l.${far} AS id, count(*) AS count FROM object_record r
      LEFT JOIN LATERAL (SELECT a.${far} FROM association a WHERE ${linksFrom(found.target)}) l ON TRUE
      WHERE ${where}
      GROUP BY 1 ORDER BY count DESC, id ASC NULLS FIRST LIMIT 1001`);
    const rows = await tx.objectRecord.findMany({
      where: {
        id: { in: counts.flatMap((entry) => (entry.id === null ? [] : [entry.id])) },
        deletedAt: null,
      },
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return {
      results: counts.slice(0, 1000).map((entry) => ({
        value: entry.id === null ? null : String(entry.id),
        label:
          entry.id === null
            ? null
            : recordLabel(found.other, entry.id, byId.get(entry.id)?.properties),
        count: Number(entry.count),
      })),
      truncated: counts.length > 1000,
    };
  }

  /**
   * How many of the matching records each member has, by who is assigned (any role), owns, made
   * or last changed them. A record nobody is assigned to counts as no value; one with several
   * assignees counts under each. Members come back with their names as `label`.
   */
  private async memberFacets(tx: TenantTransaction, column: string, visible: Prisma.Sql) {
    const counts =
      column === 'assignee'
        ? await tx.$queryRaw<{ id: bigint | null; count: bigint }[]>(Prisma.sql`
            SELECT a."user_id" AS id, count(*) AS count FROM object_record r
            LEFT JOIN LATERAL (
              SELECT ra."user_id" FROM record_assignment ra
              WHERE ra."organization_id" = r."organization_id" AND ra."record_id" = r."id"
            ) a ON TRUE
            WHERE ${visible}
            GROUP BY 1 ORDER BY count DESC, id ASC NULLS FIRST LIMIT 1001`)
        : await tx.$queryRaw<{ id: bigint | null; count: bigint }[]>(Prisma.sql`
            SELECT ${Prisma.raw(`r."${column}"`)} AS id, count(*) AS count FROM object_record r
            WHERE ${visible}
            GROUP BY 1 ORDER BY count DESC, id ASC NULLS FIRST LIMIT 1001`);
    const users = await tx.user.findMany({
      where: { id: { in: counts.flatMap((entry) => (entry.id === null ? [] : [entry.id])) } },
      select: { id: true, name: true },
    });
    const names = new Map(users.map((user) => [user.id, user.name]));
    return {
      results: counts.slice(0, 1000).map((entry) => ({
        value: entry.id === null ? null : String(entry.id),
        label: entry.id === null ? null : (names.get(entry.id) ?? String(entry.id)),
        count: Number(entry.count),
      })),
      truncated: counts.length > 1000,
    };
  }

  /** Distinct values/counts over the complete visible result set, for header checklists. */
  async facets(ctx: RequestContext, objectName: string, body: unknown) {
    const input = parse(filterBody.extend({ field: z.string().min(1) }), body);
    assertCan(ctx, { record: ['read'] }, 'view records');
    return this.records.tenant(ctx, async (tx) => {
      const object = await this.schema.loadObject(tx, ctx, objectName);
      // The other side of a link has no field of its own to name: it is `reverse:<kind of link>`.
      const member = MEMBER_FACETS.includes(input.field);
      const field = input.field.startsWith(REVERSE_PREFIX)
        ? ({ name: input.field, type: 'LINK', sensitive: false, config: {} } as unknown as FieldDef)
        : object.fields.find((candidate) => candidate.name === input.field);
      if (!member && (!field || field.sensitive)) {
        throw validationFailed([
          {
            field: input.field,
            code: 'INVALID_FIELD',
            message: 'This field cannot be used for a column filter',
          },
        ]);
      }
      const groups = input.filter_groups as FilterGroup[];
      const scopes = await resolveScopes(tx, ctx, object.id, 'read');
      const targets = await this.linkTargets(tx, ctx, object, groups);
      // The records the caller may see that match every filter: what is counted, whichever field.
      const visible = Prisma.sql`r."organization_id" = ${ctx.organizationId} AND r."object_type_id" = ${object.id}
        AND r."deleted_at" IS NULL AND ${visibilitySql(ctx, scopes, 'read')}
        AND ${filterSql(groups, object.fields, targets)}
        AND ${assignedSql(input.assigned_to === 'me' ? ctx.userId : input.assigned_to)}
        AND ${ownedSql(input.owned_by === 'me' ? ctx.userId : input.owned_by)}`;
      if (member) return this.memberFacets(tx, input.field, visible);
      if (!field) return { results: [], truncated: false }; // unreachable: only a member field may be missing
      if (field.type === 'LINK') return this.linkFacets(tx, ctx, object, field, visible);
      // A record that holds several choices or members counts under each; one that holds none counts as no value.
      const several = holdsSeveralChoices(field) || holdsSeveralMembers(field);
      if (field.type === 'FILE') {
        throw validationFailed([
          { field: input.field, code: 'INVALID_FIELD', message: 'A file field has no values to list' },
        ]);
      }
      // A list of members can always be listed; any other field must have searching switched on.
      const column = holdsSeveralMembers(field)
        ? { expr: Prisma.sql`NULL` }
        : resolveColumn(input.field, object.fields, 'filter');
      if ('code' in column) throw validationFailed([column]);
      const values = await tx.$queryRaw<{ value: unknown; count: bigint }[]>(Prisma.sql`
        SELECT ${several ? Prisma.sql`e.value` : column.expr} AS value, count(*) AS count FROM object_record r
        ${several ? Prisma.sql`LEFT JOIN LATERAL jsonb_array_elements_text(${choicesOf(input.field)}) AS e(value) ON TRUE` : Prisma.empty}
        WHERE ${visible}
        GROUP BY 1 ORDER BY count DESC, value ASC NULLS FIRST LIMIT 1001`);
      return {
        results: values.slice(0, 1000).map((entry) => ({
          value:
            entry.value === null
              ? null
              : entry.value instanceof Date
                ? entry.value.toISOString()
                : String(entry.value),
          count: Number(entry.count),
        })),
        truncated: values.length > 1000,
      };
    });
  }

  /** Who is assigned to each of these records, as the sheet shows them. */
  private async assignmentsOf(tx: TenantTransaction, ctx: RequestContext, ids: bigint[]) {
    const rows = await tx.recordAssignment.findMany({
      where: { organizationId: ctx.organizationId, recordId: { in: ids } },
      orderBy: { id: 'asc' },
    });
    const users = await tx.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.userId))] } }, select: { id: true, name: true } });
    const byUser = new Map(users.map((u) => [u.id, u]));
    const grouped = new Map<bigint, { user_id: string; name: string | null; role: string }[]>();
    for (const row of rows) {
      const user = byUser.get(row.userId);
      const list = grouped.get(row.recordId) ?? [];
      list.push({ user_id: String(row.userId), name: user?.name ?? null, role: row.role });
      grouped.set(row.recordId, list);
    }
    return grouped;
  }

  private async search(
    ctx: RequestContext,
    objectName: string,
    groups: FilterGroup[],
    paging: { page?: number; page_size?: number },
    sorting: { field: string; direction: 'ASC' | 'DESC' } | undefined,
    include: { associations?: boolean; assignments?: boolean } = {},
    assignedTo?: bigint,
    ownedBy?: bigint,
  ) {
    assertCan(ctx, { record: ['read'] }, 'view records');
    const page = paging.page ?? 1;
    const pageSize = Math.min(paging.page_size ?? 20, MAX_PAGE_SIZE);

    return this.records.tenant(ctx, async (tx) => {
      const object = await this.schema.loadObject(tx, ctx, objectName);
      const scopes = await resolveScopes(tx, ctx, object.id, 'read');
      const targets = await this.linkTargets(tx, ctx, object, groups);
      const where = Prisma.sql`
        r."organization_id" = ${ctx.organizationId} AND r."object_type_id" = ${object.id} AND r."deleted_at" IS NULL
        AND ${visibilitySql(ctx, scopes, 'read')} AND ${filterSql(groups, object.fields, targets)}
        AND ${assignedSql(assignedTo)} AND ${ownedSql(ownedBy)}`;
      const order = orderSql(sorting, object.fields);

      const [{ total }] = await tx.$queryRaw<{ total: bigint }[]>(
        Prisma.sql`SELECT count(*) AS total FROM object_record r WHERE ${where}`,
      );
      const ids = (
        await tx.$queryRaw<{ id: bigint }[]>(
          Prisma.sql`SELECT r."id" FROM object_record r WHERE ${where} ORDER BY ${order} LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
        )
      ).map((row) => row.id);

      const rows = await tx.objectRecord.findMany({ where: { id: { in: ids } } });
      const byId = new Map(rows.map((row) => [row.id, row]));
      const linked = include.associations
        ? await this.associations.summaries(tx, ctx, object, ids)
        : undefined;
      const assigned = include.assignments ? await this.assignmentsOf(tx, ctx, ids) : undefined;
      const totalElements = Number(total);
      const totalPages = Math.ceil(totalElements / pageSize);
      const dtos = new Map((await this.records.dtos(tx, ctx, object, rows)).map((dto) => [BigInt(dto.id), dto]));
      return {
        results: ids.flatMap((id) => {
          const row = byId.get(id);
          return row
            ? [
                {
                  ...dtos.get(id)!,
                  ...(linked ? { associations: linked.get(id) ?? {} } : {}),
                  ...(assigned ? { assignments: assigned.get(id) ?? [] } : {}),
                },
              ]
            : [];
        }),
        metadata: {
          page,
          page_size: pageSize,
          total_elements: totalElements,
          total_pages: totalPages,
          has_next: page < totalPages,
          has_previous: page > 1,
        },
      };
    });
  }
}
