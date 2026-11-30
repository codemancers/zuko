import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { User, cleanup, verifyEmails, type Reply } from '../support/crm-client';

/**
 * The standard objects (contact, company, deal, prospect, lead, campaign): who can set them up, that setting up twice
 * changes nothing, and that they behave like any object once they exist.
 *   Acme: owner, alice (member)      Other org: eve
 */
const run = Date.now().toString(36);
const suffix = `-${run}@std.test`;
const slugs = [`std-acme-${run}`, `std-eve-${run}`, `std-zed-${run}`];
const mk = (name: string) => new User(name, `${name}${suffix}`);
const owner = mk('owner');
const alice = mk('alice');
const eve = mk('eve');
const zed = mk('zed');
const API = '/api/v1';

function ok(reply: Reply, status = 200) {
  if (reply.status !== status) {
    throw new Error(`Expected ${status} but got ${reply.status}: ${JSON.stringify(reply.data)}`);
  }
  return reply.data;
}
const names = (data: { results: { name: string }[] }) => data.results.map((o) => o.name);

beforeAll(async () => {
  for (const user of [owner, alice, eve, zed]) {
    ok(await user.signUp());
  }
  await verifyEmails(suffix);
  const acme = ok(
    await owner.post('/auth/organization/create', { name: 'Acme', slug: slugs[0] }),
  ).id;
  ok(await eve.post('/auth/organization/create', { name: 'Eve Co', slug: slugs[1] }));
  ok(await zed.post('/auth/organization/create', { name: 'Zed Co', slug: slugs[2] }));
  const invite = ok(
    await owner.post('/auth/organization/invite-member', {
      email: alice.email,
      role: 'member',
      organizationId: acme,
    }),
  );
  ok(await alice.post('/auth/organization/accept-invitation', { invitationId: invite.id }));
  ok(await alice.signIn());
}, 120_000);

afterAll(async () => {
  await cleanup(suffix, slugs);
}, 60_000);

