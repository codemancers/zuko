import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { User, cleanup, verifyEmails, withDb, type Reply } from '../support/crm-client';

/**
 * Records that come from an outside system (Apollo, say) carry a source: the provider's ids and its
 * response. Importing is finding the record by those ids, never duplicating it, and only ever
 * adding to what a person already entered.
 *   Acme: owner (sees everything), alice (member: her own records)      Other org: eve
 */
const run = Date.now().toString(36);
const suffix = `-${run}@sources.test`;
const slugs = [`src-acme-${run}`, `src-eve-${run}`];
const mk = (name: string) => new User(name, `${name}${suffix}`);
const owner = mk('owner');
const alice = mk('alice');
const eve = mk('eve');
const API = '/api/v1';
const rec = (object: string, id?: string) => `${API}/objects/${object}/records${id ? `/${id}` : ''}`;
const batch = (object: string) => `${rec(object)}/batch`;
const QUERY = `${API}/sources/query`;

function ok(reply: Reply, status = 200) {
  if (reply.status !== status) throw new Error(`Expected ${status} but got ${reply.status}: ${JSON.stringify(reply.data)}`);
  return reply.data;
}
/* eslint-disable @typescript-eslint/no-explicit-any */
const send = async (user: User, object: string, items: unknown[]) => ok(await user.post(batch(object), { items })) as { results: any[]; summary: any };
const apollo = (subject: string, id: string, extra: Record<string, unknown> = {}) => ({
  provider: 'apollo',
  subject,
  id,
  payload: { id, name: `payload of ${id}` },
  ...extra,
});
const prospect = (id: string, props: Record<string, unknown>, source: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
  properties: { first_name: 'Ada', ...props },
  source: apollo('PERSON', id, source),
  ...extra,
});
const sources = async (user: User, body: Record<string, unknown>) => ok(await user.post(QUERY, body)) as { results: any[]; unmatched: any[] };
const count = async (table: string, where = 'TRUE') =>
  withDb(async (db) => Number((await db.query(`SELECT count(*) AS n FROM ${table} WHERE ${where}`)).rows[0].n));

let org: string;

beforeAll(async () => {
  for (const user of [owner, alice, eve]) ok(await user.signUp());
  await verifyEmails(suffix);
  org = ok(await owner.post('/auth/organization/create', { name: 'Acme', slug: slugs[0] })).id;
  ok(await eve.post('/auth/organization/create', { name: 'Eve Co', slug: slugs[1] }));
  const invite = ok(await owner.post('/auth/organization/invite-member', { email: alice.email, role: 'member', organizationId: org }));
  ok(await alice.post('/auth/organization/accept-invitation', { invitationId: invite.id }));
  ok(await alice.signIn());
  // A restriction is a boolean field; the organization decides which it keeps.
  ok(await owner.post(`${API}/objects/prospect/fields`, { name: 'do_not_email', label: 'Do not email', type: 'BOOLEAN' }), 201);
}, 120_000);

afterAll(async () => {
  await cleanup(suffix, slugs);
}, 60_000);

