import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { User, cleanup, verifyEmails, withDb, type Reply } from '../support/crm-client';

/**
 * A person's own sheet layouts.
 *   Acme: owner and alice
 *   Other: carol, in another organization
 */
const run = Date.now().toString(36);
const suffix = `-${run}@lyts.test`;
const slugs = [`lyts-acme-${run}`, `lyts-other-${run}`];
const mk = (name: string) => new User(name, `${name}${suffix}`);
const owner = mk('owner');
const alice = mk('alice');
const carol = mk('carol');
const stranger = new User('stranger', `stranger${suffix}`);
const URL = (key: string) => `/api/v1/sheet-layouts/${encodeURIComponent(key)}`;

function ok(reply: Reply, status = 200) {
  if (reply.status !== status) {
    throw new Error(`Expected ${status} but got ${reply.status}: ${JSON.stringify(reply.data)}`);
  }
  return reply.data;
}
const layoutOf = async (user: User, key: string) =>
  (ok(await user.get(URL(key))) as { layout: unknown }).layout;

let acmeId: string;

beforeAll(async () => {
  for (const user of [owner, alice, carol]) ok(await user.signUp());
  await verifyEmails(suffix);
  acmeId = ok(await owner.post('/auth/organization/create', { name: 'Acme', slug: slugs[0] })).id;
  const invite = ok(
    await owner.post('/auth/organization/invite-member', {
      email: alice.email,
      role: 'member',
      organizationId: acmeId,
    }),
  );
  ok(await alice.post('/auth/organization/accept-invitation', { invitationId: invite.id }));
  ok(await alice.signIn());
  ok(await carol.post('/auth/organization/create', { name: 'Other', slug: slugs[1] }));
}, 120_000);

afterAll(async () => {
  await cleanup(suffix, slugs);
}, 60_000);

describe('saving and reading a layout', () => {
  const layout = {
    v: 1,
    columnOrder: ['last_name', 'first_name', 'email'],
    columnVisibility: { phone: false },
    columnPinning: { start: ['last_name'], end: [] },
    columnSizing: { email: 320 },
  };

  it('has none until one is saved', async () => {
    expect(await layoutOf(owner, 'records:contact')).toBeNull();
  });

  it('keeps what was saved, and saving again replaces it', async () => {
    expect(ok(await owner.put(URL('records:contact'), layout))).toEqual({
      sheet_key: 'records:contact',
      layout,
      own: true,
    });
    expect(await layoutOf(owner, 'records:contact')).toEqual(layout);

    const next = { v: 1, columnSizing: { email: 400 } };
    ok(await owner.put(URL('records:contact'), next));
    expect(await layoutOf(owner, 'records:contact')).toEqual(next);
  });

  it('keeps a layout for each sheet', async () => {
    ok(await owner.put(URL('members'), { v: 1, columnOrder: ['email', 'name'] }));
    expect(await layoutOf(owner, 'members')).toEqual({ v: 1, columnOrder: ['email', 'name'] });
    expect(await layoutOf(owner, 'records:contact')).toEqual({
      v: 1,
      columnSizing: { email: 400 },
    });
  });

  it('resets to nothing', async () => {
    ok(await owner.put(URL('org-access'), { v: 1, columnOrder: ['a'] }));
    const reply = await owner.call('DELETE', URL('org-access'));
    expect(reply.status).toBe(204);
    expect(await layoutOf(owner, 'org-access')).toBeNull();
    // Resetting what was never saved is not an error.
    expect((await owner.call('DELETE', URL('org-access'))).status).toBe(204);
  });
});