describe('setting up', () => {
  it('provisions the standard objects before the organization is ready', async () => {
    const result = ok(await owner.get(`${API}/objects`));
    const all = ['contact', 'company', 'deal', 'prospect', 'lead', 'campaign', 'task'];
    expect(names(result)).toEqual(all);
    expect(result.results.map((o: { object_kind: string }) => o.object_kind)).toEqual(
      all.map(() => 'STANDARD'),
    );
    expect(result.results.map((o: { plural_label: string }) => o.plural_label)).toEqual([
      'Contacts',
      'Companies',
      'Deals',
      'Prospects',
      'Leads',
      'Campaigns',
      'Tasks',
    ]);
    expect(names(ok(await alice.get(`${API}/objects`)))).toEqual(all);
  });

  it('says which kinds of record each can be linked to', async () => {
    const linkable = async (name: string) =>
      (
        ok(await owner.get(`${API}/objects/${name}`)).associations as {
          name: string;
          label: string;
          side: string;
        }[]
      ).map((a) => [a.name, a.label, a.side]);
    expect(await linkable('contact')).toEqual([
      ['contact_company', 'Companies', 'forward'],
      ['contact_deal', 'Deals', 'forward'],
      ['lead_contact', 'Leads', 'reverse'],
      ['contact_campaign', 'Campaigns', 'forward'],
      ['task_contact', 'Tasks', 'reverse'],
    ]);
    expect(await linkable('company')).toEqual([
      ['contact_company', 'Contacts', 'reverse'],
      ['deal_company', 'Deals', 'reverse'],
      ['prospect_company', 'Prospects', 'reverse'],
      ['lead_company', 'Leads', 'reverse'],
      ['company_campaign', 'Campaigns', 'forward'],
      ['task_company', 'Tasks', 'reverse'],
    ]);
    expect(await linkable('prospect')).toEqual([
      ['prospect_company', 'Companies', 'forward'],
      ['prospect_lead', 'Converted to lead', 'forward'],
      ['prospect_campaign', 'Campaigns', 'forward'],
      ['task_prospect', 'Tasks', 'reverse'],
    ]);
    expect(await linkable('lead')).toEqual([
      ['lead_company', 'Companies', 'forward'],
      ['prospect_lead', 'Prospects', 'reverse'],
      ['lead_contact', 'Converted to contact', 'forward'],
      ['lead_campaign', 'Campaigns', 'forward'],
      ['task_lead', 'Tasks', 'reverse'],
    ]);
    expect(await linkable('deal')).toEqual([
      ['contact_deal', 'Contacts', 'reverse'],
      ['deal_company', 'Companies', 'forward'],
      ['deal_campaign', 'Campaigns', 'forward'],
      ['task_deal', 'Tasks', 'reverse'],
    ]);
    expect(await linkable('campaign')).toEqual([
      ['prospect_campaign', 'Prospects', 'reverse'],
      ['lead_campaign', 'Leads', 'reverse'],
      ['contact_campaign', 'Contacts', 'reverse'],
      ['company_campaign', 'Companies', 'reverse'],
      ['deal_campaign', 'Deals', 'reverse'],
      ['task_campaign', 'Tasks', 'reverse'],
    ]);
    expect(await linkable('task')).toEqual([
      ['task_contact', 'Contacts', 'forward'],
      ['task_company', 'Companies', 'forward'],
      ['task_deal', 'Deals', 'forward'],
      ['task_prospect', 'Prospects', 'forward'],
      ['task_lead', 'Leads', 'forward'],
      ['task_campaign', 'Campaigns', 'forward'],
    ]);
  });

  it('gives each object its fields, flags and enum options', async () => {
    const contact = ok(await owner.get(`${API}/objects/contact`));
    const byName = Object.fromEntries(contact.fields.map((f: { name: string }) => [f.name, f]));
    expect(Object.keys(byName)).toEqual([
      'first_name',
      'last_name',
      'email',
      'phone',
      'job_title',
      'lifecycle_stage',
      'companies',
      'deals',
      'campaigns',
    ]);
    expect(byName.companies).toMatchObject({
      type: 'LINK',
      config: { link: 'contact_company', target: 'company', many: true },
    });
    expect(byName.first_name).toMatchObject({
      type: 'TEXT',
      required: true,
      filterable: true,
      max_length: 100,
    });
    expect(byName.email).toMatchObject({ type: 'EMAIL', unique: true, filterable: true });
    expect(byName.lifecycle_stage.config.options).toEqual([
      'subscriber',
      'lead',
      'qualified',
      'customer',
      'churned',
    ]);

    const deal = ok(await owner.get(`${API}/objects/deal`));
    expect(deal.fields.map((f: { name: string }) => f.name)).toEqual([
      'name',
      'amount',
      'stage',
      'expected_close_date',
      'companies',
      'campaigns',
    ]);
    expect(deal.fields.find((f: { name: string }) => f.name === 'expected_close_date').type).toBe(
      'TIMESTAMP',
    );
    expect(
      ok(await owner.get(`${API}/objects/company`)).fields.find(
        (f: { name: string }) => f.name === 'domain',
      ).unique,
    ).toBe(true);

    const company = ok(await owner.get(`${API}/objects/company`));
    expect(company.fields.find((f: { name: string }) => f.name === 'status').config.options).toEqual([
      'prospect',
      'active',
      'customer',
      'partner',
      'churned',
    ]);
    const lead = ok(await owner.get(`${API}/objects/lead`));
    expect(lead.fields.map((f: { name: string }) => f.name)).toEqual([
      'first_name',
      'last_name',
      'email',
      'phone',
      'job_title',
      'status',
      'source',
      'score',
      'ai_summary',
      'companies',
      'converted_contact',
      'campaigns',
    ]);
    const prospect = ok(await owner.get(`${API}/objects/prospect`));
    // A prospect or lead is converted at most once, so those links hold one record.
    expect(
      prospect.fields.find((f: { name: string }) => f.name === 'converted_lead').config,
    ).toEqual({ link: 'prospect_lead', target: 'lead', many: false });
    expect(
      lead.fields.find((f: { name: string }) => f.name === 'converted_contact').config,
    ).toEqual({ link: 'lead_contact', target: 'contact', many: false });
    const campaign = ok(await owner.get(`${API}/objects/campaign`));
    expect(campaign.fields.map((f: { name: string }) => f.name)).toEqual([
      'name',
      'status',
      'type',
      'start_date',
      'end_date',
      'budget',
      'spent',
      'goal',
      'description',
      'assets',
    ]);
    expect(campaign.fields.find((f: { name: string }) => f.name === 'status').config.options).toEqual([
      'draft',
      'scheduled',
      'active',
      'paused',
      'completed',
      'cancelled',
    ]);
    expect(campaign.fields.find((f: { name: string }) => f.name === 'assets')).toMatchObject({
      type: 'FILE',
      config: { many: true },
    });
    expect(prospect.fields.find((f: { name: string }) => f.name === 'email')).toMatchObject({
      type: 'EMAIL',
      unique: true,
    });
  });

  it('creates, links and filters prospects and leads like any record', async () => {
    const c = ok(
      await owner.post(`${API}/objects/company/records`, {
        properties: { name: `Funnel Co ${run}`, status: 'prospect' },
      }),
      201,
    );
    const rec = (object: string, id: string) => `${API}/objects/${object}/records/${id}`;
    const p = ok(
      await owner.post(`${API}/objects/prospect/records`, {
        properties: { first_name: 'Pia', email: `pia${suffix}`, status: 'new' },
      }),
      201,
    );
    const l = ok(
      await owner.post(`${API}/objects/lead/records`, {
        properties: { first_name: 'Pia', email: `pia${suffix}`, status: 'new', score: 40 },
      }),
      201,
    );
    ok(await owner.post(`${rec('prospect', p.id)}/associations/prospect_company`, { record_id: c.id }));
    // Where a prospect went is the same generic link as any other, and holds one record.
    ok(await owner.post(`${rec('prospect', p.id)}/associations/prospect_lead`, { record_id: l.id }));
    const other = ok(
      await owner.post(`${API}/objects/lead/records`, { properties: { first_name: 'Other' } }),
      201,
    );
    ok(await owner.post(`${rec('prospect', p.id)}/associations/prospect_lead`, { record_id: other.id }));
    ok(await owner.patch(rec('prospect', p.id), { properties: { status: 'converted' } }));
    const linked = async (link: string) =>
      ok(await owner.get(`${rec('prospect', p.id)}/associations/${link}`)).results.map(
        (r: { id: string }) => r.id,
      );
    expect(await linked('prospect_company')).toEqual([c.id]);
    expect(await linked('prospect_lead')).toEqual([other.id]);
    expect(ok(await owner.get(rec('prospect', p.id))).properties.status).toBe('converted');
    ok(await owner.del(rec('lead', other.id)));
    // Email is unique within each object, not across them.
    const dup = await owner.post(`${API}/objects/lead/records`, {
      properties: { first_name: 'Pip', email: `PIA${suffix}` },
    });
    expect(dup.status).toBe(400);
    expect(JSON.stringify(dup.data)).toContain('DUPLICATE_VALUE');
    ok(await owner.del(`${API}/objects/prospect/records/${p.id}`));
    ok(await owner.del(`${API}/objects/lead/records/${l.id}`));
    ok(await owner.del(`${API}/objects/company/records/${c.id}`));
  });

  it('links people to a campaign and lists its members from the campaign', async () => {
    const campaign = ok(
      await owner.post(`${API}/objects/campaign/records`, {
        properties: { name: `Spring push ${run}`, status: 'active', type: 'email', budget: 5000 },
      }),
      201,
    );
    const prospect = ok(
      await owner.post(`${API}/objects/prospect/records`, { properties: { first_name: 'Cam' } }),
      201,
    );
    const lead = ok(
      await owner.post(`${API}/objects/lead/records`, { properties: { first_name: 'Cam' } }),
      201,
    );
    const rec = (object: string, id: string) => `${API}/objects/${object}/records/${id}`;
    ok(await owner.post(`${rec('prospect', prospect.id)}/associations/prospect_campaign`, { record_id: campaign.id }));
    ok(await owner.post(`${rec('lead', lead.id)}/associations/lead_campaign`, { record_id: campaign.id }));
    const members = async (link: string) =>
      ok(await owner.get(`${rec('campaign', campaign.id)}/associations/${link}`)).results.map(
        (r: { id: string }) => r.id,
      );
    expect(await members('prospect_campaign')).toEqual([prospect.id]);
    expect(await members('lead_campaign')).toEqual([lead.id]);
    expect(await members('contact_campaign')).toEqual([]);
    // A status outside the list is refused.
    const bad = await owner.patch(rec('campaign', campaign.id), { properties: { status: 'live' } });
    expect(bad.status).toBe(400);
    ok(await owner.del(rec('campaign', campaign.id)));
    ok(await owner.del(rec('prospect', prospect.id)));
    ok(await owner.del(rec('lead', lead.id)));
  });

  it('does not expose the old lazy provisioning endpoint', async () => {
    expect((await owner.post(`${API}/setup/standard-objects`)).status).toBe(404);
  });

  it('provisions independent schemas for other organizations', async () => {
    for (const user of [eve, zed]) {
      expect(names(ok(await user.get(`${API}/objects`)))).toEqual(['contact', 'company', 'deal', 'prospect', 'lead', 'campaign', 'task']);
      expect(ok(await user.get(`${API}/objects/company`)).object_kind).toBe('STANDARD');
    }
  });
});