describe('source references', () => {
  let sequence: string; // the campaign's record id
  let ada: string; // the prospect's record id

  it('imports a sequence as a paused campaign, whatever state the source says', async () => {
    const item = { properties: { name: 'Q4 Outreach', status: 'active', type: 'email' }, source: apollo('CAMPAIGN', 'seq-1', { payload: { id: 'seq-1', active: true, name: 'Q4 Outreach' } }) };
    const first = await send(owner, 'campaign', [item]);
    expect(first.results[0]).toMatchObject({ outcome: 'created', enrichment: 'appended' });
    sequence = first.results[0].record_id;
    const record = ok(await owner.get(rec('campaign', sequence)));
    expect(record.properties).toMatchObject({ name: 'Q4 Outreach', status: 'paused' });

    // The same again changes nothing.
    const again = await send(owner, 'campaign', [item]);
    expect(again.results[0]).toMatchObject({ outcome: 'reused', record_id: sequence, enrichment: 'unchanged' });
    expect(await count('record_enrichment', `"record_id" = ${sequence}`)).toBe(1);
  });

  it('imports a prospect with its payload and its place in the sequence, and reads it all back', async () => {
    const item = prospect('c-ada', { email: 'ada@example.com', job_title: 'CTO' }, { secondary_id: 'p-ada' }, {
      links: [{ association: 'prospect_campaign', target: { source: { provider: 'apollo', subject: 'CAMPAIGN', id: 'seq-1' } }, meta: { status: 'active', added_at: '2026-01-02' } }],
    });
    const first = await send(owner, 'prospect', [item]);
    expect(first.results[0]).toMatchObject({ outcome: 'created', enrichment: 'appended', links: [{ outcome: 'created', target_record_id: sequence }] });
    ada = first.results[0].record_id;

    const again = await send(owner, 'prospect', [item]);
    expect(again.results[0]).toMatchObject({ outcome: 'reused', record_id: ada, enrichment: 'unchanged', links: [{ outcome: 'reused' }] });
    expect(await count('association', `"source_id" = ${ada}`)).toBe(1);
    expect(await count('object_record', `"organization_id" = ${org} AND "properties"->>'email' = 'ada@example.com'`)).toBe(1);

    // The status the source gave the link is kept on it.
    const meta = await withDb(async (db) => (await db.query('SELECT meta FROM association WHERE source_id = $1', [ada])).rows[0].meta);
    expect(meta).toEqual({ status: 'active', added_at: '2026-01-02' });

    // Readback by record: ids, no payload unless asked. And by the provider's id, either one.
    const byRecord = await sources(owner, { record_ids: [ada] });
    expect(byRecord.results[0].sources).toEqual([expect.objectContaining({ provider: 'apollo', subject: 'PERSON', id: 'c-ada', secondary_id: 'p-ada', current: true })]);
    expect(byRecord.results[0].sources[0]).not.toHaveProperty('payload');
    const full = await sources(owner, { record_ids: [ada], include_payload: true });
    expect(full.results[0].sources[0].payload).toEqual({ id: 'c-ada', name: 'payload of c-ada' });
    for (const id of ['c-ada', 'p-ada']) {
      expect((await sources(owner, { sources: [{ provider: 'apollo', subject: 'PERSON', id }] })).results.map((r) => r.record_id)).toEqual([ada]);
    }
    const missing = await sources(owner, { sources: [{ provider: 'apollo', subject: 'PERSON', id: 'nobody' }] });
    expect(missing).toEqual({ results: [], unmatched: [{ provider: 'apollo', subject: 'PERSON', id: 'nobody' }] });
    // The payload never reaches the properties or the history.
    const record = ok(await owner.get(rec('prospect', ada)));
    expect(JSON.stringify(record)).not.toContain('payload of');
    expect(JSON.stringify(ok(await owner.get(`${rec('prospect', ada)}/history`)))).not.toContain('payload of');
  });

  it('keeps every enrichment, the newest by fetch time as current', async () => {
    const later = await send(owner, 'prospect', [prospect('c-ada', {}, { payload: { id: 'c-ada', title: 'VP' }, fetched_at: '2027-01-01T00:00:00Z' })]);
    expect(later.results[0]).toMatchObject({ outcome: 'updated', record_id: ada, enrichment: 'appended' });
    // An older one sent afterwards is history; it does not become current.
    await send(owner, 'prospect', [prospect('c-ada', {}, { payload: { id: 'c-ada', title: 'Eng' }, fetched_at: '2020-01-01T00:00:00Z' })]);
    const history = (await sources(owner, { record_ids: [ada], history: true, include_payload: true })).results[0].sources;
    expect(history.map((s: any) => s.payload.title ?? 'first')).toEqual(['VP', 'first', 'Eng']);
    expect(history.map((s: any) => s.current)).toEqual([true, false, false]);
    expect(history.map((s: any) => s.secondary_id)).toEqual([null, 'p-ada', null]); // an id a later response lacks is not invented
    // Sending any of them again adds nothing.
    await send(owner, 'prospect', [prospect('c-ada', {}, { payload: { id: 'c-ada', title: 'VP' }, fetched_at: '2027-01-01T00:00:00Z' })]);
    expect(await count('record_enrichment', `"record_id" = ${ada}`)).toBe(3);
  });

  it('reuses a prospect a person made, filling only what is empty', async () => {
    const mine = ok(await owner.post(rec('prospect'), { properties: { first_name: 'Grace', last_name: 'Hopper', email: 'grace@example.com', phone: '555-MANUAL' } }), 201).id;
    const reply = await send(owner, 'prospect', [
      prospect('c-grace', { first_name: 'Grace H.', phone: '555-APOLLO', job_title: 'Admiral' }, { match: { verified_email: 'GRACE@example.com' } }),
    ]);
    expect(reply.results[0]).toMatchObject({ outcome: 'updated', record_id: mine, enrichment: 'appended' });
    const after = ok(await owner.get(rec('prospect', mine))).properties;
    expect(after).toMatchObject({ first_name: 'Grace', phone: '555-MANUAL', job_title: 'Admiral', last_name: 'Hopper' });
    const history = ok(await owner.get(`${rec('prospect', mine)}/history`)).results.map((c: any) => c.action);
    expect(history).toEqual(['UPDATE', 'CREATE']);
    expect(await count('object_record', `"organization_id" = ${org} AND "properties"->>'email' = 'grace@example.com'`)).toBe(1);
    // Now known by its id: no email hint needed.
    expect((await send(owner, 'prospect', [prospect('c-grace', {})])).results[0]).toMatchObject({ outcome: 'reused', record_id: mine });
  });

  it('never matches on a name', async () => {
    const twin = await send(owner, 'prospect', [prospect('c-ada-2', { first_name: 'Ada', last_name: 'Lovelace' })]);
    expect(twin.results[0].outcome).toBe('created');
    expect(twin.results[0].record_id).not.toBe(ada);
  });

  it('reports an identity conflict instead of merging, and changes nothing', async () => {
    const before = await count('object_record', `"organization_id" = ${org}`);
    const bob = (await send(owner, 'prospect', [prospect('c-bob', { first_name: 'Bob' }, { secondary_id: 'p-bob' })])).results[0].record_id;
    // Two different prospects hold these ids.
    const clash = await send(owner, 'prospect', [prospect('c-bob', {}, { secondary_id: 'p-ada' })]);
    expect(clash.results[0]).toMatchObject({ outcome: 'conflicted', record_id: null, conflict: { reason: 'ids_point_to_different_records' } });
    expect([...clash.results[0].conflict.candidates].sort()).toEqual([ada, bob].sort());
    // An email that belongs to a record with another id is somebody else.
    const email = await send(owner, 'prospect', [prospect('c-other', {}, { match: { verified_email: 'ada@example.com' } })]);
    expect(email.results[0]).toMatchObject({ outcome: 'conflicted', conflict: { reason: 'record_has_different_source_id', candidates: [ada] } });
    // Two prospects with one email are ambiguous.
    expect(await count('object_record', `"organization_id" = ${org}`)).toBe(before + 1); // only bob
    // The batch carries on past a conflict.
    const mixed = await send(owner, 'prospect', [prospect('c-bob', {}, { secondary_id: 'p-ada' }), prospect('c-new', { first_name: 'New' })]);
    expect(mixed.summary).toMatchObject({ conflicted: 1, created: 1 });
  });

  it('accepts a missing person id, and learns it later', async () => {
    const first = (await send(owner, 'prospect', [prospect('c-noperson', { first_name: 'Nop' })])).results[0];
    expect(first.outcome).toBe('created');
    const later = (await send(owner, 'prospect', [prospect('c-noperson', {}, { secondary_id: 'p-noperson' })])).results[0];
    expect(later).toMatchObject({ outcome: 'reused', record_id: first.record_id, enrichment: 'unchanged' });
    expect((await sources(owner, { sources: [{ provider: 'apollo', subject: 'PERSON', id: 'p-noperson' }] })).results[0].record_id).toBe(first.record_id);
    // A different person id for the same contact is a conflict.
    expect((await send(owner, 'prospect', [prospect('c-noperson', {}, { secondary_id: 'p-someone-else' })])).results[0].conflict.reason).toBe('record_has_different_source_id');
  });

  it('recovers from an interruption by sending the batch again', async () => {
    const items = [prospect('c-r1', { first_name: 'R1' }), { properties: {}, source: apollo('PERSON', 'c-r2') } /* invalid: no first_name */, prospect('c-r3', { first_name: 'R3' })];
    const before = await count('object_record', `"organization_id" = ${org}`);
    const first = await send(owner, 'prospect', items);
    expect(first.results.map((r) => r.outcome)).toEqual(['created', 'error', 'created']);
    expect(first.results[1].error.code).toBe('VALIDATION_FAILED');
    // The batch is sent again, now complete: the finished items are found, not made twice.
    items[1] = prospect('c-r2', { first_name: 'R2' });
    const second = await send(owner, 'prospect', items);
    expect(second.results.map((r) => r.outcome)).toEqual(['reused', 'created', 'reused']);
    expect(second.results[0].record_id).toBe(first.results[0].record_id);
    expect(await count('object_record', `"organization_id" = ${org}`)).toBe(before + 3);
    // A link whose sequence is not loaded yet is reported, and the record is still saved; the retry finishes it.
    const link = { association: 'prospect_campaign', target: { source: { provider: 'apollo', subject: 'CAMPAIGN', id: 'seq-later' } } };
    const waiting = (await send(owner, 'prospect', [prospect('c-r1', {}, {}, { links: [link] })])).results[0];
    expect(waiting).toMatchObject({ outcome: 'reused', links: [{ outcome: 'unresolved' }] });
    const seq = (await send(owner, 'campaign', [{ properties: { name: 'Later' }, source: apollo('CAMPAIGN', 'seq-later') }])).results[0].record_id;
    const done = (await send(owner, 'prospect', [prospect('c-r1', {}, {}, { links: [link] })])).results[0];
    expect(done.links).toEqual([expect.objectContaining({ outcome: 'created', target_record_id: seq })]);
  });

  it('only ever tightens a restriction', async () => {
    const made = (await send(owner, 'prospect', [prospect('c-rs', { first_name: 'Rs', do_not_email: false })])).results[0].record_id;
    expect(ok(await owner.get(rec('prospect', made))).properties.do_not_email).toBe(false);
    // The source says unsubscribed: the person's "false" gives way.
    const restricted = (await send(owner, 'prospect', [prospect('c-rs', {}, {}, { restrictions: { do_not_email: true } })])).results[0];
    expect(restricted.outcome).toBe('updated');
    expect(ok(await owner.get(rec('prospect', made))).properties.do_not_email).toBe(true);
    // A later import that says nothing, or says false, does not clear it.
    await send(owner, 'prospect', [prospect('c-rs', { do_not_email: false })]);
    await send(owner, 'prospect', [prospect('c-rs', {})]);
    expect(ok(await owner.get(rec('prospect', made))).properties.do_not_email).toBe(true);
    // false is not a restriction, and a field that is not boolean cannot be one.
    expect((await send(owner, 'prospect', [prospect('c-rs', {}, {}, { restrictions: { do_not_email: false } })])).results[0].error.code).toBe('VALIDATION_FAILED');
    expect((await send(owner, 'prospect', [prospect('c-rs', {}, {}, { restrictions: { phone: true } })])).results[0].error.code).toBe('VALIDATION_FAILED');
  });

  it('reports an item the database refuses, and still answers for every other item', async () => {
    // Postgres cannot store \u0000 in JSON, which no check of ours catches: an error nobody planned for.
    const before = await count('object_record', `"organization_id" = ${org}`);
    const reply = await send(owner, 'prospect', [
      prospect('c-ok-1', { first_name: 'Fine 1' }),
      prospect('c-bad', { first_name: 'Bad' }, { payload: { id: 'c-bad', note: 'a\u0000b' } }),
      prospect('c-ok-2', { first_name: 'Fine 2' }),
    ]);
    expect(reply.results.map((r) => r.outcome)).toEqual(['created', 'error', 'created']);
    expect(reply.results[1]).toMatchObject({ index: 1, record_id: null, error: { code: 'IMPORT_FAILED' } });
    expect(reply.summary).toMatchObject({ created: 2, error: 1 });
    // The failed item left nothing behind, and the message does not echo what was sent.
    expect(await count('object_record', `"organization_id" = ${org}`)).toBe(before + 2);
    expect((await sources(owner, { sources: [{ provider: 'apollo', subject: 'PERSON', id: 'c-bad' }] })).unmatched).toHaveLength(1);
    expect(JSON.stringify(reply.results[1])).not.toContain('payload');
    // Sent again alone, it fails the same way, as an error response and not a crash.
    expect((await owner.post(rec('prospect'), prospect('c-bad', { first_name: 'Bad' }, { payload: { note: 'a\u0000b' } }))).status).toBe(500);
  });

  it('refuses a source about the wrong kind of thing', async () => {
    const wrong = await send(owner, 'prospect', [{ properties: { first_name: 'X' }, source: apollo('CAMPAIGN', 'seq-x') }]);
    expect(wrong.results[0]).toMatchObject({ outcome: 'error', error: { code: 'SOURCE_SUBJECT_MISMATCH' } });
  });

  it('takes a source on a single create or update too', async () => {
    const created = ok(await owner.post(rec('prospect'), prospect('c-single', { first_name: 'Single' })), 201);
    expect(created.source_result).toMatchObject({ outcome: 'created', enrichment: 'appended' });
    const sameAgain = ok(await owner.post(rec('prospect'), prospect('c-single', { first_name: 'Single' })), 201);
    expect(sameAgain.id).toBe(created.id);
    expect(sameAgain.source_result.outcome).toBe('reused');
    // Attach a source to a record that is already there.
    const plain = ok(await owner.post(rec('prospect'), { properties: { first_name: 'Plain' } }), 201).id;
    const patched = ok(await owner.patch(rec('prospect', plain), { source: apollo('PERSON', 'c-attached') }));
    expect(patched.source_result.enrichment).toBe('appended');
    // ...but not one whose ids another record holds.
    expect((await owner.patch(rec('prospect', plain), { source: apollo('PERSON', 'c-single') })).status).toBe(409);
  });

  it('keeps organizations apart, and respects who may see and change a record', async () => {
    // Eve's organization has its own prospect for the same Apollo id.
    const theirs = (await send(eve, 'prospect', [prospect('c-ada', { first_name: 'Eve-Ada' })])).results[0];
    expect(theirs.outcome).toBe('created');
    expect(theirs.record_id).not.toBe(ada);
    expect((await sources(eve, { record_ids: [ada] })).results).toEqual([]);
    expect((await sources(eve, { sources: [{ provider: 'apollo', subject: 'PERSON', id: 'c-ada' }] })).results.map((r) => r.record_id)).toEqual([theirs.record_id]);
    expect(await count('record_enrichment', `"external_id" = 'c-ada'`)).toBeGreaterThanOrEqual(4);

    // Alice sees only her own records: the owner's prospect is neither readable nor changeable by her.
    expect((await sources(alice, { record_ids: [ada] })).results).toEqual([]);
    expect((await sources(alice, { sources: [{ provider: 'apollo', subject: 'PERSON', id: 'c-ada' }] })).unmatched).toHaveLength(1);
    const before = await count('object_record', `"organization_id" = ${org}`);
    const blocked = (await send(alice, 'prospect', [prospect('c-ada', { job_title: 'Hijack' })])).results[0];
    expect(blocked.outcome).toBe('error');
    expect(await count('object_record', `"organization_id" = ${org}`)).toBe(before);
    expect(ok(await owner.get(rec('prospect', ada))).properties.job_title).toBe('CTO');
    // Her own import works, and is hers.
    const hers = (await send(alice, 'prospect', [prospect('c-alice-1', { first_name: 'Hers' })])).results[0];
    expect(hers.outcome).toBe('created');
    expect(ok(await alice.get(rec('prospect', hers.record_id))).owner_id).toBe(alice.id);
    // A conflict does not name a record she cannot read.
    const clash = (await send(alice, 'prospect', [prospect('c-alice-1', {}, { secondary_id: 'p-ada' })])).results[0];
    expect(clash.conflict.candidates).toEqual([hers.record_id]);
  });

  it('lets the owner be chosen, and checks the caller may assign it', async () => {
    const aliceId = alice.id;
    const assigned = (await send(owner, 'prospect', [prospect('c-assigned', { first_name: 'Assigned' }, {}, { owner_id: aliceId })])).results[0];
    expect(ok(await owner.get(rec('prospect', assigned.record_id))).owner_id).toBe(aliceId);
    // Alice may give a record only within her own reach.
    const denied = (await send(alice, 'prospect', [prospect('c-denied', { first_name: 'Denied' }, {}, { owner_id: owner.id })])).results[0];
    expect(denied).toMatchObject({ outcome: 'error', error: { code: 'FORBIDDEN' } });
  });
});
