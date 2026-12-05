import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { User, cleanup, verifyEmails, type Reply } from '../support/crm-client';

/**
 * Filtering a record sheet by who a record is assigned to, who made or last changed it, a field
 * that holds several members, and a file field.
 *   Acme: owner (sees everything), alice (member: her own records and what is shared with her)
 */
const run = Date.now().toString(36);
const suffix = `-${run}@recordfilters.test`;
const slugs = [`recfilters-acme-${run}`];
let orgId = '';
const owner = new User('owner', `owner${suffix}`);
const alice = new User('alice', `alice${suffix}`);
const API = '/api/v1';
const REC = `${API}/objects/contact/records`;
const FILES = `${API}/files`;

const ok = (reply: Reply, status = 200) => {
  if (reply.status !== status) {
    throw new Error(`Expected ${status} but got ${reply.status}: ${JSON.stringify(reply.data)}`);
  }
  return reply.data;
};
const create = async (user: User, properties: Record<string, unknown> = {}) =>
  ok(await user.post(REC, { properties: { first_name: 'C', ...properties } }), 201) as {
    id: string;
    created_by: string;
    updated_by: string;
  };
const where = async (user: User, filters: unknown[]) =>
  (
    ok(
      await user.post(`${REC}/filter`, {
        filter_groups: [{ filters }],
        pagination: { page_size: 100 },
      }),
    ).results as { id: string }[]
  )
    .map((r) => r.id)
    .sort();
const sorted = (...ids: string[]) => [...ids].sort();
const pdf = (text: string) => Buffer.from(`%PDF-1.7 ${text}`);
const upload = async (user: User, name: string) =>
  (ok(await user.upload(FILES, name, pdf(name), 'application/pdf'), 201) as { id: string }).id;
const refused = async (user: User, filter: unknown) =>
  (await user.post(`${REC}/filter`, { filter_groups: [{ filters: [filter] }] })).status;

beforeAll(async () => {
  for (const user of [owner, alice]) ok(await user.signUp());
  await verifyEmails(suffix);
  const org = ok(await owner.post('/auth/organization/create', { name: 'Acme', slug: slugs[0] })).id;
  orgId = org;
  const invite = ok(
    await owner.post('/auth/organization/invite-member', {
      email: alice.email,
      role: 'member',
      organizationId: org,
    }),
  );
  ok(await alice.post('/auth/organization/accept-invitation', { invitationId: invite.id }));
  ok(await alice.signIn());
  // Neither of these is marked filterable: a list of members and a file can always be asked.
  ok(
    await owner.post(`${API}/objects/contact/fields`, {
      name: 'engineers',
      label: 'Engineers',
      type: 'USER',
      config: { many: true },
    }),
    201,
  );
  ok(await owner.post(`${API}/objects/contact/fields`, { name: 'contract', label: 'Contract', type: 'FILE' }), 201);
  ok(
    await owner.post(`${API}/objects/contact/fields`, {
      name: 'photos',
      label: 'Photos',
      type: 'FILE',
      config: { many: true },
    }),
    201,
  );
}, 120_000);

afterAll(async () => {
  await cleanup(suffix, slugs);
}, 60_000);

describe('who a record is assigned to', () => {
  let one: string; // alice
  let two: string; // alice and the owner
  let three: string; // nobody
  const assign = async (record: string, user: User) =>
    ok(await owner.post(`${REC}/${record}/assignments`, { user_id: user.id }), 201);

  beforeAll(async () => {
    one = (await create(owner, { first_name: 'One' })).id;
    two = (await create(owner, { first_name: 'Two' })).id;
    three = (await create(owner, { first_name: 'Three' })).id;
    await assign(one, alice);
    await assign(two, alice);
    await assign(two, owner);
  });

  const by = (operator: string, extra: Record<string, unknown> = {}) => ({
    field_path: 'assignee',
    operator,
    ...extra,
  });

  it('finds the records assigned to any of the chosen people, in any role', async () => {
    expect(await where(owner, [by('IN', { values: [alice.id] })])).toEqual(sorted(one, two));
    expect(await where(owner, [by('IN', { values: [owner.id] })])).toEqual([two]);
    expect(await where(owner, [by('IN', { values: [owner.id, alice.id] })])).toEqual(sorted(one, two));
    expect(await where(owner, [by('EQUALS', { value: owner.id })])).toEqual([two]);
  });

  it('finds the records nobody is assigned to, or anybody', async () => {
    const nobody = await where(owner, [by('IS_NULL')]);
    expect(nobody).toContain(three);
    expect(nobody).not.toContain(one);
    expect(await where(owner, [by('IS_NOT_NULL')])).toEqual(expect.arrayContaining([one, two]));
    // A null among the people is "nobody": the records with none, or with one of them.
    const either = await where(owner, [by('IN', { values: [null, owner.id] })]);
    expect(either).toEqual(expect.arrayContaining([two, three]));
    expect(either).not.toContain(one);
  });

  it('combines with other filters, and refuses what does not fit', async () => {
    expect(
      await where(owner, [by('IN', { values: [alice.id] }), { field_path: 'first_name', operator: 'EQUALS', value: 'Two' }]),
    ).toEqual([two]);
    expect(await refused(owner, by('CONTAINS', { value: 'x' }))).toBe(400);
    expect(await refused(owner, by('IN', { values: ['nope'] }))).toBe(400);
    expect(await refused(owner, by('IN', { values: [] }))).toBe(400);
  });

  it('only finds what the caller may see', async () => {
    // Alice is assigned to both, so she sees both, and never the one she has nothing to do with.
    expect(await where(alice, [by('IS_NOT_NULL')])).toEqual(sorted(one, two));
    expect(await where(alice, [by('IS_NULL')])).not.toContain(three);
  });
});

