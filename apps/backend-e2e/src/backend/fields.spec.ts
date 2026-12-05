import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { User, cleanup, verifyEmails, withDb, type Reply } from '../support/crm-client';

/**
 * Changing and removing fields: who may, what may change (the key and type may not), and
 * that a removed field disappears from the API while its values stay stored.
 *   Acme: owner, alice (member)      Other org: eve
 */
const run = Date.now().toString(36);
const suffix = `-${run}@fld.test`;
const slugs = [`fld-acme-${run}`, `fld-eve-${run}`];
const mk = (name: string) => new User(name, `${name}${suffix}`);
const owner = mk('owner');
const alice = mk('alice');
const eve = mk('eve');
const API = '/api/v1';
const FIELDS = `${API}/objects/contact/fields`;
const RECORDS = `${API}/objects/contact/records`;

function ok(reply: Reply, status = 200) {
  if (reply.status !== status) {
    throw new Error(`Expected ${status} but got ${reply.status}: ${JSON.stringify(reply.data)}`);
  }
  return reply.data;
}
const fieldNames = async (user: User) => (ok(await user.get(`${API}/objects/contact`)).fields as { name: string }[]).map((f) => f.name);

beforeAll(async () => {
  for (const user of [owner, alice, eve]) ok(await user.signUp());
  await verifyEmails(suffix);
  const acme = ok(await owner.post('/auth/organization/create', { name: 'Acme', slug: slugs[0] })).id;
  ok(await eve.post('/auth/organization/create', { name: 'Eve Co', slug: slugs[1] }));
  const invite = ok(await owner.post('/auth/organization/invite-member', { email: alice.email, role: 'member', organizationId: acme }));
  ok(await alice.post('/auth/organization/accept-invitation', { invitationId: invite.id }));
  ok(await alice.signIn());
  ok(await owner.post(FIELDS, { name: 'source', label: 'Source', type: 'ENUM', config: { options: ['web', 'referral'] } }), 201);
  ok(await owner.post(FIELDS, { name: 'notes', label: 'Notes', type: 'TEXT' }), 201);
}, 120_000);

afterAll(async () => {
  await cleanup(suffix, slugs);
}, 60_000);

describe('changing a field', () => {
  it('is for people who can manage the schema', async () => {
    expect((await alice.patch(`${FIELDS}/notes`, { label: 'Nope' })).status).toBe(403);
    expect((await alice.del(`${FIELDS}/notes`)).status).toBe(403);
    expect(ok(await owner.get(`${API}/objects/contact`)).fields.find((f: { name: string }) => f.name === 'notes').label).toBe('Notes');
  });

  it('changes the label and whether it is searchable, and bumps the version', async () => {
    const before = ok(await owner.get(`${API}/objects/contact`)).version;
    const field = ok(await owner.patch(`${FIELDS}/notes`, { label: 'Internal notes', filterable: true }));
    expect(field).toMatchObject({ name: 'notes', label: 'Internal notes', filterable: true, type: 'TEXT' });
    expect(ok(await owner.get(`${API}/objects/contact`)).version).toBe(before + 1);
  });

  it('never changes the key or the type', async () => {
    for (const body of [{ name: 'other' }, { type: 'NUMBER' }, { unique: true }]) {
      const reply = await owner.patch(`${FIELDS}/notes`, body);
      expect(reply.status).toBe(400);
      expect(reply.data.code).toBe('VALIDATION_FAILED');
    }
    expect(await fieldNames(owner)).toContain('notes');
  });

  it('says so for a field that does not exist, and keeps organizations apart', async () => {
    expect((await owner.patch(`${FIELDS}/nothing`, { label: 'x' })).status).toBe(404);
    expect((await eve.patch(`${FIELDS}/source`, { label: 'Hijacked' })).status).toBe(404); // eve has no such field
  });

  it('adds choices, and refuses to remove one that records use', async () => {
    ok(await owner.post(RECORDS, { properties: { first_name: 'Ada', source: 'web' } }), 201);
    const added = ok(await owner.patch(`${FIELDS}/source`, { config: { options: ['web', 'referral', 'event'] } }));
    expect(added.config.options).toEqual(['web', 'referral', 'event']);

    const refused = await owner.patch(`${FIELDS}/source`, { config: { options: ['referral', 'event'] } });
    expect(refused.status).toBe(409);
    expect(refused.data.message).toMatch(/web/);
    ok(await owner.patch(`${FIELDS}/source`, { config: { options: ['web', 'event'] } })); // referral is unused
  });

  it('only gives choices to a choice field', async () => {
    expect((await owner.patch(`${FIELDS}/notes`, { config: { options: ['a'] } })).status).toBe(400);
  });

  it('makes a field required only when every record has a value', async () => {
    const refused = await owner.patch(`${FIELDS}/notes`, { required: true });
    expect(refused.status).toBe(409); // Ada has no notes
    const records = ok(await owner.get(`${RECORDS}?page_size=100`)).results as { id: string }[];
    for (const r of records) ok(await owner.patch(`${RECORDS}/${r.id}`, { properties: { notes: 'hello' } }));
    expect(ok(await owner.patch(`${FIELDS}/notes`, { required: true })).required).toBe(true);
    ok(await owner.patch(`${FIELDS}/notes`, { required: false }));
  });
});

