import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import * as z from 'zod';
import { Prisma } from '../generated/prisma/client';
import type { TenantTransaction } from '../prisma/prisma.service';
import type { RequestContext } from './context';
import { CrmError, badRequest, parse, validationFailed } from './errors';
import { AssociationsService } from './associations.service';
import { assertCan } from './permissions';
import { RecordsService } from './records.service';
import { SchemaService, type ObjectWithFields } from './schema.service';
import { idField } from './ids';

/** What a provider's record is about, by the object that holds it. */
export const SUBJECT_BY_OBJECT: Readonly<Record<string, SourceSubject>> = {
  contact: 'PERSON',
  prospect: 'PERSON',
  lead: 'PERSON',
  company: 'ORGANIZATION',
  campaign: 'CAMPAIGN',
};

export type SourceSubject = 'PERSON' | 'ORGANIZATION' | 'CAMPAIGN';

const MAX_BATCH = 200;
const MAX_PAYLOAD_BYTES = 1_000_000;
const MAX_LINKS = 50;

const sourceRef = z.object({
  provider: z
    .string()
    .regex(/^[a-z][a-z0-9_]{0,49}$/, 'must be lowercase letters, digits and underscores'),
  subject: z.enum(['PERSON', 'ORGANIZATION', 'CAMPAIGN']),
  id: z.string().trim().min(1).max(200),
});

const sourceBody = sourceRef.extend({
  // The provider's second id for the same thing, when it has one (an Apollo person id behind a Contact id).
  secondary_id: z.string().trim().min(1).max(200).optional(),
  payload: z
    .record(z.string(), z.unknown())
    .refine((p) => Buffer.byteLength(JSON.stringify(p)) <= MAX_PAYLOAD_BYTES, 'payload is larger than 1 MB'),
  // When the provider returned it. Defaults to now; a backfill passes the real time so history stays in order.
  fetched_at: z.iso.datetime({ offset: true }).optional(),
  // Evidence beyond the ids. Only an email the provider has verified counts; a name never does.
  match: z.object({ verified_email: z.string().trim().min(3).max(320).optional() }).optional(),
});

const linkBody = z.object({
  association: z.string().min(1).max(100),
  target: z.union([z.object({ record_id: idField }), z.object({ source: sourceRef })]),
  // What the source system said about the link (status, dates). Replaced with the latest sent.
  meta: z.record(z.string(), z.unknown()).optional(),
});

export const sourceItem = z.object({
  /** Attach the source to this record instead of finding one by its ids. */
  record_id: idField.optional(),
  properties: z.record(z.string(), z.unknown()).default({}),
  /** Boolean fields to set to true (unsubscribed, do-not-call, bounced). They can only be tightened, never cleared, from a source. */
  restrictions: z.record(z.string(), z.literal(true)).optional(),
  owner_id: idField.nullable().optional(),
  team_id: idField.nullable().optional(),
  source: sourceBody,
  links: z.array(linkBody).max(MAX_LINKS).optional(),
});
export type SourceItem = z.infer<typeof sourceItem>;

export const batchBody = z.object({ items: z.array(z.unknown()).min(1).max(MAX_BATCH) });

const queryBody = z
  .object({
    record_ids: z.array(idField).min(1).max(MAX_BATCH).optional(),
    sources: z.array(sourceRef).min(1).max(MAX_BATCH).optional(),
    include_payload: z.boolean().default(false),
    history: z.boolean().default(false),
  })
  .refine((b) => (b.record_ids === undefined) !== (b.sources === undefined), 'Send record_ids or sources, not both');

type Props = Record<string, unknown>;

/** Key order does not change what a payload says, so it must not change its hash. */
const canonical = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Props)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
};
export const payloadHash = (payload: unknown) => `sha256:${createHash('sha256').update(canonical(payload)).digest('hex')}`;

const isEmpty = (value: unknown) =>
  value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);

export type Outcome = 'created' | 'reused' | 'updated' | 'conflicted' | 'error';
export interface LinkResult {
  association: string;
  target_record_id: string | null;
  outcome: 'created' | 'reused' | 'unresolved' | 'conflicted' | 'error';
  message?: string;
}
export interface ItemResult {
  index: number;
  outcome: Outcome;
  record_id: string | null;
  enrichment: 'appended' | 'unchanged' | 'none';
  links: LinkResult[];
  conflict?: { reason: string; message: string; candidates: string[] };
  error?: { code: string; message: string };
}

