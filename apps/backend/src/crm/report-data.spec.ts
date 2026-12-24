import { resolve } from 'node:path';
import { config } from 'dotenv';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../prisma/prisma.service';
import { AssociationsService } from './associations.service';
import type { RequestContext } from './context';
import { RecordFilesService } from './record-files.service';
import { RecordsQueryService } from './records-query.service';
import { RecordsService } from './records.service';
import { ReportDataService, withinBudget } from './report-data.service';
import { ReportsService } from './reports.service';
import { SchemaService } from './schema.service';

config({ path: resolve(__dirname, '../../../../.env'), quiet: true });
const url = process.env.TEST_DATABASE_URL;

describe('the time a number is given', () => {
  it('answers when it comes back in time', async () => {
    await expect(withinBudget(Promise.resolve(7), 50)).resolves.toBe(7);
  });

  it('gives up on one that does not', async () => {
    await expect(withinBudget(new Promise(() => {}), 10)).rejects.toMatchObject({
      response: { code: 'METRIC_TIMEOUT' },
      status: 504,
    });
  });

  it('keeps the failure of one that fails on its own', async () => {
    await expect(withinBudget(Promise.reject(new Error('no')), 50)).rejects.toThrow('no');
  });
});

/** A report counting deals: one total, one by month, one by owner. */
const content = () => ({
  spec: {
    root: 'dashboard',
    elements: {
      dashboard: { type: 'Dashboard', children: ['made', 'by-month', 'by-owner'] },
      made: { type: 'Kpi', props: { label: 'Deals', results: { $state: '/results/deals_made' } } },
      'by-month': { type: 'TimeSeries', props: { results: { $state: '/results/deals_by_month' } } },
      'by-owner': { type: 'Leaderboard', props: { results: { $state: '/results/deals_by_owner' } } },
    },
  },
  metrics: {
    deals_made: { object: 'deal', series: 'Deals' },
    deals_by_month: { object: 'deal', bucket: 'month', series: 'Deals' },
    deals_by_owner: { object: 'deal', group_by: 'owner_id', series: 'Deals' },
  },
  filters: { period: { preset: 'mtd' } },
});

const november = { start: '2026-11-01', end: '2026-11-30', timezone: 'UTC' };