describe('removing a field', () => {
  it('takes it out of the object, the records and writes', async () => {
    const ada = (ok(await owner.get(`${RECORDS}?page_size=100`)).results as { id: string; properties: Record<string, unknown> }[])[0];
    expect(ada.properties.notes).toBe('hello');

    ok(await owner.del(`${FIELDS}/notes`));
    expect(await fieldNames(owner)).not.toContain('notes');
    expect(ok(await owner.get(`${RECORDS}/${ada.id}`)).properties).not.toHaveProperty('notes');
    expect(ok(await owner.get(`${RECORDS}?page_size=100`)).results[0].properties).not.toHaveProperty('notes');
    const write = await owner.patch(`${RECORDS}/${ada.id}`, { properties: { notes: 'again' } });
    expect(write.status).toBe(400);
    expect(write.data.errors[0].code).toBe('UNKNOWN_FIELD');
    expect((await owner.del(`${FIELDS}/notes`)).status).toBe(404);
    expect((await owner.patch(`${FIELDS}/notes`, { label: 'x' })).status).toBe(404);
  });

  it('brings the values back when a field with the same key and type is added again', async () => {
    const field = ok(await owner.post(FIELDS, { name: 'notes', label: 'Notes again', type: 'TEXT' }), 201);
    expect(field.label).toBe('Notes again');
    const ada = ok(await owner.get(`${RECORDS}?page_size=100`)).results[0];
    expect(ada.properties.notes).toBe('hello');
    expect((await owner.post(FIELDS, { name: 'notes', label: 'Dup', type: 'TEXT' })).status).toBe(409);
  });

  it('will not reuse the key for a different type', async () => {
    ok(await owner.del(`${FIELDS}/notes`));
    const reply = await owner.post(FIELDS, { name: 'notes', label: 'Notes', type: 'NUMBER' });
    expect(reply.status).toBe(409);
    expect(reply.data.message).toMatch(/removed/i);
  });
});