/** One identity could mean more than one record, or a record that already has a different identity. */
class IdentityConflict extends Error {
  constructor(
    readonly reason: string,
    message: string,
    readonly candidates: bigint[],
  ) {
    super(message);
  }
}

type Rows = { recordId: bigint; externalId: string | null; secondaryExternalId: string | null }[];

@Injectable()
export class SourcesService {
  private readonly logger = new Logger(SourcesService.name);

  constructor(
    private readonly records: RecordsService,
    private readonly associations: AssociationsService,
    private readonly schema: SchemaService,
  ) {}

  /**
   * Save a provider's response for a record. The same response again adds nothing; a changed one is
   * added beside the old ones, and the newest by `fetchedAt` is the current one.
   */
  async recordSource(
    tx: TenantTransaction,
    ctx: RequestContext,
    recordId: bigint,
    source: { provider: string; subject: SourceSubject; externalId: string | null; secondaryExternalId?: string | null; payload: unknown; fetchedAt?: Date },
  ): Promise<'appended' | 'unchanged'> {
    const hash = payloadHash(source.payload);
    const same = await tx.recordEnrichment.findFirst({
      where: { organizationId: ctx.organizationId, recordId, provider: source.provider, subject: source.subject, payloadHash: hash },
      orderBy: { fetchedAt: 'desc' },
    });
    if (same) {
      // A later response may bring an id the first one did not have; keep it.
      const gaps: Prisma.RecordEnrichmentUpdateInput = {};
      if (same.secondaryExternalId === null && source.secondaryExternalId) gaps.secondaryExternalId = source.secondaryExternalId;
      if (same.externalId === null && source.externalId) gaps.externalId = source.externalId;
      if (Object.keys(gaps).length > 0) await tx.recordEnrichment.update({ where: { id: same.id }, data: gaps });
      return 'unchanged';
    }
    await tx.recordEnrichment.create({
      data: {
        organizationId: ctx.organizationId,
        recordId,
        provider: source.provider,
        subject: source.subject,
        externalId: source.externalId,
        secondaryExternalId: source.secondaryExternalId ?? null,
        payload: source.payload as Prisma.InputJsonValue,
        payloadHash: hash,
        requestedBy: ctx.userId,
        ...(source.fetchedAt ? { fetchedAt: source.fetchedAt } : {}),
      },
    });
    return 'appended';
  }

  /** Live records of the object that hold any of these ids (either of a source's two ids, in either column). */
  private async holders(tx: TenantTransaction, ctx: RequestContext, object: ObjectWithFields, provider: string, subject: SourceSubject, ids: string[]): Promise<Rows> {
    return tx.$queryRaw<Rows>(Prisma.sql`
      SELECT DISTINCT e."record_id" AS "recordId", e."external_id" AS "externalId", e."secondary_external_id" AS "secondaryExternalId"
      FROM record_enrichment e
      JOIN object_record r ON r."organization_id" = e."organization_id" AND r."id" = e."record_id"
      WHERE e."organization_id" = ${ctx.organizationId} AND e."provider" = ${provider} AND e."subject" = ${subject}
        AND (e."external_id" = ANY(${ids}::text[]) OR e."secondary_external_id" = ANY(${ids}::text[]))
        AND r."object_type_id" = ${object.id} AND r."deleted_at" IS NULL`);
  }

