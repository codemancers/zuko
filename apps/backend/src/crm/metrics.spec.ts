import { describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { config } from 'dotenv';
import { afterAll, beforeAll } from 'vitest';
import { PrismaService } from '../prisma/prisma.service';
import { AssociationsService } from './associations.service';
import type { RequestContext } from './context';
import { CrmError } from './errors';
import { RecordFilesService } from './record-files.service';
import { RecordsQueryService } from './records-query.service';
import { RecordsService } from './records.service';
import { SchemaService } from './schema.service';

import type { FieldDef } from './field-types';
import {
  bucketSql,
  bucketsSql,
  instantSql,
  isDay,
  isTimeZone,
  withinSql,
  withPrevious,
  withPreviousPeriods,
  type MetricRow,
} from './metrics';

const field = (over: Partial<FieldDef> & Pick<FieldDef, 'name' | 'type'>): FieldDef => ({
  required: false,
  isUnique: false,
  filterable: true,
  readOnly: false,
  sensitive: false,
  maxLength: null,
  config: {},
  ...over,
});

const fields = [
  field({ name: 'closed_at', type: 'TIMESTAMP' }),
  field({ name: 'locked_at', type: 'TIMESTAMP', filterable: false }),
  field({ name: 'name', type: 'TEXT' }),
];

describe('a day a report counts from', () => {
  it('takes a real calendar day', () => {
    expect(isDay('2026-12-22')).toBe(true);
    expect(isDay('2024-02-29')).toBe(true); // a leap year has one
  });

  it('refuses a day that does not exist', () => {
    expect(isDay('2026-02-31')).toBe(false);
    expect(isDay('2026-13-01')).toBe(false);
    expect(isDay('2025-02-29')).toBe(false); // 2025 is not a leap year
  });

  it('refuses anything that is not a day', () => {
    expect(isDay('22-12-2026')).toBe(false);
    expect(isDay('2026-12-22T00:00:00Z')).toBe(false);
    expect(isDay('')).toBe(false);
    expect(isDay(20261222)).toBe(false);
    expect(isDay(null)).toBe(false);
  });
});

describe('a timezone a report is read in', () => {
  it('takes a name the system knows', () => {
    for (const zone of [
      'Asia/Kolkata',
      'America/New_York',
      'UTC',
      'Europe/London',
      'America/Argentina/Buenos_Aires',
    ]) {
      expect(isTimeZone(zone)).toBe(true);
    }
  });

  it('refuses a bare offset, which does not know when the clocks change', () => {
    expect(isTimeZone('+05:30')).toBe(false);
    expect(isTimeZone('-0500')).toBe(false);
  });

  it('refuses anything else', () => {
    expect(isTimeZone('Mars/Olympus')).toBe(false);
    expect(isTimeZone('')).toBe(false);
    expect(isTimeZone(undefined)).toBe(false);
  });
});

describe('the column a report counts over', () => {
  it('tells a system column that it holds UTC', () => {
    const sql = instantSql('created_at', fields);
    expect('code' in sql).toBe(false);
    if ('code' in sql) return;
    expect(sql.sql).toContain(`AT TIME ZONE 'UTC'`);
    expect(sql.sql).toContain('created_at');
  });

  it('takes a date field of the object, bound as a parameter', () => {
    const sql = instantSql('closed_at', fields);
    if ('code' in sql) throw new Error(sql.message);
    expect(sql.sql).toContain('->>');
    // The property name is bound, never spliced into the statement.
    expect(sql.sql).not.toContain('closed_at');
    expect(sql.values).toContain('closed_at');
  });

  it('refuses a field that holds no date', () => {
    const refused = instantSql('name', fields);
    expect('code' in refused && refused.code).toBe('INVALID_FIELD');
    expect('code' in refused && refused.message).toContain('does not hold a date');
  });

  it('refuses a field nobody made filterable, as a list filter would', () => {
    expect('code' in instantSql('locked_at', fields)).toBe(true);
  });

  it('refuses a field the object does not have', () => {
    expect('code' in instantSql('nonsense', fields)).toBe(true);
  });
});

describe('the span a report counts over', () => {
  const instant = { sql: 'r."created_at"', values: [], strings: [] } as never;

  it('runs from the first moment of a day to the first moment of the day after', () => {
    const sql = withinSql(instant, '2026-12-01', '2026-12-22', 'Asia/Kolkata');
    // An exclusive upper bound keeps the last moment of the last day, which <= would drop.
    expect(sql.sql).toContain('>=');
    expect(sql.sql).toContain('<');
    expect(sql.sql).not.toContain('<=');
    expect(sql.sql).toContain("interval '1 day'");
  });

  it('binds the days and the timezone rather than writing them into the statement', () => {
    const sql = withinSql(instant, '2026-12-01', '2026-12-22', 'Asia/Kolkata');
    expect(sql.values).toContain('2026-12-01');
    expect(sql.values).toContain('2026-12-22');
    expect(sql.values).toContain('Asia/Kolkata');
    expect(sql.sql).not.toContain('Kolkata');
  });
});

describe('the periods a span is cut into', () => {
  const instant = { sql: 'r."created_at"', values: [], strings: [] } as never;

  it('reads a period in the reader’s timezone, not the server’s', () => {
    const sql = bucketSql(instant, 'month', 'Asia/Kolkata');
    expect(sql.sql).toContain('date_trunc');
    expect(sql.sql).toContain('AT TIME ZONE');
    expect(sql.values).toContain('Asia/Kolkata');
    expect(sql.values).toContain('month');
  });

  it('writes a month by its month and a day or week by the day it begins', () => {
    expect(bucketSql(instant, 'month', 'UTC').values).toContain('YYYY-MM');
    expect(bucketSql(instant, 'day', 'UTC').values).toContain('YYYY-MM-DD');
    expect(bucketSql(instant, 'week', 'UTC').values).toContain('YYYY-MM-DD');
  });

  it('walks every period in the span, so a quiet one is still a period', () => {
    const sql = bucketsSql('month', '2026-07-01', '2026-12-31', 'UTC');
    expect(sql.sql).toContain('generate_series');
    expect(sql.values).toContain('2026-07-01');
    expect(sql.values).toContain('2026-12-31');
  });
});

const row = (key: string | null, value: number, label = key ?? ''): MetricRow => ({
  series: 'Deal',
  key,
  label,
  value,
});

describe('the same rows, counted again over the days before', () => {
  it('matches a row to the one before it by key, not by what it is called', () => {
    // Someone's name can change between one period and the next; their id does not.
    const now = [{ ...row('7', 12), label: 'Priya Nair' }];
    const before = [{ ...row('7', 9), label: 'Priya Kumar' }];
    expect(withPrevious(now, before)).toEqual([
      { series: 'Deal', key: '7', label: 'Priya Nair', value: 12, previous: 9 },
    ]);
  });

  it('counts a key that is new this period as nought before', () => {
    // The earlier days were counted and held none of it, which is not the same as not counting.
    expect(withPrevious([row('new', 5)], [row('old', 3)])[0]).toMatchObject({
      key: 'new',
      value: 5,
      previous: 0,
    });
  });

  it('keeps a key that has stopped happening, at nought', () => {
    const merged = withPrevious([row('a', 5)], [row('a', 4), row('gone', 12)]);
    expect(merged).toEqual([
      { series: 'Deal', key: 'a', label: 'a', value: 5, previous: 4 },
      // Priya sold twelve last month and none this month: a report exists to say so.
      { series: 'Deal', key: 'gone', label: 'gone', value: 0, previous: 12 },
    ]);
  });

  it('puts what has stopped happening below what is still happening', () => {
    const merged = withPrevious([row('a', 1), row('b', 2)], [row('gone', 99)]);
    expect(merged.map((entry) => entry.key)).toEqual(['a', 'b', 'gone']);
  });

  it('matches the row that belongs to nobody to the one before it', () => {
    expect(withPrevious([row(null, 3)], [row(null, 1)])[0]).toMatchObject({
      key: null,
      value: 3,
      previous: 1,
    });
  });

  it('has nothing to carry when nothing came before', () => {
    expect(withPrevious([row('a', 5)], [])).toEqual([
      { series: 'Deal', key: 'a', label: 'a', value: 5, previous: 0 },
    ]);
  });
});

describe('periods put against the periods before them', () => {
  const periods = (...values: number[]) => values.map((value, at) => row(`p${at}`, value));

  it('matches them by their place in the span, not by their name', () => {
    // This month against the month before, not against a month of the same name.
    const merged = withPreviousPeriods(periods(10, 20, 30), periods(1, 2, 3));
    expect(merged.map((entry) => [entry.key, entry.value, entry.previous])).toEqual([
      ['p0', 10, 1],
      ['p1', 20, 2],
      ['p2', 30, 3],
    ]);
  });

  it('leaves a period with nothing before it with nothing to compare against', () => {
    const merged = withPreviousPeriods(periods(10, 20, 30), periods(1, 2));
    expect(merged.map((entry) => entry.previous)).toEqual([1, 2, null]);
  });

  it('drops a period before that has nothing to compare to', () => {
    const merged = withPreviousPeriods(periods(10, 20), periods(1, 2, 3, 4));
    expect(merged).toHaveLength(2);
    expect(merged.map((entry) => entry.previous)).toEqual([1, 2]);
  });

  it('keeps the period each row is about', () => {
    const merged = withPreviousPeriods([row('2026-12', 10)], [row('2026-11', 4)]);
    expect(merged[0]).toMatchObject({ key: '2026-12', label: '2026-12', previous: 4 });
  });
});

config({ path: resolve(__dirname, '../../../../.env'), quiet: true });
const url = process.env.TEST_DATABASE_URL;

// Real-database test; see core-data-model.spec.ts for how to set TEST_DATABASE_URL.
describe.skipIf(!url)('counting records over a span of days', () => {
  const suffix = Math.random().toString(36).slice(2, 8);
  let prisma: PrismaService;
  let queries: RecordsQueryService;
  let org: bigint;
  let boss: bigint;
  let rep: bigint;
  let dealType: bigint;

  /** Someone reading the report: an owner sees everything, a member only their own. */
  const as = (userId: bigint, role: string): RequestContext => ({
    organizationId: org,
    userId,
    roles: [role],
    teamIds: [],
    requestId: `t-${suffix}`,
    actorType: 'USER',
  });

  /** A deal made at an instant, owned by someone. */
  const deal = (name: string, madeAt: string, owner: bigint | null, stage = 'qualifying') =>
    prisma.withTenant({ organizationId: org }, (tx) =>
      tx.objectRecord.create({
        data: {
          organizationId: org,
          objectTypeId: dealType,
          ownerId: owner,
          createdBy: boss,
          updatedBy: boss,
          createdAt: new Date(madeAt),
          properties: { name, stage },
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
    queries = new RecordsQueryService(records, schema, new AssociationsService(records, schema));

    org = (await prisma.organization.create({ data: { name: 'Metrics', slug: `mx-${suffix}` } })).id;
    boss = (await prisma.user.create({ data: { name: 'Bess', email: `boss-${suffix}@example.com` } })).id;
    rep = (await prisma.user.create({ data: { name: 'Rey', email: `rep-${suffix}@example.com` } })).id;
    // One object of its own rather than the standard ones: provisioning takes a lock that the
    // test for concurrent provisioning is timing, and these specs share a database.
    dealType = await prisma.withTenant({ organizationId: org }, async (tx) => {
      const type = await tx.objectType.create({
        data: {
          organizationId: org,
          slug: 'deal',
          label: 'Deal',
          pluralLabel: 'Deals',
          kind: 'STANDARD',
        },
      });
      await tx.fieldDefinition.createMany({
        data: [
          { organizationId: org, objectTypeId: type.id, name: 'name', label: 'Name', type: 'TEXT', filterable: true },
          { organizationId: org, objectTypeId: type.id, name: 'stage', label: 'Stage', type: 'ENUM', filterable: true },
          {
            organizationId: org,
            objectTypeId: type.id,
            name: 'expected_close_date',
            label: 'Expected close',
            type: 'TIMESTAMP',
            filterable: true,
          },
        ],
      });
      return type.id;
    });

    // Three months of deals, with October left empty on purpose.
    await deal('Sep one', '2026-09-10T10:00:00Z', boss, 'closing');
    await deal('Nov one', '2026-11-05T10:00:00Z', rep, 'qualifying');
    await deal('Nov two', '2026-11-20T10:00:00Z', rep, 'qualifying');
    await deal('Nov three', '2026-11-25T10:00:00Z', boss, 'closing');
    // Nobody owns this one.
    await deal('Orphan', '2026-11-27T10:00:00Z', null, 'qualifying');
    // Late on the 14th in UTC, which is already the 15th in Kolkata.
    await deal('Midnight', '2026-12-14T18:45:00Z', boss, 'qualifying');
  }, 60_000);

  afterAll(async () => {
    // Records hold a composite key into their object type, so they go before the organization.
    await prisma.withTenant({ organizationId: org }, async (tx) => {
      await tx.objectRecord.deleteMany({ where: { organizationId: org } });
      await tx.fieldDefinition.deleteMany({ where: { organizationId: org } });
      await tx.objectType.deleteMany({ where: { organizationId: org } });
    });
    await prisma.organization.deleteMany({ where: { id: org } });
    await prisma.user.deleteMany({ where: { id: { in: [boss, rep] } } });
    await prisma.$disconnect();
  });

  const count = (ctx: RequestContext, body: Record<string, unknown>) =>
    queries.metrics(ctx, 'deal', { timezone: 'UTC', ...body });

  describe('a total', () => {
    it('counts the records made inside the span', async () => {
      const result = await count(as(boss, 'owner'), { start: '2026-11-01', end: '2026-11-30' });
      expect(result.results).toEqual([{ series: 'Deal', key: null, label: '', value: 4 }]);
      expect(result.truncated).toBe(false);
    });

    it('leaves out what falls outside it', async () => {
      const before = await count(as(boss, 'owner'), { start: '2026-10-01', end: '2026-10-31' });
      expect(before.results[0].value).toBe(0);
    });

    it('keeps the last moment of the last day', async () => {
      // The Midnight deal is at 18:45 on the 14th in UTC.
      const upTo = await count(as(boss, 'owner'), { start: '2026-12-14', end: '2026-12-14' });
      expect(upTo.results[0].value).toBe(1);
    });
  });

  describe('a day as the reader’s timezone counts it', () => {
    it('counts a late-evening record under the next day in a timezone ahead of UTC', async () => {
      const kolkata = (start: string, end: string) =>
        count(as(boss, 'owner'), { start, end, timezone: 'Asia/Kolkata' }).then((r) => r.results[0].value);
      // 18:45Z on the 14th is 00:15 on the 15th in Kolkata.
      expect(await kolkata('2026-12-15', '2026-12-15')).toBe(1);
      expect(await kolkata('2026-12-14', '2026-12-14')).toBe(0);
    });

    it('counts it under the same day in a timezone behind UTC', async () => {
      const newYork = await count(as(boss, 'owner'), {
        start: '2026-12-14',
        end: '2026-12-14',
        timezone: 'America/New_York',
      });
      // 18:45Z is 13:45 in New York, still the 14th.
      expect(newYork.results[0].value).toBe(1);
    });
  });

  describe('counted by period', () => {
    it('gives every period in the span, so a quiet month is a nought and not a gap', async () => {
      const months = await count(as(boss, 'owner'), {
        start: '2026-09-01',
        end: '2026-11-30',
        bucket: 'month',
      });
      expect(months.results).toEqual([
        { series: 'Deal', key: '2026-09', label: '2026-09', value: 1 },
        { series: 'Deal', key: '2026-10', label: '2026-10', value: 0 },
        { series: 'Deal', key: '2026-11', label: '2026-11', value: 4 },
      ]);
    });

    it('names a day and a week by the day they begin, and a week begins on a Monday', async () => {
      const days = await count(as(boss, 'owner'), {
        start: '2026-11-05',
        end: '2026-11-06',
        bucket: 'day',
      });
      expect(days.results.map((row) => row.key)).toEqual(['2026-11-05', '2026-11-06']);

      const weeks = await count(as(boss, 'owner'), {
        start: '2026-11-05',
        end: '2026-11-20',
        bucket: 'week',
      });
      // 5 November 2026 is a Thursday; its week begins on Monday the 2nd.
      expect(weeks.results[0].key).toBe('2026-11-02');
      expect(weeks.results.reduce((total, row) => total + (row.value ?? 0), 0)).toBe(2);
    });
  });

  describe('counted by a field', () => {
    it('counts by the values a field holds', async () => {
      const stages = await count(as(boss, 'owner'), {
        start: '2026-09-01',
        end: '2026-11-30',
        group_by: 'stage',
      });
      expect(stages.results).toEqual([
        { series: 'Deal', key: 'qualifying', label: 'qualifying', value: 3 },
        { series: 'Deal', key: 'closing', label: 'closing', value: 2 },
      ]);
    });

    it('counts by who owns them, naming people by their name and nobody by nothing', async () => {
      const owners = await count(as(boss, 'owner'), {
        start: '2026-11-01',
        end: '2026-11-30',
        group_by: 'owner_id',
      });
      // Most first, and on equal counts the records belonging to nobody come before a named owner.
      expect(owners.results).toEqual([
        { series: 'Deal', key: String(rep), label: 'Rey', value: 2 },
        // The deal nobody owns: a null key, and no name to show.
        { series: 'Deal', key: null, label: '', value: 1 },
        { series: 'Deal', key: String(boss), label: 'Bess', value: 1 },
      ]);
    });
  });

  describe('what the reader is allowed to see', () => {
    it('counts only the records in a member’s own scope', async () => {
      const everything = await count(as(boss, 'owner'), { start: '2026-11-01', end: '2026-11-30' });
      const theirs = await count(as(rep, 'member'), { start: '2026-11-01', end: '2026-11-30' });
      expect(everything.results[0].value).toBe(4);
      // A member reads their own records: two of the four are theirs.
      expect(theirs.results[0].value).toBe(2);
    });

    it('narrows every shape of count, not just the total', async () => {
      const theirs = await count(as(rep, 'member'), {
        start: '2026-11-01',
        end: '2026-11-30',
        group_by: 'owner_id',
      });
      expect(theirs.results).toEqual([{ series: 'Deal', key: String(rep), label: 'Rey', value: 2 }]);
    });
  });

  describe('what it refuses', () => {
    const refused = async (body: Record<string, unknown>) => {
      try {
        await count(as(boss, 'owner'), body);
      } catch (error) {
        return (error as CrmError).errors.map((e) => `${e.field}:${e.code}`);
      }
      return [];
    };

    it('refuses days that are not days', async () => {
      expect(await refused({ start: '2026-02-31', end: '2026-03-01' })).toContain(
        'start:INVALID_FIELD',
      );
      expect(await refused({ start: 'yesterday', end: '2026-03-01' })).toContain(
        'start:INVALID_FIELD',
      );
    });

    it('refuses a span that ends before it begins', async () => {
      expect(await refused({ start: '2026-11-30', end: '2026-11-01' })).toContain(
        'start:INVALID_FIELD',
      );
    });

    it('refuses a timezone it does not know', async () => {
      expect(await refused({ start: '2026-11-01', end: '2026-11-30', timezone: 'Mars/Olympus' })).toContain(
        'timezone:INVALID_FIELD',
      );
    });

    it('refuses one end of a comparison without the other', async () => {
      expect(
        await refused({ start: '2026-11-01', end: '2026-11-30', previous_start: '2026-10-02' }),
      ).toContain('previous_end:INVALID_FIELD');
    });

    it('refuses counting over a field that holds no date', async () => {
      expect(await refused({ start: '2026-11-01', end: '2026-11-30', date_field: 'name' })).toContain(
        'name:INVALID_FIELD',
      );
    });

    it('refuses being asked for a field and a period at once', async () => {
      expect(
        await refused({ start: '2026-11-01', end: '2026-11-30', group_by: 'stage', bucket: 'month' }),
      ).toContain('bucket:INVALID_FIELD');
    });
  });

  describe('against the days before', () => {
    it('carries what the days before held, for a total', async () => {
      const compared = await count(as(boss, 'owner'), {
        start: '2026-12-01',
        end: '2026-12-31',
        previous_start: '2026-11-01',
        previous_end: '2026-11-30',
      });
      // One deal in December, four in November.
      expect(compared.results).toEqual([
        { series: 'Deal', key: null, label: '', value: 1, previous: 4 },
      ]);
    });

    it('carries nought when the days before were counted and held none', async () => {
      const compared = await count(as(boss, 'owner'), {
        start: '2026-11-01',
        end: '2026-11-30',
        previous_start: '2026-10-01',
        previous_end: '2026-10-31',
      });
      expect(compared.results[0]).toMatchObject({ value: 4, previous: 0 });
    });

    it('claims no previous at all when no days before were asked for', async () => {
      const alone = await count(as(boss, 'owner'), { start: '2026-11-01', end: '2026-11-30' });
      expect(alone.results[0].previous).toBeUndefined();
    });

    it('keeps an owner who has stopped, at nought', async () => {
      // Rey owned two deals in November and none in December.
      const owners = await count(as(boss, 'owner'), {
        start: '2026-12-01',
        end: '2026-12-31',
        previous_start: '2026-11-01',
        previous_end: '2026-11-30',
        group_by: 'owner_id',
      });
      const rows = owners.results.map((entry) => [entry.key, entry.value, entry.previous]);
      expect(rows).toContainEqual([String(rep), 0, 2]);
      expect(rows).toContainEqual([String(boss), 1, 1]);
    });

    it('puts periods against the periods before them, by their place in the span', async () => {
      const months = await count(as(boss, 'owner'), {
        start: '2026-11-01',
        end: '2026-12-31',
        previous_start: '2026-09-01',
        previous_end: '2026-10-31',
        bucket: 'month',
      });
      // November and December, against September and October.
      expect(months.results.map((entry) => [entry.key, entry.value, entry.previous])).toEqual([
        ['2026-11', 4, 1],
        ['2026-12', 1, 0],
      ]);
    });

    it('leaves a period with nothing before it with nothing to compare against', async () => {
      const months = await count(as(boss, 'owner'), {
        start: '2026-10-01',
        end: '2026-12-31',
        previous_start: '2026-09-01',
        previous_end: '2026-09-30',
        bucket: 'month',
      });
      expect(months.results.map((entry) => entry.previous)).toEqual([1, null, null]);
    });
  });

  describe('narrowed to one segment', () => {
    it('counts only what one owner owns', async () => {
      const theirs = await count(as(boss, 'owner'), {
        start: '2026-11-01',
        end: '2026-11-30',
        segment: { field: 'owner', value: String(rep) },
      });
      expect(theirs.results[0].value).toBe(2);
    });

    it('narrows a grouped count too', async () => {
      const stages = await count(as(boss, 'owner'), {
        start: '2026-11-01',
        end: '2026-11-30',
        group_by: 'stage',
        segment: { field: 'owner', value: String(rep) },
      });
      expect(stages.results).toEqual([
        { series: 'Deal', key: 'qualifying', label: 'qualifying', value: 2 },
      ]);
    });

    it('narrows the days before by the same segment', async () => {
      const compared = await count(as(boss, 'owner'), {
        start: '2026-12-01',
        end: '2026-12-31',
        previous_start: '2026-11-01',
        previous_end: '2026-11-30',
        segment: { field: 'owner', value: String(rep) },
      });
      expect(compared.results[0]).toMatchObject({ value: 0, previous: 2 });
    });

    it('says so when the records it counts are not held under that segment', async () => {
      // A deal has no source field: only prospects and leads do.
      const refused = async (field: string) => {
        try {
          await count(as(boss, 'owner'), {
            start: '2026-11-01',
            end: '2026-11-30',
            segment: { field, value: 'anything' },
          });
        } catch (error) {
          return (error as CrmError).errors[0];
        }
        return undefined;
      };
      const bySource = await refused('source');
      expect(bySource?.field).toBe('segment');
      expect(bySource?.message).toContain('not counted under a source');

      const byCampaign = await refused('campaign');
      expect(byCampaign?.message).toContain('not counted under a campaign');
    });
  });

  describe('a date field of the object', () => {
    it('counts over it instead of when the record was made', async () => {
      await prisma.withTenant({ organizationId: org }, (tx) =>
        tx.objectRecord.updateMany({
          where: { organizationId: org, objectTypeId: dealType },
          data: { properties: { name: 'Closing soon', stage: 'closing', expected_close_date: '2027-03-15T00:00:00Z' } },
        }),
      );
      const byClose = await count(as(boss, 'owner'), {
        start: '2027-03-01',
        end: '2027-03-31',
        date_field: 'expected_close_date',
      });
      expect(byClose.results[0].value).toBe(6);
    });
  });
});