describe('what a link or user field may be set to', () => {
  it('never lets a link be required or searched, which would stop records being created', async () => {
    ok(await owner.post(FIELDS, { name: 'employer', label: 'Employer', type: 'LINK', config: { target: 'company', many: false } }), 201);

    for (const [body, field] of [[{ required: true }, 'required'], [{ filterable: true }, 'filterable']] as const) {
      const reply = await owner.patch(`${FIELDS}/employer`, body);
      expect(reply.status).toBe(400);
      expect(reply.data.errors[0]).toMatchObject({ field, code: 'INVALID_FIELD' });
    }
    expect(ok(await owner.get(`${API}/objects/contact`)).fields.find((f: { name: string }) => f.name === 'employer')).toMatchObject({ required: false, filterable: false });
    ok(await owner.post(RECORDS, { properties: { first_name: 'Still works' } }), 201); // creating is not blocked
    ok(await owner.patch(`${FIELDS}/employer`, { label: 'Company' })); // the label can still change
  });

  it('lets one member be searched but not several', async () => {
    ok(await owner.post(FIELDS, { name: 'owner_user', label: 'Owner user', type: 'USER' }), 201);
    ok(await owner.post(FIELDS, { name: 'reviewers', label: 'Reviewers', type: 'USER', config: { many: true } }), 201);

    expect(ok(await owner.patch(`${FIELDS}/owner_user`, { filterable: true })).filterable).toBe(true);
    const refused = await owner.patch(`${FIELDS}/reviewers`, { filterable: true });
    expect(refused.status).toBe(400);
    expect(refused.data.errors[0]).toMatchObject({ field: 'filterable', code: 'INVALID_FIELD' });

    // Turning one into several turns searching off, and it cannot be turned back on.
    expect(ok(await owner.patch(`${FIELDS}/owner_user`, { config: { many: true } })).filterable).toBe(false);
    expect((await owner.patch(`${FIELDS}/owner_user`, { filterable: true })).status).toBe(400);
    expect(ok(await owner.patch(`${FIELDS}/owner_user`, { config: { many: false }, filterable: true })).filterable).toBe(true); // both at once, back to one
  });
});

describe('colours and descriptions', () => {
  const get = async (name: string) =>
    (ok(await owner.get(`${API}/objects/contact`)).fields as { name: string; config: Record<string, unknown> }[]).find((f) => f.name === name)!;

  it('keeps a description, and colours for the choices that are listed', async () => {
    const created = ok(
      await owner.post(FIELDS, {
        name: 'tier',
        label: 'Tier',
        type: 'ENUM',
        config: {
          options: ['big', 'small'],
          colors: { big: 'red', small: 'blue', ghost: 'green' }, // there is no choice called ghost
          description: ' How big the account is ',
        },
      }),
      201,
    );
    expect(created.config).toEqual({
      options: ['big', 'small'],
      colors: { big: 'red', small: 'blue' },
      description: 'How big the account is',
    });
    expect((await get('tier')).config).toEqual(created.config);
  });

  it('takes a description on a field of any type, and keeps what the type needs', async () => {
    const manager = ok(
      await owner.post(FIELDS, { name: 'manager', label: 'Manager', type: 'USER', config: { many: true, description: 'Who looks after it' } }),
      201,
    );
    expect(manager.config).toEqual({ many: true, description: 'Who looks after it' });
    const notes = ok(await owner.post(FIELDS, { name: 'remarks', label: 'Remarks', type: 'TEXT', config: { description: 'Anything else' } }), 201);
    expect(notes.config).toEqual({ description: 'Anything else' });
  });

  it('refuses a colour that is not in the palette, and colours on a field that has no choices', async () => {
    const odd = await owner.post(FIELDS, { name: 'odd', label: 'Odd', type: 'ENUM', config: { options: ['a'], colors: { a: 'mauve' } } });
    expect(odd.status).toBe(400);
    expect((await owner.patch(`${FIELDS}/tier`, { config: { colors: { big: 'mauve' } } })).status).toBe(400);
    const text = await owner.patch(`${FIELDS}/remarks`, { config: { colors: { a: 'red' } } });
    expect(text.status).toBe(400);
    expect(text.data.errors?.[0]?.field ?? text.data.message).toMatch(/colors|colours/);
  });

  it('changes colours and the description, and drops the colour of a choice that goes', async () => {
    expect(ok(await owner.patch(`${FIELDS}/tier`, { config: { colors: { big: 'green' } } })).config).toMatchObject({
      options: ['big', 'small'],
      colors: { big: 'green' }, // what was sent replaces what was there
      description: 'How big the account is',
    });
    ok(await owner.patch(`${FIELDS}/tier`, { config: { colors: { big: 'green', small: 'pink' } } }));
    const removed = ok(await owner.patch(`${FIELDS}/tier`, { config: { options: ['big', 'medium'] } }));
    expect(removed.config).toMatchObject({ options: ['big', 'medium'], colors: { big: 'green' } });
    expect(removed.config.colors).not.toHaveProperty('small');

    expect(ok(await owner.patch(`${FIELDS}/tier`, { config: { description: 'Size of the account' } })).config.description).toBe('Size of the account');
    expect(ok(await owner.patch(`${FIELDS}/tier`, { config: { description: '' } })).config).not.toHaveProperty('description');
    expect(ok(await owner.patch(`${FIELDS}/manager`, { config: { description: 'Account manager' } })).config).toEqual({ many: true, description: 'Account manager' });
  });

  it('is for people who can manage the schema', async () => {
    expect((await alice.patch(`${FIELDS}/tier`, { config: { description: 'Nope' } })).status).toBe(403);
  });
});