  /** Which record this source is. At most one; more than one, or a record that already has other ids, is a conflict. */
  private async resolve(tx: TenantTransaction, ctx: RequestContext, object: ObjectWithFields, item: SourceItem): Promise<bigint | null> {
    const { source } = item;
    const ids = [source.id, ...(source.secondary_id ? [source.secondary_id] : [])];
    const held = await this.holders(tx, ctx, object, source.provider, source.subject, ids);
    const byRecord = new Set(held.map((row) => row.recordId));

    const explicit = item.record_id ?? null;
    if (explicit !== null) {
      const others = [...byRecord].filter((id) => id !== explicit);
      if (others.length > 0) {
        throw new IdentityConflict('ids_belong_to_other_record', `These ids already belong to another ${object.slug}`, await this.readable(tx, ctx, object, others));
      }
      await this.assertNoOtherIdentity(tx, ctx, source, explicit);
      return explicit;
    }

    if (byRecord.size > 1) {
      throw new IdentityConflict('ids_point_to_different_records', `The ids name more than one ${object.slug}`, await this.readable(tx, ctx, object, [...byRecord]));
    }
    if (byRecord.size === 1) {
      const [recordId] = [...byRecord];
      await this.assertNoOtherIdentity(tx, ctx, source, recordId);
      return recordId;
    }

    // No id matched. A provider-verified email is evidence; a name never is.
    const email = source.match?.verified_email;
    if (!email) return null;
    const byEmail = await tx.$queryRaw<{ id: bigint }[]>(Prisma.sql`
      SELECT "id" FROM object_record
      WHERE "organization_id" = ${ctx.organizationId} AND "object_type_id" = ${object.id} AND "deleted_at" IS NULL
        AND lower("properties"->>'email') = lower(${email})`);
    if (byEmail.length > 1) {
      throw new IdentityConflict('email_matches_several_records', `More than one ${object.slug} has that email`, await this.readable(tx, ctx, object, byEmail.map((r) => r.id)));
    }
    if (byEmail.length === 1) {
      await this.assertNoOtherIdentity(tx, ctx, source, byEmail[0].id);
      return byEmail[0].id;
    }
    return null;
  }

  /** A record already tied to a different provider id is somebody else, whatever the email says. */
  private async assertNoOtherIdentity(tx: TenantTransaction, ctx: RequestContext, source: z.infer<typeof sourceBody>, recordId: bigint) {
    const rows = await tx.recordEnrichment.findMany({
      where: { organizationId: ctx.organizationId, recordId, provider: source.provider, subject: source.subject },
      select: { externalId: true, secondaryExternalId: true },
    });
    const mine = new Set([source.id, ...(source.secondary_id ? [source.secondary_id] : [])]);
    // An id is "another's" when the record holds one for this provider that is none of ours. A person id stored as
    // the primary id by an earlier lookup is ours when this source names it as its secondary id.
    const primaries = new Set(rows.flatMap((r) => (r.externalId ? [r.externalId] : [])));
    const secondaries = new Set(rows.flatMap((r) => (r.secondaryExternalId ? [r.secondaryExternalId] : [])));
    const foreignPrimary = [...primaries].some((id) => !mine.has(id));
    const foreignSecondary = source.secondary_id !== undefined && secondaries.size > 0 && !secondaries.has(source.secondary_id);
    if (foreignPrimary || foreignSecondary) {
      throw new IdentityConflict('record_has_different_source_id', `That ${source.subject.toLowerCase()} already has a different ${source.provider} id`, [recordId]);
    }
  }

  /** Candidates the caller may read; others are not named. */
  private async readable(tx: TenantTransaction, ctx: RequestContext, object: ObjectWithFields, ids: bigint[]) {
    const ok: bigint[] = [];
    for (const id of ids) if (await this.records.canTouch(tx, ctx, object, id, 'read')) ok.push(id);
    return ok;
  }

  /** Values that fill an empty field only; a field with a value, typed by a person or not, is left alone. */
  private fillable(object: ObjectWithFields, current: Props, wanted: Props): Props {
    const fill: Props = {};
    for (const [name, value] of Object.entries(wanted)) {
      if (isEmpty(value)) continue;
      if (isEmpty(current[name])) fill[name] = value;
    }
    return fill;
  }

  private restrictionValues(object: ObjectWithFields, restrictions: Record<string, true> | undefined, current: Props): Props {
    const set: Props = {};
    const errors = [];
    for (const name of Object.keys(restrictions ?? {})) {
      const field = object.fields.find((f) => f.name === name);
      if (!field || field.type !== 'BOOLEAN') {
        errors.push({ field: name, code: 'INVALID_FIELD', message: `'${name}' must be a boolean field of ${object.slug}` });
      } else if (current[name] !== true) {
        set[name] = true;
      }
    }
    if (errors.length > 0) throw validationFailed(errors);
    return set;
  }