// Real-database test; see core-data-model.spec.ts for how to set TEST_DATABASE_URL.
describe.skipIf(!url)('the numbers a saved report shows', () => {
  const suffix = Math.random().toString(36).slice(2, 8);
  let prisma: PrismaService;
  let reports: ReportsService;
  let data: ReportDataService;
  let org: bigint;
  let boss: bigint;
  let rep: bigint;
  let dealType: bigint;
  let bossReport: string;
  let repReport: string;

  const as = (userId: bigint, role: string): RequestContext => ({
    organizationId: org,
    userId,
    roles: [role],
    teamIds: [],
    requestId: `t-${suffix}`,
    actorType: 'USER',
  });

  const deal = (name: string, madeAt: string, owner: bigint | null) =>
    prisma.withTenant({ organizationId: org }, (tx) =>
      tx.objectRecord.create({
        data: {
          organizationId: org,
          objectTypeId: dealType,
          ownerId: owner,
          createdBy: boss,
          updatedBy: boss,
          createdAt: new Date(madeAt),
          properties: { name },
        },
      }),
    );

  beforeAll(async () => {
    const previous = process.env.DATABASE_URL;
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    process.env.DATABASE_URL = previous;

    const schema = new SchemaService(prisma);
    const records = new RecordsService(prisma, schema, new RecordFilesService());
    const queries = new RecordsQueryService(records, schema, new AssociationsService(records, schema));
    reports = new ReportsService(prisma);
    data = new ReportDataService(reports, queries);

    org = (await prisma.organization.create({ data: { name: 'Report data', slug: `rd-${suffix}` } })).id;
    boss = (await prisma.user.create({ data: { name: 'Bess', email: `rd-boss-${suffix}@example.com` } })).id;
    rep = (await prisma.user.create({ data: { name: 'Rey', email: `rd-rep-${suffix}@example.com` } })).id;

    dealType = await prisma.withTenant({ organizationId: org }, async (tx) => {
      const type = await tx.objectType.create({
        data: { organizationId: org, slug: 'deal', label: 'Deal', pluralLabel: 'Deals', kind: 'STANDARD' },
      });
      await tx.fieldDefinition.create({
        data: { organizationId: org, objectTypeId: type.id, name: 'name', label: 'Name', type: 'TEXT', filterable: true },
      });
      return type.id;
    });

    await deal('Oct one', '2026-10-20T10:00:00Z', boss);
    await deal('Nov one', '2026-11-05T10:00:00Z', rep);
    await deal('Nov two', '2026-11-20T10:00:00Z', rep);
    await deal('Nov three', '2026-11-25T10:00:00Z', boss);

    bossReport = (await reports.create(as(boss, 'owner'), { title: 'Deals', content: content() })).id;
    repReport = (await reports.create(as(rep, 'member'), { title: 'My deals', content: content() })).id;
  }, 60_000);

  afterAll(async () => {
    await prisma.withTenant({ organizationId: org }, async (tx) => {
      await tx.report.deleteMany({ where: { organizationId: org } });
      await tx.objectRecord.deleteMany({ where: { organizationId: org } });
      await tx.fieldDefinition.deleteMany({ where: { organizationId: org } });
      await tx.objectType.deleteMany({ where: { organizationId: org } });
    });
    await prisma.organization.deleteMany({ where: { id: org } });
    await prisma.user.deleteMany({ where: { id: { in: [boss, rep] } } });
    await prisma.$disconnect();
  });

  beforeEach(() => ReportDataService.forget());

  const read = (ctx: RequestContext, id: string, body: Record<string, unknown> = november) =>
    data.read(ctx, id, body);

  it('answers every metric the report shows', async () => {
    const answer = await read(as(boss, 'owner'), bossReport);
    expect(Object.keys(answer.results).sort()).toEqual(['deals_by_month', 'deals_by_owner', 'deals_made']);
    expect(answer.failed).toBeUndefined();
    expect((answer.results.deals_made as { results: { value: number }[] }).results[0].value).toBe(3);
  });

  it('counts the days before when it is asked to compare', async () => {
    const answer = await read(as(boss, 'owner'), bossReport, {
      ...november,
      previous_start: '2026-10-02',
      previous_end: '2026-10-31',
    });
    const made = (answer.results.deals_made as { results: { value: number; previous?: number }[] }).results[0];
    expect(made.value).toBe(3);
    expect(made.previous).toBe(1);
  });

  it('counts what the reader may see, not what the report could show', async () => {
    const all = await read(as(boss, 'owner'), bossReport);
    const theirs = await read(as(rep, 'member'), repReport);
    const total = (answer: Awaited<ReturnType<typeof read>>) =>
      (answer.results.deals_made as { results: { value: number }[] }).results[0].value;
    expect(total(all)).toBe(3);
    // The same report, read by someone who sees only their own: two of the three.
    expect(total(theirs)).toBe(2);
  });

  it('remembers an answer for the same reader, report and filters', async () => {
    expect((await read(as(boss, 'owner'), bossReport)).cached).toBe(false);
    expect((await read(as(boss, 'owner'), bossReport)).cached).toBe(true);
  });

  it('does not hand one reader another reader’s numbers from the same report', async () => {
    const total = (answer: Awaited<ReturnType<typeof read>>) =>
      (answer.results.deals_made as { results: { value: number }[] }).results[0].value;
    const theirs = await read(as(boss, 'owner'), bossReport);
    const mine = await read(as(rep, 'member'), bossReport);
    expect(mine.cached).toBe(false);
    expect(total(theirs)).toBe(3);
    expect(total(mine)).toBe(2);
  });

  it('counts again for other days', async () => {
    await read(as(boss, 'owner'), bossReport);
    const october = await read(as(boss, 'owner'), bossReport, { start: '2026-10-01', end: '2026-10-31', timezone: 'UTC' });
    expect(october.cached).toBe(false);
    expect((october.results.deals_made as { results: { value: number }[] }).results[0].value).toBe(1);
  });

  it('counts again once the report itself has changed', async () => {
    await read(as(boss, 'owner'), bossReport);
    await reports.update(as(boss, 'owner'), bossReport, { content: content() });
    expect((await read(as(boss, 'owner'), bossReport)).cached).toBe(false);
  });

  it('runs only the metrics it is asked for', async () => {
    const answer = await read(as(boss, 'owner'), bossReport, { ...november, metrics: ['deals_made'] });
    expect(Object.keys(answer.results)).toEqual(['deals_made']);
  });

  it('answers the rest when one number cannot be worked out', async () => {
    const broken = await reports.create(as(boss, 'owner'), {
      title: 'Half broken',
      content: {
        ...content(),
        metrics: { ...content().metrics, deals_by_nothing: { object: 'deal', group_by: 'not_a_field' } },
      },
    });
    const answer = await read(as(boss, 'owner'), broken.id);
    expect(Object.keys(answer.results).sort()).toEqual(['deals_by_month', 'deals_by_owner', 'deals_made']);
    expect(answer.failed?.deals_by_nothing.code).toBe('VALIDATION_FAILED');
    // A part-answered read is not worth remembering.
    expect((await read(as(boss, 'owner'), broken.id)).cached).toBe(false);
  });

  it('says so when asked for a metric the report does not have', async () => {
    await expect(read(as(boss, 'owner'), bossReport, { ...november, metrics: ['made_up'] })).rejects.toMatchObject({
      response: { code: 'NO_SUCH_METRIC' },
    });
  });

  it('counts a report someone else made, under the reader’s own scopes', async () => {
    const answer = await read(as(rep, 'member'), bossReport);
    expect((answer.results.deals_made as { results: { value: number }[] }).results[0].value).toBe(2);
  });

  it.each([
    ['no days', { timezone: 'UTC' }],
    ['no timezone', { start: '2026-11-01', end: '2026-11-30' }],
    ['a day that is not a day', { ...november, start: 'November' }],
    ['something it does not take', { ...november, preset: 'mtd' }],
  ])('refuses a read with %s', async (_name, body) => {
    await expect(read(as(boss, 'owner'), bossReport, body)).rejects.toMatchObject({
      response: { code: 'VALIDATION_FAILED' },
    });
  });
});
