import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { User, cleanup, verifyEmails, type Reply } from '../support/crm-client';

/**
 * Tasks: a standard object that people work on together. Several members can be
 * assigned to one task, and a task links to whatever it is about.
 *   Acme: owner (sees everything), alice and bob (members)
 */
const run = Date.now().toString(36);
const suffix = `-${run}@task.test`;
const slugs = [`task-acme-${run}`];
const owner = new User('owner', `owner${suffix}`);
const alice = new User('alice', `alice${suffix}`);
const bob = new User('bob', `bob${suffix}`);
const API = '/api/v1';
const rec = (object: string, id: string) => `${API}/objects/${object}/records/${id}`;

function ok(reply: Reply, status = 200) {
  if (reply.status !== status) {
    throw new Error(`Expected ${status} but got ${reply.status}: ${JSON.stringify(reply.data)}`);
  }
  return reply.data;
}
const create = async (user: User, object: string, properties: Record<string, unknown>) =>
  ok(await user.post(`${API}/objects/${object}/records`, { properties }), 201).id as string;

beforeAll(async () => {
  for (const user of [owner, alice, bob]) ok(await user.signUp());
  await verifyEmails(suffix);
  const org = ok(await owner.post('/auth/organization/create', { name: 'Acme', slug: slugs[0] })).id;
  for (const user of [alice, bob]) {
    const invite = ok(
      await owner.post('/auth/organization/invite-member', { email: user.email, role: 'member', organizationId: org }),
    );
    ok(await user.post('/auth/organization/accept-invitation', { invitationId: invite.id }));
    ok(await user.signIn());
  }
}, 120_000);

afterAll(async () => {
  await cleanup(suffix, slugs);
}, 60_000);

describe('tasks', () => {
  it('exist for every organization, with the fields a task needs', async () => {
    const task = ok(await owner.get(`${API}/objects/task`));
    expect(task.fields.map((f: { name: string }) => f.name)).toEqual([
      'title',
      'description',
      'status',
      'priority',
      'due_at',
      'outcome',
      'attachments',
      'contacts',
      'companies',
      'deals',
      'prospects',
      'leads',
      'campaigns',
    ]);
    expect(task.fields.find((f: { name: string }) => f.name === 'attachments')).toMatchObject({ type: 'FILE', config: { many: true } });
  });

  it('needs a title and only accepts known statuses and priorities', async () => {
    expect((await owner.post(`${API}/objects/task/records`, { properties: { status: 'todo' } })).status).toBe(400);
    const id = await create(owner, 'task', { title: 'Check the contract', status: 'todo', priority: 'high' });
    expect((await owner.patch(rec('task', id), { properties: { status: 'finished' } })).status).toBe(400);
    expect((await owner.patch(rec('task', id), { properties: { priority: 'now' } })).status).toBe(400);
    ok(await owner.patch(rec('task', id), { properties: { status: 'in_review', outcome: 'Read it; two clauses to flag.' } }));
    expect(ok(await owner.get(rec('task', id))).properties).toMatchObject({ status: 'in_review', priority: 'high' });
  });

  it('links to the record it is about and shows under that record', async () => {
    const deal = await create(owner, 'deal', { name: 'Big deal' });
    const task = await create(owner, 'task', { title: 'Send the proposal' });
    ok(await owner.post(`${rec('task', task)}/associations/task_deal`, { record_id: deal }));
    const tasks = ok(await owner.get(`${rec('deal', deal)}/associations/task_deal`)).results as { id: string }[];
    expect(tasks.map((t) => t.id)).toEqual([task]);
  });

  it('is worked by several members at once, each opened to it by being assigned', async () => {
    const task = await create(owner, 'task', { title: 'Prepare the quarterly report', status: 'todo' });
    expect((await alice.get(rec('task', task))).status).toBe(404);
    ok(await owner.post(`${rec('task', task)}/assignments`, { user_id: alice.id, role: 'ASSIGNEE' }), 201);
    ok(await owner.post(`${rec('task', task)}/assignments`, { user_id: bob.id, role: 'REVIEWER' }), 201);
    ok(await alice.patch(rec('task', task), { properties: { status: 'in_progress' } }));
    ok(await bob.patch(rec('task', task), { properties: { status: 'in_review' } }));
    expect(ok(await owner.get(rec('task', task))).properties.status).toBe('in_review');
    const assigned = ok(await owner.get(`${rec('task', task)}/assignments`)).results as { user_id: string; role: string }[];
    expect(assigned.map((a) => [a.user_id, a.role]).sort()).toEqual(
      [[alice.id, 'ASSIGNEE'], [bob.id, 'REVIEWER']].sort(),
    );
  });

  it('can be filtered by status', async () => {
    const id = await create(owner, 'task', { title: 'Filterable', status: 'blocked' });
    const other = await create(owner, 'task', { title: 'Not filterable', status: 'todo' });
    const found = ok(
      await owner.post(`${API}/objects/task/records/filter`, {
        filter_groups: [{ logical_operator: 'AND', filters: [{ field_path: 'status', operator: 'EQUALS', value: 'blocked' }] }],
      }),
    ).results as { id: string }[];
    expect(found.map((t) => t.id)).toContain(id);
    expect(found.map((t) => t.id)).not.toContain(other);
  });
});