  /** One item, atomically: find or create the record, keep the payload, then the links. */
  private async applyOne(ctx: RequestContext, object: ObjectWithFields, item: SourceItem): Promise<ItemResult> {
    const subject = SUBJECT_BY_OBJECT[object.slug];
    if (subject === undefined || subject !== item.source.subject) {
      throw badRequest('SOURCE_SUBJECT_MISMATCH', `A ${object.slug} takes a source about ${subject ?? 'nothing'}, not ${item.source.subject}`);
    }
    const isCampaign = object.slug === 'campaign';
    const { source } = item;

    const core = await this.records.tenant(ctx, async (tx) => {
      const recordId = await this.resolve(tx, ctx, object, item);
      // A campaign from a source never starts: whatever the source says, ours is paused, and activating is a person's choice.
      const wanted: Props = { ...item.properties };
      if (isCampaign) delete wanted['status'];

      let outcome: 'created' | 'reused' | 'updated';
      let id: bigint;
      if (recordId === null) {
        const restricted = this.restrictionValues(object, item.restrictions, {});
        const dto = await this.records.createIn(tx, ctx, object, {
          properties: { ...wanted, ...restricted, ...(isCampaign ? { status: 'paused' } : {}) },
          owner_id: item.owner_id,
          team_id: item.team_id,
        });
        id = BigInt(dto.id);
        outcome = 'created';
      } else {
        id = recordId;
        const row = await this.records.loadFor(tx, ctx, object, id, 'write');
        const current = row.properties as Props;
        const fill = this.fillable(object, current, wanted);
        const restricted = this.restrictionValues(object, item.restrictions, current);
        const set = { ...fill, ...restricted, ...(isCampaign && isEmpty(current['status']) ? { status: 'paused' } : {}) };
        if (Object.keys(set).length > 0) {
          await this.records.updateIn(tx, ctx, object, id, { properties: set });
          outcome = 'updated';
        } else {
          outcome = 'reused';
        }
      }

      const enrichment = await this.recordSource(tx, ctx, id, {
        provider: source.provider,
        subject: source.subject,
        externalId: source.id,
        secondaryExternalId: source.secondary_id,
        payload: source.payload,
        fetchedAt: source.fetched_at ? new Date(source.fetched_at) : undefined,
      });
      // A changed payload on an otherwise untouched record is still an update to what we know.
      if (outcome === 'reused' && enrichment === 'appended') outcome = 'updated';
      return { id, outcome, enrichment };
    });

    // Links go in their own transaction: they reuse the link rules (scopes, one-only links, history),
    // and an interrupted item is finished by sending it again, since the record is already found by its ids.
    const links: LinkResult[] = [];
    for (const link of item.links ?? []) links.push(await this.applyLink(ctx, object, core.id, link));
    return { index: 0, outcome: core.outcome, record_id: String(core.id), enrichment: core.enrichment, links };
  }

  private async applyLink(ctx: RequestContext, object: ObjectWithFields, recordId: bigint, link: z.infer<typeof linkBody>): Promise<LinkResult> {
    const base = { association: link.association };
    try {
      const def = await this.records.tenant(ctx, (tx) =>
        tx.associationDefinition.findFirst({ where: { organizationId: ctx.organizationId, name: link.association, isActive: true } }),
      );
      if (!def) return { ...base, target_record_id: null, outcome: 'error', message: `No link '${link.association}'` };
      const forward = def.sourceObjectTypeId === object.id;
      const otherTypeId = forward ? def.targetObjectTypeId : def.sourceObjectTypeId;

      let targetId: bigint;
      if ('record_id' in link.target) {
        targetId = link.target.record_id;
      } else {
        const ref = link.target.source;
        const found = await this.records.tenant(ctx, (tx) =>
          tx.$queryRaw<{ id: bigint }[]>(Prisma.sql`
            SELECT DISTINCT r."id" FROM record_enrichment e
            JOIN object_record r ON r."organization_id" = e."organization_id" AND r."id" = e."record_id"
            WHERE e."organization_id" = ${ctx.organizationId} AND e."provider" = ${ref.provider} AND e."subject" = ${ref.subject}
              AND (e."external_id" = ${ref.id} OR e."secondary_external_id" = ${ref.id})
              AND r."object_type_id" = ${otherTypeId} AND r."deleted_at" IS NULL`),
        );
        if (found.length === 0) return { ...base, target_record_id: null, outcome: 'unresolved', message: `No ${ref.provider} ${ref.subject.toLowerCase()} ${ref.id} has been loaded yet` };
        if (found.length > 1) return { ...base, target_record_id: null, outcome: 'conflicted', message: `${ref.id} names more than one record` };
        targetId = found[0].id;
      }

      const sourceId = forward ? recordId : targetId;
      const targetSide = forward ? targetId : recordId;
      const existed = await this.records.tenant(ctx, async (tx) => (await tx.association.count({ where: { organizationId: ctx.organizationId, definitionId: def.id, sourceId, targetId: targetSide } })) > 0);
      if (!existed) await this.associations.link(ctx, object.slug, String(recordId), link.association, { record_id: String(targetId) });
      if (link.meta !== undefined) {
        await this.records.tenant(ctx, (tx) =>
          tx.association.updateMany({
            where: { organizationId: ctx.organizationId, definitionId: def.id, sourceId, targetId: targetSide },
            data: { meta: link.meta as Prisma.InputJsonValue },
          }),
        );
      }
      return { ...base, target_record_id: String(targetId), outcome: existed ? 'reused' : 'created' };
    } catch (error) {
      if (error instanceof CrmError) return { ...base, target_record_id: null, outcome: 'error', message: error.message };
      // The record is already saved; say that this link was not, and let a resend finish it.
      return { ...base, target_record_id: null, outcome: 'error', message: this.unexpected(error).message };
    }
  }