describe('who made or last changed a record', () => {
  let mine: string;
  let hers: string;
  let made: Awaited<ReturnType<typeof create>>;

  beforeAll(async () => {
    mine = (await create(owner, { first_name: 'Mine' })).id;
    made = await create(alice, { first_name: 'Hers' });
    hers = made.id;
    ok(await owner.patch(`${REC}/${hers}`, { properties: { last_name: 'Changed' } }));
  });

  it('shows who made it and who last changed it', async () => {
    expect(made.created_by).toBe(alice.id);
    expect(made.updated_by).toBe(alice.id);
    const record = ok(await owner.get(`${REC}/${hers}`));
    expect(record.created_by).toBe(alice.id);
    expect(record.updated_by).toBe(owner.id);
  });

  it('finds the records somebody made, or last changed', async () => {
    expect(await where(owner, [{ field_path: 'created_by', operator: 'IN', values: [alice.id] }])).toEqual([hers]);
    expect(await where(owner, [{ field_path: 'created_by', operator: 'IN', values: [owner.id] }])).toContain(mine);
    expect(await where(owner, [{ field_path: 'updated_by', operator: 'EQUALS', value: owner.id }])).toContain(hers);
    expect(await where(owner, [{ field_path: 'updated_by', operator: 'IN', values: [alice.id] }])).not.toContain(hers);
  });

  it('refuses ids that are not ids', async () => {
    expect(await refused(owner, { field_path: 'created_by', operator: 'IN', values: ['nope'] })).toBe(400);
  });
});

describe('a field that holds several members', () => {
  let r1: string; // alice
  let r2: string; // alice and the owner
  let r3: string; // nobody

  beforeAll(async () => {
    r1 = (await create(owner, { first_name: 'R1', engineers: [alice.id] })).id;
    r2 = (await create(owner, { first_name: 'R2', engineers: [alice.id, owner.id] })).id;
    r3 = (await create(owner, { first_name: 'R3' })).id;
  });

  const by = (operator: string, extra: Record<string, unknown> = {}) => ({
    field_path: 'engineers',
    operator,
    ...extra,
  });

  it('finds the records holding any of the chosen members', async () => {
    expect(await where(owner, [by('IN', { values: [alice.id] })])).toEqual(sorted(r1, r2));
    expect(await where(owner, [by('IN', { values: [owner.id] })])).toEqual([r2]);
    expect(await where(owner, [by('NOT_IN', { values: [owner.id] })])).toEqual(expect.arrayContaining([r1, r3]));
  });

  it('finds the records holding none, or a member, or none', async () => {
    const none = await where(owner, [by('IS_NULL')]);
    expect(none).toContain(r3);
    expect(none).not.toContain(r1);
    expect(await where(owner, [by('IS_NOT_NULL')])).toEqual(expect.arrayContaining([r1, r2]));
    const either = await where(owner, [by('IN', { values: [null, owner.id] })]);
    expect(either).toEqual(expect.arrayContaining([r2, r3]));
    expect(either).not.toContain(r1);
  });

  it('counts each member once for every record that holds them, and the empty ones as none', async () => {
    const data = ok(await owner.post(`${REC}/facets`, { field: 'engineers' }));
    const count = (value: string | null) =>
      data.results.find((e: { value: string | null }) => e.value === value)?.count;
    expect(count(alice.id)).toBe(2);
    expect(count(owner.id)).toBe(1);
    expect(count(null)).toBeGreaterThanOrEqual(1);
  });

  it('refuses what does not fit a list', async () => {
    expect(await refused(owner, by('CONTAINS', { value: 'x' }))).toBe(400);
    expect(await refused(owner, by('IN', { values: [] }))).toBe(400);
  });
});

