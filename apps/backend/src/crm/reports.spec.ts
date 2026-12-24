import { resolve } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { config } from 'dotenv';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '../generated/prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { runInTenant, type TenantContext, type TenantTransaction } from '../prisma/tenant-transaction';
import type { RequestContext } from './context';
import { reportContent, reportIssues, type ReportContent } from './reports';
import { ReportsService } from './reports.service';

config({ path: resolve(__dirname, '../../../../.env'), quiet: true });

/** A report that counts leads and shows the count in one tile. */
const content = () => ({
  spec: {
    root: 'dashboard',
    elements: {
      dashboard: { type: 'Dashboard', children: ['leads'], slots: { filters: ['bar'] } },
      bar: { type: 'FilterBar', children: ['period'] },
      period: { type: 'DateRangeFilter', props: { value: { $bindState: '/filters/period' } } },
      leads: { type: 'Kpi', props: { label: 'Leads', results: { $state: '/results/leads_total' } } },
    },
  },
  metrics: { leads_total: { object: 'lead' } },
  filters: { period: { preset: 'qtd' }, owner: 'all' },
});

const parsed = (over: (c: ReturnType<typeof content>) => void = () => {}) => {
  const raw = content();
  over(raw);
  return reportContent.parse(raw);
};

describe('reportContent', () => {
  it('fills in what a report leaves out', () => {
    const result = parsed();
    expect(result.metrics.leads_total.date_field).toBe('created_at');
    expect(reportContent.parse({ spec: content().spec }).filters).toEqual({});
  });

  it('keeps a period as the name of a span, or as two whole days', () => {
    expect(parsed((c) => (c.filters.period = { preset: 'ytd' })).filters.period).toEqual({ preset: 'ytd' });
    const picked = { min: '2026-01-01T00:00:00.000Z', max: '2026-03-31T23:59:59.999Z' };
    expect(parsed((c) => (c.filters.period = picked as never)).filters.period).toEqual(picked);
  });

  it.each([
    ['an unknown part', (c: ReturnType<typeof content>) => ((c as Record<string, unknown>).results = {})],
    ['a span that is not a preset', (c: ReturnType<typeof content>) => (c.filters.period = { preset: 'decade' } as never)],
    ['a moment that is not a moment', (c: ReturnType<typeof content>) => (c.filters.period = { min: '1 Jan', max: '2026-01-02T00:00:00.000Z' } as never)],
    ['half a picked span', (c: ReturnType<typeof content>) => (c.filters.period = { min: '2026-01-01T00:00:00.000Z' } as never)],
    ['days where the filter writes moments', (c: ReturnType<typeof content>) => (c.filters.period = { start: '2026-01-01', end: '2026-03-31' } as never)],
    ['an element named oddly', (c: ReturnType<typeof content>) => ((c.spec.elements as Record<string, unknown>)['Dashboard!'] = { type: 'Section' })],
    ['a metric with no object', (c: ReturnType<typeof content>) => ((c.metrics as Record<string, unknown>).leads_total = {})],
    ['a metric with an unknown part', (c: ReturnType<typeof content>) => ((c.metrics.leads_total as Record<string, unknown>).start = '2026-01-01')],
    ['a segment narrowed to a field nobody segments by', (c: ReturnType<typeof content>) => ((c.metrics.leads_total as Record<string, unknown>).segment = { field: 'stage' })],
  ])('refuses %s', (_name, breaks) => {
    const raw = content();
    breaks(raw);
    expect(reportContent.safeParse(raw).success).toBe(false);
  });

  it('does not store the days, the timezone or what a segment is narrowed to', () => {
    const raw = content();
    (raw.metrics.leads_total as Record<string, unknown>).timezone = 'Asia/Kolkata';
    expect(reportContent.safeParse(raw).success).toBe(false);
  });
});

describe('reportIssues', () => {
  it('passes a report that can be read', () => expect(reportIssues(parsed())).toEqual([]));

  it('finds a tile reading a metric nobody defined', () => {
    const issues = reportIssues(parsed((c) => (c.metrics = {} as never)));
    expect(issues.map((i) => i.message)).toEqual([
      'The spec reads /results/leads_total, but no metric is called leads_total.',
    ]);
  });

  it('finds a pointer however deeply a prop holds it', () => {
    const report = parsed((c) => {
      c.spec.elements.leads.props = { series: [{ results: { $state: '/results/missing' } }] } as never;
    });
    expect(reportIssues(report).map((i) => i.message)).toContain(
      'The spec reads /results/missing, but no metric is called missing.',
    );
  });

  it.each([
    ['a root that is not there', (c: ReportContent) => (c.spec.root = 'nowhere'), 'content.spec.root'],
    ['a child that is not there', (c: ReportContent) => (c.spec.elements.dashboard.children = ['ghost']), 'content.spec.elements.dashboard'],
    ['a slot holding nothing real', (c: ReportContent) => (c.spec.elements.dashboard.slots = { filters: ['ghost'] }), 'content.spec.elements.dashboard'],
    ['nothing at all', (c: ReportContent) => (c.spec.elements = {}), 'content.spec.elements'],
    ['two breakdowns at once', (c: ReportContent) => Object.assign(c.metrics.leads_total, { group_by: 'owner_id', bucket: 'month' }), 'content.metrics.leads_total'],
  ])('finds %s', (_name, breaks, field) => {
    const report = parsed();
    breaks(report);
    expect(reportIssues(report).map((i) => i.field)).toContain(field);
  });
});