describe('a choice field that holds several', () => {
  const FILTER = `${RECORDS}/filter`;
  const FACETS = `${RECORDS}/facets`;
  const names = ['Mia', 'Noor', 'Omar', 'Pia'].map((n) => `${n}-${run}`);
  const ids: Record<string, string> = {};
  const found = async (filter: object) =>
    (ok(await owner.post(FILTER, { filter_groups: [{ logical_operator: 'AND', filters: [{ field_path: 'first_name', operator: 'IN', values: names }, filter] }], pagination: { page_size: 100 } })).results as { properties: { first_name: string } }[])
      .map((r) => r.properties.first_name.split('-')[0])
      .sort();

  beforeAll(async () => {
    ok(await owner.post(FIELDS, { name: 'topics', label: 'Topics', type: 'ENUM', filterable: true, config: { options: ['sales', 'support', 'billing'], many: true } }), 201);
    const make = async (name: string, topics?: string[]) => {
      const record = ok(await owner.post(RECORDS, { properties: { first_name: name, ...(topics ? { topics } : {}) } }), 201);
      ids[name] = record.id;
    };
    await make(names[0], ['sales', 'support']);
    await make(names[1], ['support']);
    await make(names[2], ['billing', 'sales', 'billing']); // a repeat is kept once
    await make(names[3]); // none
  }, 60_000);

  it('stores a list, once each, and refuses a single value, an empty list or a choice that is not listed', async () => {
    const stored = ok(await owner.get(`${RECORDS}/${ids[names[2]]}`));
    expect(stored.properties.topics).toEqual(['billing', 'sales']);
    for (const topics of ['sales', [], ['sales', 'other']]) {
      expect((await owner.post(RECORDS, { properties: { first_name: `Bad-${run}`, topics } })).status).toBe(400);
    }
  });

  it('finds records that hold a choice, any of some, or none', async () => {
    const t = (operator: string, extra: object) => ({ field_path: 'topics', operator, ...extra });
    expect(await found(t('EQUALS', { value: 'support' }))).toEqual(['Mia', 'Noor']);
    expect(await found(t('IN', { values: ['billing', 'support'] }))).toEqual(['Mia', 'Noor', 'Omar']);
    expect(await found(t('NOT_EQUALS', { value: 'sales' }))).toEqual(['Noor', 'Pia']); // no choice is among them
    expect(await found(t('NOT_IN', { values: ['sales', 'billing'] }))).toEqual(['Noor', 'Pia']);
    expect(await found(t('IS_NULL', {}))).toEqual(['Pia']);
    expect(await found(t('IS_NOT_NULL', {}))).toEqual(['Mia', 'Noor', 'Omar']);
    expect(await found(t('IN', { values: ['billing', null] }))).toEqual(['Omar', 'Pia']);
    expect((await owner.post(FILTER, { filter_groups: [{ filters: [t('CONTAINS', { value: 's' })] }] })).status).toBe(400);
  });

  it('counts each choice once per record, and records with none as no value', async () => {
    const only = { filter_groups: [{ filters: [{ field_path: 'first_name', operator: 'IN', values: names }] }] };
    const counts = Object.fromEntries(
      (ok(await owner.post(FACETS, { field: 'topics', ...only })).results as { value: string | null; count: number }[]).map((f) => [String(f.value), f.count]),
    );
    expect(counts).toEqual({ sales: 2, support: 2, billing: 1, null: 1 });
  });

  it('cannot be sorted or required to be unique', async () => {
    expect((await owner.get(`${RECORDS}?sort=topics,asc`)).status).toBe(400);
    const unique = await owner.post(FIELDS, { name: 'once', label: 'Once', type: 'ENUM', unique: true, config: { options: ['a'], many: true } });
    expect(unique.status).toBe(400);
  });

  it('refuses to remove a choice that any record still holds, looking inside the lists', async () => {
    const refused = await owner.patch(`${FIELDS}/topics`, { config: { options: ['sales', 'support'] } });
    expect(refused.status).toBe(409);
    expect(refused.data.message).toMatch(/billing/);
    ok(await owner.patch(`${FIELDS}/topics`, { config: { options: ['sales', 'support', 'billing', 'other'], colors: { other: 'pink' } } }));
  });

  it('turns a single choice into several and back, but only while nobody holds more than one', async () => {
    ok(await owner.post(FIELDS, { name: 'rank', label: 'Rank', type: 'ENUM', filterable: true, config: { options: ['gold', 'silver'] } }), 201);
    const record = ok(await owner.post(RECORDS, { properties: { first_name: `Rank-${run}`, rank: 'gold' } }), 201);
    expect(ok(await owner.patch(`${FIELDS}/rank`, { config: { many: true } })).config.many).toBe(true);
    expect(ok(await owner.get(`${RECORDS}/${record.id}`)).properties.rank).toEqual(['gold']); // a list of one

    ok(await owner.patch(`${RECORDS}/${record.id}`, { properties: { rank: ['gold', 'silver'] } }));
    const crowded = await owner.patch(`${FIELDS}/rank`, { config: { many: false } });
    expect(crowded.status).toBe(409);
    expect(crowded.data.message).toMatch(/several choices/);

    ok(await owner.patch(`${RECORDS}/${record.id}`, { properties: { rank: ['silver'] } }));
    expect(ok(await owner.patch(`${FIELDS}/rank`, { config: { many: false } })).config.many).toBe(false);
    expect(ok(await owner.get(`${RECORDS}/${record.id}`)).properties.rank).toBe('silver');
  });

  it('is only for a choice, link, member or file field', async () => {
    ok(await owner.post(FIELDS, { name: 'plain', label: 'Plain', type: 'TEXT' }), 201);
    expect((await owner.patch(`${FIELDS}/plain`, { config: { many: true } })).status).toBe(400);
  });
});

describe('history of a record whose sensitive field was removed', () => {
  it('still keeps the field\'s value out of the history when the record is deleted', async () => {
    ok(await owner.post(FIELDS, { name: 'secret_note', label: 'Secret note', type: 'TEXT', sensitive: true }), 201);
    const id = ok(await owner.post(RECORDS, { properties: { first_name: 'Sensitive', secret_note: 'the plaintext' } }), 201).id as string;

    ok(await owner.del(`${FIELDS}/secret_note`)); // the value stays stored; the field is no longer on the object
    ok(await owner.del(`${RECORDS}/${id}`));

    // The API cannot read a deleted record's history, so look at the rows themselves.
    const rows = await withDb((db) => db.query('SELECT action, changes FROM record_change WHERE "record_id" = $1 ORDER BY id', [id]));
    const history = rows.rows as { action: string; changes: Record<string, { old: unknown; new: unknown }> }[];
    expect(history.map((h) => h.action)).toEqual(['CREATE', 'DELETE']);
    for (const entry of history) {
      expect(JSON.stringify(entry.changes)).not.toContain('the plaintext');
      expect(entry.changes['secret_note']).toEqual({ old: '[redacted]', new: '[redacted]' });
    }
  });
});