describe('a file field', () => {
  let withFile: string;
  let withoutFile: string;
  let withPhotos: string;

  beforeAll(async () => {
    withFile = (await create(owner, { first_name: 'File', contract: await upload(owner, 'msa.pdf') })).id;
    withoutFile = (await create(owner, { first_name: 'None' })).id;
    withPhotos = (await create(owner, { first_name: 'Photos', photos: [await upload(owner, 'a.pdf'), await upload(owner, 'b.pdf')] })).id;
  });

  it('finds the records that have a file in a field, and those that have none', async () => {
    const has = await where(owner, [{ field_path: 'contract', operator: 'IS_NOT_NULL' }]);
    expect(has).toContain(withFile);
    expect(has).not.toContain(withoutFile);
    const none = await where(owner, [{ field_path: 'contract', operator: 'IS_NULL' }]);
    expect(none).toEqual(expect.arrayContaining([withoutFile, withPhotos]));
    expect(none).not.toContain(withFile);
  });

  it('treats a field that holds many the same way, whatever is in the other field', async () => {
    const has = await where(owner, [{ field_path: 'photos', operator: 'IS_NOT_NULL' }]);
    expect(has).toEqual([withPhotos]);
    expect(await where(owner, [{ field_path: 'photos', operator: 'IS_NULL' }])).toEqual(
      expect.arrayContaining([withFile, withoutFile]),
    );
  });

  it('follows a file taken away', async () => {
    ok(await owner.patch(`${REC}/${withFile}`, { properties: { contract: null } }));
    expect(await where(owner, [{ field_path: 'contract', operator: 'IS_NOT_NULL' }])).toEqual([]);
  });

  it('refuses what does not fit a file', async () => {
    expect(await refused(owner, { field_path: 'contract', operator: 'EQUALS', value: '1' })).toBe(400);
    expect(await refused(owner, { field_path: 'contract', operator: 'IN', values: ['1'] })).toBe(400);
  });
});

describe('whose a record is, and its team', () => {
  let team = '';
  let mine: string; // owned by the owner, in the team
  let hers: string; // owned by alice, no team
  const by = (field_path: string, values: unknown[]) => ({ field_path, operator: 'IN', values });

  beforeAll(async () => {
    team = ok(await owner.post('/auth/organization/create-team', { name: 'Sales', organizationId: orgId })).id;
    mine = (await create(owner, { first_name: 'Mine' })).id;
    hers = (await create(alice, { first_name: 'Hers' })).id;
    ok(await owner.patch(`${REC}/${mine}`, { team_id: team }));
  });

  it('finds records by owner, one or several', async () => {
    const hersOnly = await where(owner, [by('owner_id', [alice.id])]);
    expect(hersOnly).toContain(hers);
    expect(hersOnly).not.toContain(mine);
    expect(await where(owner, [by('owner_id', [owner.id])])).toContain(mine);
    expect(await where(owner, [by('owner_id', [owner.id, alice.id])])).toEqual(
      expect.arrayContaining([mine, hers]),
    );
  });

  it('finds records by team, and those with none', async () => {
    expect(await where(owner, [by('team_id', [team])])).toEqual([mine]);
    const none = await where(owner, [by('team_id', [null])]);
    expect(none).toContain(hers);
    expect(none).not.toContain(mine);
  });

  it('only finds what the caller may see', async () => {
    // Alice sees her own record, never the owner's, whoever she asks for.
    const seen = await where(alice, [by('owner_id', [owner.id, alice.id])]);
    expect(seen).toContain(hers);
    expect(seen).not.toContain(mine);
    expect(await where(alice, [by('team_id', [team])])).toEqual([]);
  });

  it('refuses what is not an id', async () => {
    expect(await refused(owner, by('owner_id', ['nope']))).toBe(400);
  });
});

describe('counting records by member', () => {
  const FACETS = `${REC}/facets`;
  const countBy = async (user: User, field: string, filters: unknown[] = []) =>
    ok(await user.post(FACETS, { field, filter_groups: filters.length ? [{ filters }] : [] })) as {
      results: { value: string | null; label: string | null; count: number }[];
    };
  let a: string;
  let b: string;
  let c: string;

  beforeAll(async () => {
    a = (await create(owner, { first_name: 'CountA' })).id;
    b = (await create(owner, { first_name: 'CountB' })).id;
    c = (await create(owner, { first_name: 'CountC' })).id;
    for (const [record, user] of [[a, alice], [b, alice], [b, owner]] as const)
      ok(await owner.post(`${REC}/${record}/assignments`, { user_id: user.id }), 201);
  });

  const mine = [{ field_path: 'first_name', operator: 'STARTS_WITH', value: 'Count' }];

  it('counts per assignee, a record with several under each, and one with nobody as no value', async () => {
    const result = await countBy(owner, 'assignee', mine);
    const of = (value: string | null) => result.results.find((r) => r.value === value);
    expect(of(alice.id)).toMatchObject({ count: 2, label: expect.any(String) });
    expect(of(owner.id)?.count).toBe(1);
    expect(of(null)?.count).toBe(1); // c
  });

  it('counts per owner, creator and last editor, with names', async () => {
    for (const field of ['owner_id', 'created_by', 'updated_by']) {
      const result = await countBy(owner, field, mine);
      expect(result.results).toEqual([{ value: owner.id, label: expect.any(String), count: 3 }]);
    }
    expect(c).toBeTruthy();
  });

  it('counts only what the caller may see, and refuses what is not a member column', async () => {
    // Alice is assigned to a and b only.
    const seen = await countBy(alice, 'assignee', mine);
    expect(seen.results.reduce((sum, r) => sum + r.count, 0)).toBeGreaterThan(0);
    expect(seen.results.find((r) => r.value === null)).toBeUndefined();
    expect((await owner.post(FACETS, { field: 'team_id', filter_groups: [] })).status).toBe(400);
  });
});
