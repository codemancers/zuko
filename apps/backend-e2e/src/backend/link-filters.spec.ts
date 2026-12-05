import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { User, cleanup, verifyEmails, type Reply } from '../support/crm-client';

/**
 * Filtering a record sheet by a link column (prospects by campaign), always within what the
 * caller may see.
 *   Acme: owner (sees everything), alice (member: her own records)
 */
const run = Date.now().toString(36);
const suffix = `-${run}@linkfilter.test`;
const slugs = [`linkfilter-acme-${run}`];
const owner = new User('owner', `owner${suffix}`);
const alice = new User('alice', `alice${suffix}`);
const API = '/api/v1';
const rec = (object: string) => `${API}/objects/${object}/records`;

function ok(reply: Reply, status = 200) {
  if (reply.status !== status) {
    throw new Error(`Expected ${status} but got ${reply.status}: ${JSON.stringify(reply.data)}`);
  }
  return reply.data;
}
const create = async (user: User, object: string, properties: Record<string, unknown>) =>
  ok(await user.post(rec(object), { properties }), 201).id as string;
const link = async (user: User, prospect: string, campaigns: string[]) =>
  ok(await user.put(`${rec('prospect')}/${prospect}/associations/prospect_campaign`, { record_ids: campaigns }));
const prospects = async (user: User, filters: unknown[]) =>
  (
    ok(
      await user.post(`${rec('prospect')}/filter`, {
        filter_groups: [{ filters }],
        pagination: { page_size: 100 },
      }),
    ).results as { id: string }[]
  )
    .map((r) => r.id)
    .sort();
const by = (operator: string, extra: Record<string, unknown> = {}) => ({
  field_path: 'campaigns',
  operator,
  ...extra,
});
const sorted = (...ids: string[]) => [...ids].sort();

let spring: string; // campaign
let summit: string; // campaign
let ada: string; // prospect: spring
let grace: string; // prospect: spring and summit
let linus: string; // prospect: no campaign
let hers: string; // alice's prospect, linked to alice's own campaign
let herCampaign: string;

beforeAll(async () => {
  for (const user of [owner, alice]) ok(await user.signUp());
  await verifyEmails(suffix);
  const org = ok(await owner.post('/auth/organization/create', { name: 'Acme', slug: slugs[0] })).id;
  const invite = ok(
    await owner.post('/auth/organization/invite-member', {
      email: alice.email,
      role: 'member',
      organizationId: org,
    }),
  );
  ok(await alice.post('/auth/organization/accept-invitation', { invitationId: invite.id }));
  ok(await alice.signIn());

  spring = await create(owner, 'campaign', { name: 'Spring' });
  summit = await create(owner, 'campaign', { name: 'Summit' });
  ada = await create(owner, 'prospect', { first_name: 'Ada' });
  grace = await create(owner, 'prospect', { first_name: 'Grace' });
  linus = await create(owner, 'prospect', { first_name: 'Linus' });
  await link(owner, ada, [spring]);
  await link(owner, grace, [spring, summit]);
  herCampaign = await create(alice, 'campaign', { name: 'Hers' });
  hers = await create(alice, 'prospect', { first_name: 'Hedy' });
  await link(alice, hers, [herCampaign]);
}, 120_000);

afterAll(async () => {
  await cleanup(suffix, slugs);
}, 60_000);

describe('filtering by a link', () => {
  it('finds the records linked to any of the chosen ones', async () => {
    expect(await prospects(owner, [by('IN', { values: [spring] })])).toEqual(sorted(ada, grace));
    expect(await prospects(owner, [by('IN', { values: [summit] })])).toEqual([grace]);
    expect(await prospects(owner, [by('IN', { values: [summit, spring] })])).toEqual(
      sorted(ada, grace),
    );
    expect(await prospects(owner, [by('EQUALS', { value: summit })])).toEqual([grace]);
  });

  it('finds the records with no link, or any', async () => {
    const none = await prospects(owner, [by('IS_NULL')]);
    expect(none).toContain(linus);
    expect(none).not.toContain(ada);
    const some = await prospects(owner, [by('IS_NOT_NULL')]);
    expect(some).toEqual(expect.arrayContaining([ada, grace, hers]));
    expect(some).not.toContain(linus);
    expect(await prospects(owner, [by('IN', { values: [null, summit] })])).toEqual(
      expect.arrayContaining([grace, linus]),
    );
  });

  it('combines with other filters and refuses what does not fit a link', async () => {
    expect(
      await prospects(owner, [by('IN', { values: [spring] }), { field_path: 'first_name', operator: 'EQUALS', value: 'Ada' }]),
    ).toEqual([ada]);
    for (const bad of [by('CONTAINS', { value: 'x' }), by('IN', { values: ['nope'] }), by('EQUALS')]) {
      const reply = await owner.post(`${rec('prospect')}/filter`, { filter_groups: [{ filters: [bad] }] });
      expect(reply.status).toBe(400);
    }
  });

  it('lists the campaigns in use, with how many prospects each has', async () => {
    const data = ok(await owner.post(`${rec('prospect')}/facets`, { field: 'campaigns' }));
    const entry = (value: string | null) => data.results.find((e: { value: string | null }) => e.value === value);
    expect(entry(spring)).toMatchObject({ label: 'Spring', count: 2 });
    expect(entry(summit)).toMatchObject({ label: 'Summit', count: 1 });
    expect(entry(null).count).toBeGreaterThanOrEqual(1);
  });

  it('never reveals records the caller cannot see', async () => {
    expect(await prospects(alice, [by('IN', { values: [spring] })])).toEqual([]);
    expect(await prospects(alice, [by('IN', { values: [herCampaign] })])).toEqual([hers]);
    const data = ok(await alice.post(`${rec('prospect')}/facets`, { field: 'campaigns' }));
    expect(data.results.map((e: { value: string | null }) => e.value)).toEqual([herCampaign]);
  });
});

