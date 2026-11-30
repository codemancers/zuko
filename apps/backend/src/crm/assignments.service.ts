import { Injectable } from '@nestjs/common';
import * as z from 'zod';
import type { RecordAssignment } from '../generated/prisma/client';
import type { RequestContext } from './context';
import { forbidden, notFound, parse, validationFailed } from './errors';
import { idField } from './ids';
import { assertCan, resolveScopes } from './permissions';
import { RecordsService, toId } from './records.service';
import { SchemaService } from './schema.service';

/**
 * What a member does on a record. Every role can open the record and change it, except
 * OBSERVER, which only reads (see visibilitySql).
 */
export const ASSIGNMENT_ROLES = ['ASSIGNEE', 'REVIEWER', 'COLLABORATOR', 'OBSERVER'] as const;

const assignBody = z.object({ user_id: idField, role: z.enum(ASSIGNMENT_ROLES).default('ASSIGNEE') });

const dto = (a: RecordAssignment, names: Map<bigint, string>) => ({
  id: String(a.id),
  record_id: String(a.recordId),
  user_id: String(a.userId),
  name: names.get(a.userId) ?? null,
  role: a.role,
  created_by: a.createdBy === null ? null : String(a.createdBy),
  created_at: a.createdAt.toISOString(),
});

const label = (a: Pick<RecordAssignment, 'userId' | 'role'>) => `user:${a.userId}:${a.role}`;

@Injectable()
export class AssignmentsService {
  constructor(
    private readonly records: RecordsService,
    private readonly schema: SchemaService,
  ) {}

  async list(ctx: RequestContext, objectName: string, rawId: string) {
    assertCan(ctx, { record: ['read'] }, 'view records');
    const recordId = toId(rawId, objectName);
    return this.records.tenant(ctx, async (tx) => {
      const object = await this.schema.loadObject(tx, ctx, objectName);
      await this.records.loadFor(tx, ctx, object, recordId, 'read');
      const rows = await tx.recordAssignment.findMany({
        where: { organizationId: ctx.organizationId, recordId },
        orderBy: { id: 'asc' },
      });
      const users = await tx.user.findMany({ where: { id: { in: rows.map((r) => r.userId) } }, select: { id: true, name: true } });
      const names = new Map(users.map((u) => [u.id, u.name]));
      return { results: rows.map((r) => dto(r, names)) };
    });
  }

  /** Assign a member to a record you can change, or change the role they already hold. */
  async assign(ctx: RequestContext, objectName: string, rawId: string, body: unknown) {
    assertCan(ctx, { record: ['update'] }, 'assign records');
    const recordId = toId(rawId, objectName);
    const input = parse(assignBody, body);

    return this.records.tenant(ctx, async (tx) => {
      const object = await this.schema.loadObject(tx, ctx, objectName);
      await this.records.loadFor(tx, ctx, object, recordId, 'write');
      const member = await tx.member.findFirst({ where: { organizationId: ctx.organizationId, userId: input.user_id }, select: { id: true } });
      if (!member) {
        throw validationFailed([{ field: 'user_id', code: 'INVALID_FIELD', message: 'That user is not a member of this organization' }]);
      }
      await this.assertReach(tx, ctx, object.id, input.user_id);
      const existing = await tx.recordAssignment.findFirst({ where: { organizationId: ctx.organizationId, recordId, userId: input.user_id } });
      if (existing?.role === input.role) {
        return await this.one(tx, existing);
      }
      const row = existing
        ? await tx.recordAssignment.update({ where: { id: existing.id }, data: { role: input.role } })
        : await tx.recordAssignment.create({
            data: { organizationId: ctx.organizationId, recordId, userId: input.user_id, role: input.role, createdBy: ctx.userId },
          });
      await this.records.logChange(tx, ctx, object, recordId, 'UPDATE', {
        assigned: { old: existing ? label(existing) : null, new: label(row) },
      });
      return await this.one(tx, row);
    });
  }

  async unassign(ctx: RequestContext, objectName: string, rawId: string, rawUserId: string) {
    assertCan(ctx, { record: ['update'] }, 'assign records');
    const recordId = toId(rawId, objectName);
    const userId = toId(rawUserId, 'user');
    return this.records.tenant(ctx, async (tx) => {
      const object = await this.schema.loadObject(tx, ctx, objectName);
      await this.records.loadFor(tx, ctx, object, recordId, 'write');
      const row = await tx.recordAssignment.findFirst({ where: { organizationId: ctx.organizationId, recordId, userId } });
      if (!row) {
        throw notFound('That user is not assigned to this record');
      }
      await tx.recordAssignment.delete({ where: { id: row.id } });
      await this.records.logChange(tx, ctx, object, recordId, 'UPDATE', { assigned: { old: label(row), new: null } });
      return { user_id: String(userId), deleted: true };
    });
  }

  /**
   * Giving a record to someone opens it to them, so it follows the rule for setting an owner: the
   * write scope decides how far beyond yourself you can reach. All records reaches anyone; the
   * others reach yourself, your reports, and the people on your teams.
   */
  private async assertReach(tx: Parameters<Parameters<RecordsService['tenant']>[1]>[0], ctx: RequestContext, objectTypeId: bigint, userId: bigint) {
    const scopes = await resolveScopes(tx, ctx, objectTypeId, 'write');
    if (scopes.has('ALL') || userId === ctx.userId) {
      return;
    }
    if (scopes.has('OWN_AND_REPORTS')) {
      const report = await tx.memberHierarchy.findFirst({
        where: { organizationId: ctx.organizationId, ancestorId: ctx.userId, descendantId: userId },
      });
      if (report) return;
    }
    if (scopes.has('TEAM') && ctx.teamIds.length > 0) {
      const teammate = await tx.teamMember.findFirst({ where: { teamId: { in: ctx.teamIds }, userId } });
      if (teammate) return;
    }
    throw forbidden('You are not allowed to assign that member to this record');
  }

  private async one(tx: Parameters<Parameters<RecordsService['tenant']>[1]>[0], row: RecordAssignment) {
    const user = await tx.user.findUnique({ where: { id: row.userId }, select: { id: true, name: true } });
    return dto(row, new Map(user ? [[user.id, user.name]] : []));
  }
}