describe('whose layout it is', () => {
  it("never shows one person's layout to another in the same organization", async () => {
    ok(await owner.put(URL('org-objects'), { v: 1, columnOrder: ['mine'] }));
    expect(await layoutOf(alice, 'org-objects')).toBeNull();
    ok(await alice.put(URL('org-objects'), { v: 1, columnOrder: ['hers'] }));
    expect(await layoutOf(owner, 'org-objects')).toEqual({ v: 1, columnOrder: ['mine'] });
    expect(await layoutOf(alice, 'org-objects')).toEqual({ v: 1, columnOrder: ['hers'] });
  });

  it("resetting one person's layout leaves the other's", async () => {
    expect((await alice.call('DELETE', URL('org-objects'))).status).toBe(204);
    expect(await layoutOf(alice, 'org-objects')).toBeNull();
    expect(await layoutOf(owner, 'org-objects')).toEqual({ v: 1, columnOrder: ['mine'] });
  });

  it('does not cross organizations, even for the same sheet name', async () => {
    expect(await layoutOf(carol, 'members')).toBeNull();
    ok(await carol.put(URL('members'), { v: 1, columnOrder: ['carol'] }));
    expect(await layoutOf(owner, 'members')).toEqual({ v: 1, columnOrder: ['email', 'name'] });
  });

  it('is only for someone signed in', async () => {
    expect((await stranger.get(URL('members'))).status).toBe(401);
    expect((await stranger.put(URL('members'), { v: 1 })).status).toBe(401);
  });
});

describe('what is accepted', () => {
  it.each(['unknown', 'records:', 'records:Contact', 'Members', 'records:a-b'])(
    'refuses the sheet %j',
    async (key) => {
      expect((await owner.get(URL(key))).status).toBe(400);
      expect((await owner.put(URL(key), { v: 1 })).status).toBe(400);
      expect((await owner.call('DELETE', URL(key))).status).toBe(400);
    },
  );

  it('refuses a record sheet for an object the organization does not have', async () => {
    expect((await owner.put(URL('records:nothing'), { v: 1 })).status).toBe(404);
  });

  it.each([
    ['an unknown key', { v: 1, sort: [] }],
    ['no version', { columnOrder: [] }],
    ['a width out of range', { v: 1, columnSizing: { a: 1 } }],
    ['too many columns', { v: 1, columnOrder: Array.from({ length: 201 }, (_, i) => `c${i}`) }],
  ])('refuses a layout with %s', async (_name, body) => {
    const reply = await owner.put(URL('members'), body);
    expect(reply.status).toBe(400);
    expect(await layoutOf(owner, 'members')).toEqual({ v: 1, columnOrder: ['email', 'name'] });
  });
});

describe("an organization's default", () => {
  const setDefault = (key: string, layout: unknown) =>
    withDb((db) =>
      db.query(
        `INSERT INTO sheet_layout (organization_id, user_id, sheet_key, layout, updated_at)
         VALUES ($1, NULL, $2, $3::jsonb, now())`,
        [acmeId, key, JSON.stringify(layout)],
      ),
    );

  it('is what a person sees until they save their own, then their keys win key by key', async () => {
    await setDefault('org-integrations', {
      v: 1,
      columnOrder: ['b', 'a'],
      columnSizing: { a: 100 },
    });
    // It is not theirs: a reset would not remove it.
    expect(ok(await alice.get(URL('org-integrations'))).own).toBe(false);
    expect(await layoutOf(alice, 'org-integrations')).toEqual({
      v: 1,
      columnOrder: ['b', 'a'],
      columnSizing: { a: 100 },
    });

    ok(await alice.put(URL('org-integrations'), { v: 1, columnSizing: { a: 300 } }));
    expect(ok(await alice.get(URL('org-integrations'))).own).toBe(true);
    expect(await layoutOf(alice, 'org-integrations')).toEqual({
      v: 1,
      columnOrder: ['b', 'a'],
      columnSizing: { a: 300 },
    });

    // Resetting goes back to the default.
    expect((await alice.call('DELETE', URL('org-integrations'))).status).toBe(204);
    expect(await layoutOf(alice, 'org-integrations')).toEqual({
      v: 1,
      columnOrder: ['b', 'a'],
      columnSizing: { a: 100 },
    });
  });

  it("is not another organization's", async () => {
    expect(await layoutOf(carol, 'org-integrations')).toBeNull();
  });
});

describe('the database', () => {
  it('refuses a layout for someone who is not a member of the organization', async () => {
    await expect(
      withDb((db) =>
        db.query(
          `INSERT INTO sheet_layout (organization_id, user_id, sheet_key, layout, updated_at)
           SELECT $1, u.id, 'members', '{"v":1}'::jsonb, now() FROM "user" u WHERE u.email = $2`,
          [acmeId, carol.email],
        ),
      ),
    ).rejects.toThrow(/not a member/);
  });
});