const url = process.env.TEST_DATABASE_URL;

// Real-database test; see core-data-model.spec.ts for how to set TEST_DATABASE_URL.
describe.skipIf(!url)('ReportsService', () => {
  const prisma = url ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) }) : (undefined as never);
  const suffix = Math.random().toString(36).slice(2, 8);
  let org: bigint;
  let mine: bigint;
  let theirs: bigint;
  let reports: ReportsService;

  const ctx = (userId: bigint): RequestContext => ({
    organizationId: org,
    userId,
    roles: ['member'],
    teamIds: [],
    requestId: `t-${suffix}`,
    actorType: 'USER',
  });

  beforeAll(async () => {
    await prisma.$connect();
    org = (await prisma.organization.create({ data: { name: 'Reports', slug: `rp-${suffix}` } })).id;
    mine = (await prisma.user.create({ data: { name: 'mine', email: `rp-mine-${suffix}@example.com` } })).id;
    theirs = (await prisma.user.create({ data: { name: 'theirs', email: `rp-theirs-${suffix}@example.com` } })).id;
    reports = new ReportsService({
      withTenant: <T>(tenant: TenantContext, fn: (tx: TenantTransaction) => Promise<T>) => runInTenant(prisma, tenant, fn),
    } as unknown as PrismaService);
  });

  afterAll(async () => {
    if (!url) return;
    await prisma.organization.deleteMany({ where: { id: org } });
    await prisma.user.deleteMany({ where: { id: { in: [mine, theirs] } } });
    await prisma.$disconnect();
  });

  const save = (userId = mine, title = 'Sales overview') => reports.create(ctx(userId), { title, content: content() });

  it('saves a report and reads it back', async () => {
    const saved = await save();
    expect(saved).toMatchObject({ title: 'Sales overview', type: 'sales_report', version: '1' });
    const read = await reports.get(ctx(mine), saved.id);
    expect(read.content).toEqual(saved.content);
  });

  it('stores the question and no numbers', async () => {
    const saved = await save();
    expect(JSON.stringify(saved.content)).not.toMatch(/"results":\s*\[/);
    expect((saved.content as ReportContent).metrics.leads_total).toEqual({ object: 'lead', date_field: 'created_at' });
  });

  it('makes a new version for every content edit, and none for a rename', async () => {
    const saved = await save();
    const edited = await reports.update(ctx(mine), saved.id, {
      content: { ...content(), filters: { period: { preset: 'ytd' } } },
    });
    expect(edited.version).toBe('2');
    expect((edited.content as ReportContent).filters.period).toEqual({ preset: 'ytd' });

    const renamed = await reports.update(ctx(mine), saved.id, { title: 'Pipeline' });
    expect(renamed).toMatchObject({ title: 'Pipeline', version: '2' });
  });

  it('refuses a report that could not be read back', async () => {
    const broken = { ...content(), metrics: {} };
    await expect(reports.create(ctx(mine), { title: 'Broken', content: broken })).rejects.toMatchObject({
      response: { code: 'VALIDATION_FAILED' },
    });
  });

  it('refuses a change that would break a saved report', async () => {
    const saved = await save();
    await expect(
      reports.update(ctx(mine), saved.id, { content: { ...content(), metrics: {} } }),
    ).rejects.toMatchObject({ response: { code: 'VALIDATION_FAILED' } });
    expect((await reports.get(ctx(mine), saved.id)).version).toBe('1');
  });

  it('is read and changed by anyone in the organization, whoever made it', async () => {
    const saved = await save(theirs);
    expect((await reports.get(ctx(mine), saved.id)).title).toBe('Sales overview');
    const renamed = await reports.update(ctx(mine), saved.id, { title: 'Ours now' });
    expect(renamed.title).toBe('Ours now');
  });

  it('is nothing to read under an id that is not one', async () => {
    await expect(reports.get(ctx(mine), 'not-an-id')).rejects.toMatchObject({ status: 404 });
  });
});
