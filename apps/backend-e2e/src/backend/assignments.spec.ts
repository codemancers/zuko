import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { User, cleanup, verifyEmails, type Reply } from '../support/crm-client';

/**
 * Assigning members to a record. Any number of members can be assigned to any record, each with a
 * role, and an assignment opens the record to them: OBSERVER reads, the other roles also change it.
 *   Acme: owner (sees everything), alice and bob (members: their own records and what they are given)
 *   Rival: stranger (another organization)
 */
const run = Date.now().toString(36);
const suffix = `-${run}@asgn.test`;
const slugs = [`asgn-acme-${run}`, `asgn-rival-${run}`];
const mk = (name: string) => new User(name, `${name}${suffix}`);
const owner = mk('owner');
const alice = mk('alice');
const bob = mk('bob');
const stranger = mk('stranger');
const API = '/api/v1';
const rec = (id: string) => `${API}/objects/deal/records/${id}`;
const assignments = (id: string) => `${rec(id)}/assignments`;

function ok(reply: Reply, status = 200) {
  if (reply.status !== status) {
    throw new Error(`Expected ${status} but got ${reply.status}: ${JSON.stringify(reply.data)}`);
  }
  return reply.data;
}
const deal = async (name: string) => ok(await owner.post(`${API}/objects/deal/records`, { properties: { name } }), 201).id as string;
const assign = (id: string, user: User, role?: string) =>
  owner.post(assignments(id), { user_id: user.id, ...(role ? { role } : {}) });
const roles = async (id: string) =>
  Object.fromEntries(
    (ok(await owner.get(assignments(id))).results as { user_id: string; role: string }[]).map((a) => [a.user_id, a.role]),
  );

beforeAll(async () => {
  for (const user of [owner, alice, bob, stranger]) ok(await user.signUp());
  await verifyEmails(suffix);
  const org = ok(await owner.post('/auth/organization/create', { name: 'Acme', slug: slugs[0] })).id;
  for (const user of [alice, bob]) {
    const invite = ok(
      await owner.post('/auth/organization/invite-member', { email: user.email, role: 'member', organizationId: org }),
    );
    ok(await user.post('/auth/organization/accept-invitation', { invitationId: invite.id }));
    ok(await user.signIn());
  }
  ok(await stranger.post('/auth/organization/create', { name: 'Rival', slug: slugs[1] }));
}, 120_000);

afterAll(async () => {
  await cleanup(suffix, slugs);
}, 60_000);