describe('using them', () => {
  const people = `${API}/objects/contact/records`;
  const deals = `${API}/objects/deal/records`;

  it('creates and validates contacts', async () => {
    const ada = ok(
      await owner.post(people, {
        properties: {
          first_name: 'Ada',
          last_name: 'Lovelace',
          email: 'Ada@Example.com',
          lifecycle_stage: 'lead',
        },
      }),
      201,
    );
    expect(ada.properties).toMatchObject({ first_name: 'Ada', email: 'Ada@Example.com' });

    const noName = await owner.post(people, { properties: { last_name: 'Nameless' } });
    expect(
      noName.data.errors.map((e: { field: string; code: string }) => `${e.field}:${e.code}`),
    ).toEqual(['first_name:REQUIRED_FIELD_MISSING']);
    const duplicate = await owner.post(people, {
      properties: { first_name: 'Other', email: 'ada@example.com' },
    });
    expect(duplicate.data.errors[0]).toMatchObject({
      field: 'email',
      code: 'DUPLICATE_VALUE',
      existing_id: ada.id, // the record to use instead
    });
    // A member who may not read that record is told the value is taken, not which record holds it.
    const unseen = await alice.post(people, {
      properties: { first_name: 'Al', email: 'ADA@example.com' },
    });
    expect(unseen.status).toBe(400);
    expect(unseen.data.errors[0]).toMatchObject({ field: 'email', code: 'DUPLICATE_VALUE' });
    expect(unseen.data.errors[0]).not.toHaveProperty('existing_id');
    const badStage = await owner.post(people, {
      properties: { first_name: 'Bad', lifecycle_stage: 'vip' },
    });
    expect(badStage.data.errors[0]).toMatchObject({
      field: 'lifecycle_stage',
      code: 'INVALID_FIELD',
    });
  });

  it('creates deals, and sorts and filters them by amount and stage', async () => {
    for (const [name, amount, stage] of [
      ['Small', 1000, 'new'],
      ['Big', 90000, 'negotiation'],
      ['Won', 5000, 'won'],
    ] as const) {
      ok(
        await owner.post(deals, {
          properties: { name, amount, stage, expected_close_date: '2026-12-31' },
        }),
        201,
      );
    }
    const sorted = ok(await owner.get(`${deals}?sort=amount,desc`));
    expect(sorted.results.map((r: { properties: { name: string } }) => r.properties.name)).toEqual([
      'Big',
      'Won',
      'Small',
    ]);

    const open = ok(
      await owner.post(`${deals}/filter`, {
        filter_groups: [
          { filters: [{ field_path: 'stage', operator: 'NOT_IN', values: ['won', 'lost'] }] },
        ],
        sort: { field: 'amount', direction: 'ASC' },
      }),
    );
    expect(open.results.map((r: { properties: { name: string } }) => r.properties.name)).toEqual([
      'Small',
      'Big',
    ]);
    expect(sorted.results[0].properties.expected_close_date).toBe('2026-12-31T00:00:00.000Z');
  });

  it('keeps members to their own records, as with any object', async () => {
    const mine = ok(await alice.post(people, { properties: { first_name: 'Alice contact' } }), 201);
    expect(mine.owner_id).toBe(alice.id);
    const seen = ok(await alice.get(people)).results.map(
      (r: { properties: { first_name: string } }) => r.properties.first_name,
    );
    expect(seen).toEqual(['Alice contact']);
  });
});