  /**
   * An error nobody planned for (the database refused a value, say). It is reported on the item and the
   * batch carries on. Only what kind of error it was is logged: its message can quote the payload.
   */
  private unexpected(error: unknown) {
    const kind = error instanceof Error ? error.constructor.name : typeof error;
    const code = (error as { code?: unknown } | null)?.code;
    this.logger.error(`An imported item was not saved (${kind}${typeof code === 'string' ? ` ${code}` : ''})`);
    return { code: 'IMPORT_FAILED', message: 'This item could not be saved. The others in the batch are not affected; send it again once the cause is fixed.' };
  }

  /** One item: a conflict or an error is reported on the item, so one bad item never fails the batch. */
  private async runItem(ctx: RequestContext, object: ObjectWithFields, raw: unknown, index: number): Promise<ItemResult> {
    const empty = { index, record_id: null, enrichment: 'none' as const, links: [] };
    const parsed = sourceItem.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return { ...empty, outcome: 'error', error: { code: 'VALIDATION_FAILED', message: `${issue.path.join('.') || '(item)'}: ${issue.message}` } };
    }
    try {
      return { ...(await this.applyOne(ctx, object, parsed.data)), index };
    } catch (error) {
      if (error instanceof IdentityConflict) {
        return { ...empty, outcome: 'conflicted', conflict: { reason: error.reason, message: error.message, candidates: error.candidates.map(String) } };
      }
      if (error instanceof CrmError) {
        return { ...empty, outcome: 'error', error: { code: error.code, message: error.message } };
      }
      return { ...empty, outcome: 'error', error: this.unexpected(error) };
    }
  }

  /** Records with their sources, in order. Items run one after another, each in its own transaction. */
  async upsertMany(ctx: RequestContext, objectName: string, body: unknown) {
    assertCan(ctx, { record: ['create', 'update'] }, 'import records');
    const input = parse(batchBody, body);
    const object = await this.records.tenant(ctx, (tx) => this.schema.loadObject(tx, ctx, objectName));
    const results: ItemResult[] = [];
    for (const [index, raw] of input.items.entries()) results.push(await this.runItem(ctx, object, raw, index));
    const count = (outcome: Outcome) => results.filter((r) => r.outcome === outcome).length;
    return {
      results,
      summary: { created: count('created'), reused: count('reused'), updated: count('updated'), conflicted: count('conflicted'), error: count('error') },
    };
  }

  /** One record with a source: the same as a batch of one, but a conflict or an error is an error response. */
  async upsertOne(ctx: RequestContext, objectName: string, body: unknown, recordId?: string) {
    assertCan(ctx, { record: ['create', 'update'] }, 'import records');
    const raw = recordId === undefined ? body : { ...(body as Props), record_id: recordId };
    const object = await this.records.tenant(ctx, (tx) => this.schema.loadObject(tx, ctx, objectName));
    const result = await this.runItem(ctx, object, raw, 0);
    if (result.outcome === 'conflicted') {
      throw new CrmError(409, 'SOURCE_IDENTITY_CONFLICT', result.conflict!.message, []);
    }
    if (result.outcome === 'error') {
      throw new CrmError(result.error!.code === 'IMPORT_FAILED' ? 500 : 400, result.error!.code, result.error!.message);
    }
    const record = await this.records.get(ctx, objectName, result.record_id!);
    return { ...record, source_result: { outcome: result.outcome, enrichment: result.enrichment, links: result.links } };
  }

  /** Whether a request body asks for the source path. */
  static wantsSource(body: unknown) {
    return typeof body === 'object' && body !== null && (body as Props)['source'] !== undefined;
  }

  /** What providers said about records, by record or by the provider's own id. */
  async query(ctx: RequestContext, body: unknown) {
    assertCan(ctx, { record: ['read'] }, 'view records');
    const input = parse(queryBody, body);
    return this.records.tenant(ctx, async (tx) => {
      let recordIds: bigint[];
      const unmatched: z.infer<typeof sourceRef>[] = [];
      const lookups = new Map<string, z.infer<typeof sourceRef>>();
      const owners = new Map<string, bigint[]>();
      if (input.record_ids) {
        recordIds = [...new Set(input.record_ids)];
      } else {
        const found = new Set<bigint>();
        for (const ref of input.sources!) {
          const rows = await tx.$queryRaw<{ id: bigint }[]>(Prisma.sql`
            SELECT DISTINCT e."record_id" AS "id" FROM record_enrichment e
            JOIN object_record r ON r."organization_id" = e."organization_id" AND r."id" = e."record_id"
            WHERE e."organization_id" = ${ctx.organizationId} AND e."provider" = ${ref.provider} AND e."subject" = ${ref.subject}
              AND (e."external_id" = ${ref.id} OR e."secondary_external_id" = ${ref.id}) AND r."deleted_at" IS NULL`);
          const key = `${ref.provider}|${ref.subject}|${ref.id}`;
          lookups.set(key, ref);
          owners.set(key, rows.map((r) => r.id));
          rows.forEach((r) => found.add(r.id));
        }
        recordIds = [...found];
      }

      const rows = await tx.objectRecord.findMany({ where: { organizationId: ctx.organizationId, id: { in: recordIds }, deletedAt: null }, select: { id: true, objectTypeId: true } });
      const objects = new Map<bigint, ObjectWithFields>();
      const visible = new Set<bigint>();
      for (const row of rows) {
        if (!objects.has(row.objectTypeId)) {
          const type = await tx.objectType.findUniqueOrThrow({ where: { id: row.objectTypeId } });
          objects.set(row.objectTypeId, await this.schema.loadObject(tx, ctx, type.slug));
        }
        if (await this.records.canTouch(tx, ctx, objects.get(row.objectTypeId)!, row.id, 'read')) visible.add(row.id);
      }

      for (const [key, ref] of lookups) if (!(owners.get(key) ?? []).some((id) => visible.has(id))) unmatched.push(ref);

      const enrichments = await tx.recordEnrichment.findMany({
        where: { organizationId: ctx.organizationId, recordId: { in: [...visible] } },
        orderBy: [{ fetchedAt: 'desc' }, { id: 'desc' }],
        ...(input.include_payload ? {} : { omit: { payload: true } }),
      });
      const typeOf = new Map(rows.map((r) => [r.id, objects.get(r.objectTypeId)!.slug]));
      const results = [...visible].sort((a, b) => (a < b ? -1 : 1)).map((recordId) => {
        const own = enrichments.filter((e) => e.recordId === recordId);
        const seen = new Set<string>();
        const sources = own.flatMap((e) => {
          const key = `${e.provider}|${e.subject}`;
          const current = !seen.has(key);
          seen.add(key);
          if (!current && !input.history) return [];
          return [
            {
              provider: e.provider,
              subject: e.subject,
              id: e.externalId,
              secondary_id: e.secondaryExternalId,
              payload_hash: e.payloadHash,
              fetched_at: e.fetchedAt.toISOString(),
              current,
              ...(input.include_payload ? { payload: (e as { payload?: unknown }).payload } : {}),
            },
          ];
        });
        return { record_id: String(recordId), object: typeOf.get(recordId), sources };
      });
      return { results, unmatched };
    });
  }
}