describe('assignments', () => {
  it('holds several members on one record, each with a role (assignee by default)', async () => {
    const id = await deal('Many hands');
    const first = ok(await assign(id, alice), 201);
    expect(first).toMatchObject({ user_id: alice.id, role: 'ASSIGNEE' });
    ok(await assign(id, bob, 'REVIEWER'), 201);
    expect(await roles(id)).toEqual({ [alice.id]: 'ASSIGNEE', [bob.id]: 'REVIEWER' });
  });

  it('changes the role of someone already assigned instead of adding a second row', async () => {
    const id = await deal('Role change');
    ok(await assign(id, alice, 'OBSERVER'), 201);
    ok(await assign(id, alice, 'COLLABORATOR'), 201);
    expect(await roles(id)).toEqual({ [alice.id]: 'COLLABORATOR' });
    const history = ok(await owner.get(`${rec(id)}/history`)).results as { changes: Record<string, unknown> }[];
    expect(history.filter((h) => 'assigned' in h.changes)).toHaveLength(2);
  });

  it('removes an assignment', async () => {
    const id = await deal('Removal');
    ok(await assign(id, alice), 201);
    ok(await owner.del(`${assignments(id)}/${alice.id}`));
    expect(await roles(id)).toEqual({});
    expect((await owner.del(`${assignments(id)}/${alice.id}`)).status).toBe(404);
  });

  it('rejects unknown roles and people outside the organization', async () => {
    const id = await deal('Validation');
    expect((await assign(id, alice, 'BOSS')).status).toBe(400);
    expect((await assign(id, stranger)).status).toBe(400);
  });

  it('opens the record to the assignee, and an observer can read but not change it', async () => {
    const id = await deal('Visibility');
    expect((await alice.get(rec(id))).status).toBe(404);
    ok(await assign(id, alice, 'ASSIGNEE'), 201);
    ok(await assign(id, bob, 'OBSERVER'), 201);
    ok(await alice.get(rec(id)));
    ok(await alice.patch(rec(id), { properties: { name: 'Renamed by alice' } }));
    ok(await bob.get(rec(id)));
    expect((await bob.patch(rec(id), { properties: { name: 'Nope' } })).status).toBe(403);
    ok(await owner.del(`${assignments(id)}/${alice.id}`));
    expect((await alice.get(rec(id))).status).toBe(404);
  });

  it('is limited to people who can change the record, and hidden from outsiders', async () => {
    const id = await deal('Guarded');
    expect((await alice.post(assignments(id), { user_id: alice.id })).status).toBe(404); // cannot see it
    ok(await assign(id, bob, 'OBSERVER'), 201);
    expect((await bob.post(assignments(id), { user_id: bob.id, role: 'ASSIGNEE' })).status).toBe(403); // reads, cannot change
    expect((await stranger.get(assignments(id))).status).toBe(404);
  });

  it('keeps assigning within the assigner’s reach, as for setting an owner', async () => {
    // Alice may write only her own records, so she can give hers to herself but not to bob.
    const id = ok(await alice.post(`${API}/objects/deal/records`, { properties: { name: 'Alice’s own' } }), 201).id as string;
    expect((await alice.post(assignments(id), { user_id: bob.id, role: 'COLLABORATOR' })).status).toBe(403);
    expect((await alice.patch(rec(id), { owner_id: bob.id })).status).toBe(403); // the same rule as for an owner
    ok(await alice.post(assignments(id), { user_id: alice.id, role: 'REVIEWER' }), 201);
    expect(await roles(id)).toEqual({ [alice.id]: 'REVIEWER' });
    // The owner of the organization reaches everyone.
    ok(await assign(id, bob, 'COLLABORATOR'), 201);
    expect(await roles(id)).toEqual({ [alice.id]: 'REVIEWER', [bob.id]: 'COLLABORATOR' });
  });

  it('finds the records a member owns, which is not the same as being assigned to them', async () => {
    const hers = ok(await alice.post(`${API}/objects/deal/records`, { properties: { name: 'Alice owns this' } }), 201).id as string;
    const his = await deal('The owner owns this'); // the organization owner's
    ok(await assign(his, alice, 'ASSIGNEE'), 201); // alice is assigned to it, but does not own it
    const owned = async (user: User, ownedBy: string, extra: object = {}) =>
      (ok(await user.post(`${API}/objects/deal/records/filter`, { owned_by: ownedBy, ...extra })).results as { id: string }[]).map((r) => r.id);
    // "me" is whoever asks; a user id names someone else (that the asker may see).
    expect(await owned(alice, 'me')).toContain(hers);
    expect(await owned(alice, 'me')).not.toContain(his);
    expect(await owned(owner, alice.id)).toContain(hers);
    expect(await owned(owner, alice.id)).not.toContain(his);
    expect(await owned(owner, 'me')).toContain(his);
    expect(await owned(owner, 'me')).not.toContain(hers);
    // It combines with being assigned: alice owns hers, is assigned to his.
    expect(await owned(alice, 'me', { assigned_to: 'me' })).not.toContain(his);
    expect(await owned(owner, 'me', { assigned_to: alice.id })).toEqual(expect.arrayContaining([his]));
    // The facets count only what matches, and a bad value is refused.
    const facets = ok(await alice.post(`${API}/objects/deal/records/facets`, { field: 'name', owned_by: 'me' })).results as { value: string }[];
    expect(facets.map((f) => f.value)).toContain('Alice owns this');
    expect(facets.map((f) => f.value)).not.toContain('The owner owns this');
    expect((await alice.post(`${API}/objects/deal/records/filter`, { owned_by: 'someone' })).status).toBe(400);
  });

  it('finds the records a member is assigned to, in any role, on any object', async () => {
    const mine = await deal('Alice has this');
    const reviewing = await deal('Alice reviews this');
    const other = await deal('Not hers');
    ok(await assign(mine, alice, 'ASSIGNEE'), 201);
    ok(await assign(reviewing, alice, 'REVIEWER'), 201);
    const found = async (user: User, extra: object = {}) =>
      (ok(await user.post(`${API}/objects/deal/records/filter`, { assigned_to: 'me', ...extra })).results as { id: string }[]).map((r) => r.id);
    expect(await found(alice)).toEqual(expect.arrayContaining([mine, reviewing]));
    expect(await found(alice)).not.toContain(other);
    // It combines with any other filter.
    const named = await found(alice, {
      filter_groups: [{ filters: [{ field_path: 'name', operator: 'EQUALS', value: 'Alice reviews this' }] }],
    });
    expect(named).toContain(reviewing);
    expect(named).not.toContain(mine);
    expect(await found(bob)).not.toContain(other);
    // A user id works for someone who can see the records.
    const everything = ok(await owner.post(`${API}/objects/deal/records/filter`, { assigned_to: alice.id })).results as { id: string }[];
    expect(everything.map((r) => r.id)).toEqual(expect.arrayContaining([mine, reviewing]));
    expect(everything.map((r) => r.id)).not.toContain(other);
  });

  it('lists who is assigned to each record alongside the records, when asked', async () => {
    const id = await deal('Assigned for the sheet');
    ok(await assign(id, alice, 'ASSIGNEE'), 201);
    ok(await assign(id, bob, 'REVIEWER'), 201);
    const bare = await deal('Nobody yet');
    const fromList = ok(await owner.get(`${API}/objects/deal/records?include=assignments&page_size=100`)).results as {
      id: string;
      assignments: { user_id: string; name: string; role: string }[];
    }[];
    expect(fromList.find((r) => r.id === id)!.assignments.map((a) => [a.user_id, a.name, a.role])).toEqual([
      [alice.id, 'alice', 'ASSIGNEE'],
      [bob.id, 'bob', 'REVIEWER'],
    ]);
    expect(fromList.find((r) => r.id === bare)!.assignments).toEqual([]);
    const fromFilter = ok(await owner.post(`${API}/objects/deal/records/filter`, { include: ['assignments'], assigned_to: alice.id })).results as {
      id: string;
      assignments: unknown[];
    }[];
    expect(fromFilter.find((r) => r.id === id)!.assignments).toHaveLength(2);
    // Not added unless asked for.
    expect(ok(await owner.get(`${API}/objects/deal/records?page_size=100`)).results[0]).not.toHaveProperty('assignments');
  });
});