describe('filtering by the other side of a link', () => {
  // Campaigns, by the prospects linked to them: the same links, read from the campaign's side.
  const rev = (operator: string, extra: Record<string, unknown> = {}) => ({
    field_path: 'reverse:prospect_campaign',
    operator,
    ...extra,
  });
  const campaigns = async (user: User, filters: unknown[]) =>
    (
      ok(
        await user.post(`${rec('campaign')}/filter`, {
          filter_groups: [{ filters }],
          pagination: { page_size: 100 },
        }),
      ).results as { id: string }[]
    )
      .map((r) => r.id)
      .sort();
  let idle: string; // a campaign nobody is linked to

  it('finds the campaigns that any of the chosen prospects is linked to', async () => {
    idle = await create(owner, 'campaign', { name: 'Idle' });
    expect(await campaigns(owner, [rev('IN', { values: [ada] })])).toEqual([spring]);
    expect(await campaigns(owner, [rev('IN', { values: [grace] })])).toEqual(sorted(spring, summit));
    expect(await campaigns(owner, [rev('IN', { values: [ada, grace] })])).toEqual(sorted(spring, summit));
    expect(await campaigns(owner, [rev('EQUALS', { value: grace })])).toEqual(sorted(spring, summit));
  });

  it('finds the campaigns with no prospect linked, or any', async () => {
    const none = await campaigns(owner, [rev('IS_NULL')]);
    expect(none).toContain(idle);
    expect(none).not.toContain(spring);
    const some = await campaigns(owner, [rev('IS_NOT_NULL')]);
    expect(some).toEqual(expect.arrayContaining([spring, summit, herCampaign]));
    expect(some).not.toContain(idle);
    expect(await campaigns(owner, [rev('IN', { values: [null, ada] })])).toEqual(
      expect.arrayContaining([spring, idle]),
    );
  });

  it('refuses a link that does not point at this object, and what does not fit', async () => {
    // The link runs from prospects to campaigns, so prospects have no other side of it to filter by.
    const wrongWay = await owner.post(`${rec('prospect')}/filter`, { filter_groups: [{ filters: [rev('IS_NULL')] }] });
    expect(wrongWay.status).toBe(400);
    for (const bad of [rev('CONTAINS', { value: 'x' }), rev('IN', { values: ['nope'] })]) {
      expect((await owner.post(`${rec('campaign')}/filter`, { filter_groups: [{ filters: [bad] }] })).status).toBe(400);
    }
  });

  it('lists the prospects in use, with how many campaigns each is on', async () => {
    const data = ok(await owner.post(`${rec('campaign')}/facets`, { field: 'reverse:prospect_campaign' }));
    const entry = (value: string | null) => data.results.find((e: { value: string | null }) => e.value === value);
    expect(entry(ada)).toMatchObject({ count: 1 });
    expect(entry(grace)).toMatchObject({ count: 2 });
    expect(typeof entry(ada).label).toBe('string');
    expect(entry(null).count).toBeGreaterThanOrEqual(1);
  });

  it('never reveals prospects the caller cannot see', async () => {
    expect(await campaigns(alice, [rev('IN', { values: [ada] })])).toEqual([]);
    expect(await campaigns(alice, [rev('IN', { values: [hers] })])).toEqual([herCampaign]);
    const data = ok(await alice.post(`${rec('campaign')}/facets`, { field: 'reverse:prospect_campaign' }));
    expect(data.results.map((e: { value: string | null }) => e.value)).toEqual([hers]);
  });
});
