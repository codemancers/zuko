import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import axios from 'axios';
import { Client } from 'pg';
import type { ToolContext } from 'eve/tools';
import create from '../agent/tools/create_record';
import update from '../agent/tools/update_record';
import remove from '../agent/tools/delete_record';
import get from '../agent/tools/get_record';
import history from '../agent/tools/get_record_history';
import list from '../agent/tools/list_records';
import filter from '../agent/tools/filter_records';
import count from '../agent/tools/count_records';
import countBy from '../agent/tools/count_by_field';
import link from '../agent/tools/link_record';
import unlink from '../agent/tools/unlink_record';
import linked from '../agent/tools/list_linked_records';
import addComment from '../agent/tools/add_comment';
import updateComment from '../agent/tools/update_comment';
import deleteComment from '../agent/tools/delete_comment';
import listComments from '../agent/tools/list_comments';
import activity from '../agent/tools/get_record_activity';
import assign from '../agent/tools/assign_record';
import unassign from '../agent/tools/unassign_record';
import assignments from '../agent/tools/list_assignments';
import sourcesTool from '../agent/tools/get_sources';
import importRecords from '../agent/tools/import_records';

const BASE = process.env.BACKEND_URL || 'http://localhost:3000';
const run = `${Date.now().toString(36)}-${process.pid}`;
const email = `owner-${run}@harness-tools.test`;
let userId = '';
let organizationId = '';
let cookie = '';
let ctx: ToolContext;

async function withDb<T>(work: (db: Client) => Promise<T>): Promise<T> {
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await db.connect();
  try {
    return await work(db);
  } finally {
    await db.end();
  }
}

async function post(path: string, data?: unknown) {
  const response = await axios.post(`${BASE}${path}`, data, {
    headers: { Origin: process.env.FRONTEND_URL || 'http://localhost:4200', Cookie: cookie },
    validateStatus: () => true,
  });
  if (response.headers['set-cookie'])
    cookie = response.headers['set-cookie'].map((value: string) => value.split(';')[0]).join('; ');
  if (response.status !== 200 && response.status !== 201) throw new Error(JSON.stringify(response.data));
  return response.data;
}

describe.skipIf(!process.env.TEST_DATABASE_URL)('CRM tool integration', () => {
  beforeAll(async () => {
    if (process.env.DATABASE_URL !== process.env.TEST_DATABASE_URL)
      throw new Error(
        'DATABASE_URL and TEST_DATABASE_URL must identify the running backend dedicated test database',
      );
    userId = (
      await post('/auth/sign-up/email', {
        name: 'Harness tool owner',
        email,
        password: 'Harness-executor-test-2026!',
      })
    ).user.id;
    await withDb((db) => db.query('UPDATE "user" SET "email_verified"=true WHERE id=$1', [userId]));
    organizationId = (
      await post('/auth/organization/create', {
        name: 'Harness tool checks',
        slug: `harness-tools-${run}`,
      })
    ).id;
    const deadline = Date.now() + 30_000;
    for (;;) {
      const ready = await withDb(
        async (db) =>
          (
            await db.query('SELECT status FROM organization_setup WHERE "organization_id"=$1', [
              organizationId,
            ])
          ).rows[0]?.status === 'ready',
      );
      if (ready) break;
      if (Date.now() > deadline) throw new Error('Organization provisioning did not finish');
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const route = await post('/api/v1/eve/token');
    const claims = JSON.parse(
      Buffer.from(route.access_token.split('.')[1], 'base64url').toString(),
    );
    ctx = {
      session: {
        auth: {
          current: {
            principalType: 'user',
            attributes: {
              'urn:zuko:harness_grant': claims['urn:zuko:harness_grant'],
              'urn:zuko:org_id': claims['urn:zuko:org_id'],
            },
          },
        },
      },
      abortSignal: new AbortController().signal,
    } as unknown as ToolContext;
  }, 60_000);

  afterAll(
    async () =>
      withDb(async (db) => {
        await db.query('BEGIN');
        await db.query("SELECT set_config('app.audit_purge','on',true)");
        await db.query('DELETE FROM audit_event WHERE "organization_id"=$1 OR "actor_id"=$2', [
          organizationId || '0',
          userId || '0',
        ]);
        await db.query('DELETE FROM record_change WHERE "organization_id"=$1', [
          organizationId || '0',
        ]);
        await db.query('DELETE FROM object_record WHERE "organization_id"=$1', [
          organizationId || '0',
        ]);
        await db.query('DELETE FROM organization WHERE id=$1', [organizationId || '0']);
        await db.query('DELETE FROM "user" WHERE email=$1', [email]);
        await db.query('COMMIT');
      }),
    60_000,
  );

  // Exercise CRM executors independently of model output.
  it('maps CRM mutations, queries, links and audit history to the real REST services', async () => {
    const contact = await create.execute!(
      { object: 'contact', properties: { first_name: 'Ada', last_name: 'Lovelace' } },
      ctx,
    );
    expect(
      (await history.execute!({ object: 'contact', id: contact.id }, ctx)).results[0],
    ).toMatchObject({ actor_type: 'AGENT' });
    const company = await create.execute!(
      { object: 'company', properties: { name: 'Analytical Engines' } },
      ctx,
    );
    expect(contact.owner_id).toBe(userId);
    const changed = await update.execute!(
      { object: 'contact', id: contact.id, properties: { first_name: 'Augusta Ada' } },
      ctx,
    );
    expect(changed.properties.first_name).toBe('Augusta Ada');
    expect(
      (await get.execute!({ object: 'contact', id: contact.id }, ctx)).properties.first_name,
    ).toBe('Augusta Ada');
    const connection = await link.execute!(
      { object: 'contact', id: contact.id, link: 'contact_company', record_id: company.id },
      ctx,
    );
    expect(connection.results).toEqual([{ id: company.id, label: 'Analytical Engines' }]);
    expect(
      (await linked.execute!({ object: 'company', id: company.id, link: 'contact_company' }, ctx))
        .results,
    ).toEqual([expect.objectContaining({ id: contact.id })]);
    const listed = await list.execute!(
      { object: 'contact', page_size: 5, sort: 'first_name,asc', include_links: true },
      ctx,
    );
    expect(listed.results[0].associations.contact_company).toEqual([
      { id: company.id, label: 'Analytical Engines' },
    ]);
    const found = await filter.execute!(
      {
        object: 'contact',
        include_links: true,
        filter_groups: [
          { filters: [{ field_path: 'first_name', operator: 'EQUALS', value: 'Augusta Ada' }] },
        ],
      },
      ctx,
    );
    expect(found.results.map((record: { id: string }) => record.id)).toEqual([contact.id]);

    // A link field filters by the records it links to, and can be counted by them.
    const byCompany = await filter.execute!(
      {
        object: 'contact',
        filter_groups: [{ filters: [{ field_path: 'companies', operator: 'IN', values: [company.id] }] }],
      },
      ctx,
    );
    expect(byCompany.results.map((record: { id: string }) => record.id)).toEqual([contact.id]);
    expect(
      await count.execute!(
        {
          object: 'contact',
          filter_groups: [{ filters: [{ field_path: 'companies', operator: 'IN', values: [company.id] }] }],
        },
        ctx,
      ),
    ).toEqual({ object: 'contact', count: 1 });
    const perCompany = await countBy.execute!(
      { object: 'contact', field: 'companies', filter_groups: [] },
      ctx,
    );
    expect(perCompany.results).toEqual(
      expect.arrayContaining([{ value: company.id, label: 'Analytical Engines', count: 1 }]),
    );
    expect((await history.execute!({ object: 'contact', id: contact.id }, ctx)).results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: 'CREATE', actor_type: 'AGENT' }),
        expect.objectContaining({ action: 'UPDATE', actor_type: 'AGENT' }),
      ]),
    );
    expect(
      (
        await unlink.execute!(
          { object: 'contact', id: contact.id, link: 'contact_company', record_id: company.id },
          ctx,
        )
      ).results,
    ).toEqual([]);
    expect((await remove.execute!({ object: 'contact', id: contact.id }, ctx)).deleted).toBe(true);
    expect((await get.execute!({ object: 'contact', id: contact.id }, ctx)).zuko_error.code).toBe(
      'NOT_FOUND',
    );
  });

  it('links and unlinks several records in one call, all or none', async () => {
    const company = await create.execute!({ object: 'company', properties: { name: 'Bulk Tool Co' } }, ctx);
    const people = [];
    for (const name of ['Bulk A', 'Bulk B', 'Bulk C'])
      people.push(await create.execute!({ object: 'contact', properties: { first_name: name } }, ctx));
    const link3 = { object: 'company', id: company.id, link: 'contact_company' };
    const added = await link.execute!(
      { ...link3, record_ids: people.map((p: { id: string }) => p.id) },
      ctx,
    );
    expect(added.results.map((r: { id: string }) => r.id)).toEqual(people.map((p: { id: string }) => p.id));
    expect((await linked.execute!(link3, ctx)).metadata.total_elements).toBe(3);
    // One id that does not exist: nothing changes and the error names it.
    const bad = await unlink.execute!({ ...link3, record_ids: [people[0].id, '999999999'] }, ctx);
    expect(JSON.stringify(bad.zuko_error)).toContain('999999999');
    expect((await linked.execute!(link3, ctx)).metadata.total_elements).toBe(3);
    await unlink.execute!({ ...link3, record_ids: [people[0].id, people[1].id] }, ctx);
    expect((await linked.execute!(link3, ctx)).results.map((r: { id: string }) => r.id)).toEqual([people[2].id]);
    for (const p of people) await remove.execute!({ object: 'contact', id: p.id }, ctx);
    await remove.execute!({ object: 'company', id: company.id }, ctx);
  });

  it('comments on a record and reads the timeline with the changes interleaved, attributed to the agent', async () => {
    const contact = await create.execute!(
      { object: 'contact', properties: { first_name: 'Grace', last_name: 'Hopper' } },
      ctx,
    );
    await update.execute!(
      { object: 'contact', id: contact.id, properties: { last_name: 'Murray Hopper' } },
      ctx,
    );
    const note = await addComment.execute!(
      {
        object: 'contact',
        id: contact.id,
        body: 'Renamed after confirming her full surname on the call.',
        mentions: [userId],
      },
      ctx,
    );
    expect(note).toMatchObject({
      type: 'comment',
      actor_type: 'AGENT',
      actor_id: userId,
      mentions: [userId],
    });

    const timeline = await activity.execute!({ object: 'contact', id: contact.id }, ctx);
    expect(
      timeline.results.map((item: { type: string; action?: string }) => item.action ?? item.type),
    ).toEqual(['CREATE', 'UPDATE', 'comment']);
    const page = await activity.execute!({ object: 'contact', id: contact.id, limit: 2 }, ctx);
    expect(page.results).toHaveLength(2);
    expect(typeof page.next_before).toBe('string');
    const earlier = await activity.execute!(
      { object: 'contact', id: contact.id, limit: 2, before: page.next_before },
      ctx,
    );
    expect(earlier.results.map((item: { action?: string }) => item.action)).toEqual(['CREATE']);

    const edited = await updateComment.execute!(
      { object: 'contact', id: contact.id, comment_id: note.id, body: 'Renamed after the call.' },
      ctx,
    );
    expect(edited).toMatchObject({
      body: 'Renamed after the call.',
      edited_at: expect.any(String),
    });
    expect(
      (await listComments.execute!({ object: 'contact', id: contact.id }, ctx)).results,
    ).toEqual([expect.objectContaining({ id: note.id, body: 'Renamed after the call.' })]);
    expect(
      (
        await deleteComment.execute!(
          { object: 'contact', id: contact.id, comment_id: note.id },
          ctx,
        )
      ).deleted,
    ).toBe(true);
    expect(
      (await listComments.execute!({ object: 'contact', id: contact.id }, ctx)).results,
    ).toEqual([]);
    expect(
      (
        await updateComment.execute!(
          { object: 'contact', id: contact.id, comment_id: note.id, body: 'x' },
          ctx,
        )
      ).zuko_error.code,
    ).toBe('NOT_FOUND');
  });

  it('refuses a comment that is empty or mentions someone outside the organization', async () => {
    const contact = await create.execute!(
      { object: 'contact', properties: { first_name: 'Edsger' } },
      ctx,
    );
    expect(
      (await addComment.execute!({ object: 'contact', id: contact.id, body: ' ' }, ctx)).zuko_error,
    ).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(
      (
        await addComment.execute!(
          { object: 'contact', id: contact.id, body: 'hello', mentions: ['999999999'] },
          ctx,
        )
      ).zuko_error,
    ).toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('returns backend field validation errors without exposing an internal error', async () => {
    const invalid = await create.execute!(
      { object: 'deal', properties: { amount: 'lots', unknown: 1 } },
      ctx,
    );
    expect(invalid.zuko_error).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(invalid.zuko_error.errors.map((error: { field: string }) => error.field).sort()).toEqual(
      ['amount', 'name', 'unknown'],
    );
  });

  it('honors cancellation before a backend request can mutate a record', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      create.execute!(
        { object: 'contact', properties: { first_name: `Cancelled ${run}` } },
        { ...ctx, abortSignal: controller.signal },
      ),
    ).rejects.toThrow(/abort/i);
    const count = await withDb(
      async (db) =>
        (
          await db.query(
            'SELECT count(*)::int AS count FROM object_record WHERE "organization_id"=$1 AND properties->>\'first_name\'=$2',
            [ctx.session.auth.current!.attributes['urn:zuko:org_id'], `Cancelled ${run}`],
          )
        ).rows[0].count,
    );
    expect(count).toBe(0);
  });
  it('assigns a member to a task, and finds their tasks', async () => {
    const task = await create.execute!(
      { object: 'task', properties: { title: 'Summarize the Acme thread', status: 'todo' } },
      ctx,
    );
    const first = await assign.execute!({ object: 'task', id: task.id, user_id: userId }, ctx);
    expect(first).toMatchObject({ user_id: userId, role: 'ASSIGNEE' });
    expect(
      (await assignments.execute!({ object: 'task', id: task.id }, ctx)).results.map(
        (a: { user_id: string; role: string }) => [a.user_id, a.role],
      ),
    ).toEqual([[userId, 'ASSIGNEE']]);

    const mine = await filter.execute!({ object: 'task', filter_groups: [], assigned_to: 'me' }, ctx);
    expect(mine.results.map((r: { id: string }) => r.id)).toContain(task.id);
    const byId = await filter.execute!({ object: 'task', filter_groups: [], assigned_to: userId }, ctx);
    expect(byId.results.map((r: { id: string }) => r.id)).toContain(task.id);

    // "How many tasks are assigned to me?" is a count, not a page of rows.
    const howMany = await count.execute!({ object: 'task', filter_groups: [], assigned_to: 'me' }, ctx);
    expect(howMany).toEqual({ object: 'task', count: mine.metadata.total_elements });
    expect(howMany.count).toBeGreaterThanOrEqual(1);
    const perStatus = await countBy.execute!(
      { object: 'task', field: 'status', filter_groups: [], assigned_to: 'me' },
      ctx,
    );
    expect(
      perStatus.results.reduce((sum: number, entry: { count: number }) => sum + entry.count, 0),
    ).toBe(howMany.count);
    // The tasks this person owns (they created them), counted, and the same through the filter.
    const owned = await count.execute!({ object: 'task', filter_groups: [], owned_by: 'me' }, ctx);
    expect(owned.count).toBeGreaterThanOrEqual(1);
    expect((await filter.execute!({ object: 'task', filter_groups: [], owned_by: 'me' }, ctx)).metadata.total_elements).toBe(owned.count);
    // What cannot be counted by comes back as an error, not a count.
    expect(await countBy.execute!({ object: 'task', field: 'missing', filter_groups: [] }, ctx)).toHaveProperty('zuko_error');

    // Assignment changes who can edit, not the status.
    await assign.execute!({ object: 'task', id: task.id, user_id: userId, role: 'REVIEWER' }, ctx);
    expect(
      (await assignments.execute!({ object: 'task', id: task.id }, ctx)).results.map((a: { role: string }) => a.role),
    ).toEqual(['REVIEWER']);

    expect(await unassign.execute!({ object: 'task', id: task.id, user_id: userId }, ctx)).toMatchObject({ deleted: true });
    expect((await assignments.execute!({ object: 'task', id: task.id }, ctx)).results).toHaveLength(0);
  });

  it('filters through the generic filter by assignee, owner, team, who made it, and the other side of a link', async () => {
    const ids = async (object: string, filters: unknown[]) =>
      (
        (await filter.execute!({ object, filter_groups: [{ filters }] } as never, ctx)) as {
          results: { id: string }[];
        }
      ).results.map((r) => r.id);
    const task = await create.execute!({ object: 'task', properties: { title: `Filter me ${run}`, status: 'todo' } }, ctx);
    const unassigned = await create.execute!({ object: 'task', properties: { title: `Nobody ${run}`, status: 'todo' } }, ctx);
    await assign.execute!({ object: 'task', id: task.id, user_id: userId }, ctx);

    // Assigned to someone, or to nobody.
    expect(await ids('task', [{ field_path: 'assignee', operator: 'IN', values: [userId] }])).toContain(task.id);
    const nobody = await ids('task', [{ field_path: 'assignee', operator: 'IS_NULL' }]);
    expect(nobody).toContain(unassigned.id);
    expect(nobody).not.toContain(task.id);

    // Whose it is, which team's, and who made or last changed it.
    for (const path of ['owner_id', 'created_by', 'updated_by'])
      expect(await ids('task', [{ field_path: path, operator: 'IN', values: [userId] }])).toEqual(
        expect.arrayContaining([task.id, unassigned.id]),
      );
    expect(await ids('task', [{ field_path: 'team_id', operator: 'IN', values: [null] }])).toContain(task.id);

    // Counted per person: workload, with names, and the records with nobody as a null value.
    const perPerson = (await countBy.execute!({ object: 'task', field: 'assignee', filter_groups: [] } as never, ctx)) as {
      results: { value: string | null; label: string | null; count: number }[];
    };
    expect(perPerson.results.find((r) => r.value === userId)).toMatchObject({ label: expect.any(String), count: 1 });
    expect(perPerson.results.find((r) => r.value === null)?.count).toBeGreaterThanOrEqual(1);

    // A company, found by the contacts that link to it: the link read the other way.
    const company = await create.execute!({ object: 'company', properties: { name: `Reverse ${run}` } }, ctx);
    const other = await create.execute!({ object: 'company', properties: { name: `Unlinked ${run}` } }, ctx);
    const contact = await create.execute!({ object: 'contact', properties: { first_name: 'Rev', last_name: run } }, ctx);
    await link.execute!({ object: 'contact', id: contact.id, link: 'contact_company', record_id: company.id }, ctx);
    const reverse = await ids('company', [{ field_path: 'reverse:contact_company', operator: 'IN', values: [contact.id] }]);
    expect(reverse).toContain(company.id);
    expect(reverse).not.toContain(other.id);

    // What does not fit is an error the agent can read, not a thrown failure.
    expect(
      await filter.execute!({ object: 'task', filter_groups: [{ filters: [{ field_path: 'assignee', operator: 'CONTAINS', value: 'x' }] }] } as never, ctx),
    ).toHaveProperty('zuko_error');
  });

  it('keeps a provider source with a record, and reads it back without duplicating', async () => {
    const source = { provider: 'apollo', subject: 'PERSON' as const, id: `c-${run}`, secondary_id: `p-${run}`, payload: { id: `c-${run}`, title: 'CTO' } };
    const item = (job: string) => ({ properties: { first_name: 'Sourced', job_title: job }, source });
    const first = await importRecords.execute!({ object: 'prospect', items: [item('Typed')] }, ctx);
    expect(first.results[0]).toMatchObject({ outcome: 'created', enrichment: 'appended' });
    const made = { id: first.results[0].record_id as string };
    const again = await importRecords.execute!({ object: 'prospect', items: [item('Other')] }, ctx);
    expect(again.results[0]).toMatchObject({ outcome: 'reused', record_id: made.id, enrichment: 'unchanged' });
    expect((await get.execute!({ object: 'prospect', id: made.id }, ctx)).properties.job_title).toBe('Typed');

    const byRecord = await sourcesTool.execute!({ record_ids: [made.id], include_payload: true }, ctx);
    expect(byRecord.results[0].sources).toEqual([
      expect.objectContaining({ provider: 'apollo', id: `c-${run}`, secondary_id: `p-${run}`, current: true, payload: source.payload }),
    ]);
    const byId = await sourcesTool.execute!({ sources: [{ provider: 'apollo', subject: 'PERSON', id: `p-${run}` }] }, ctx);
    expect(byId.results.map((r: { record_id: string }) => r.record_id)).toEqual([made.id]);
    const wrong = await importRecords.execute!({ object: 'campaign', items: [{ properties: { name: 'X' }, source }] }, ctx);
    expect(wrong.results[0]).toMatchObject({ outcome: 'error', error: { code: 'SOURCE_SUBJECT_MISMATCH' } });
  });
});
