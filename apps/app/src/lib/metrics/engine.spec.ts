import { beforeEach, describe, expect, it } from 'vitest';
import type { Metric } from '@zuko/metrics';
import { definitionOf, monthsBack, run, type Reader } from './engine';

// Every test here is a bug that shipped once. The numbers in them are the
// numbers that were wrong at the time.

const calls: { name: string; args: Record<string, unknown> }[] = [];
let replies: Record<string, unknown>[] = [];
// The schema answers out of band rather than from the queue: a chart asks for
// it whenever it checks what it may put on an axis, and threading it through
// every reply order would say nothing about the behaviour under test.
let schema: {
  name: string;
  label?: string;
  type: string;
  config?: { options?: string[] };
}[] = [];

const next = <T>(fallback: T): T => (replies.shift() as T) ?? fallback;

const reader: Reader = {
  async count(object, groups) {
    calls.push({ name: 'count', args: { object, filter_groups: groups } });
    return (next<{ count?: number }>({ count: 0 }).count ?? 0) as number;
  },
  async facets(object, field, groups) {
    calls.push({ name: 'facets', args: { object, field, filter_groups: groups } });
    return next<{ results: { value: string; count: number }[]; truncated?: boolean }>({
      results: [],
    });
  },
  async describe(object) {
    calls.push({ name: 'describe', args: { object } });
    return { fields: schema };
  },
};

beforeEach(() => {
  calls.length = 0;
  replies = [];
  schema = [];
});

/** Every filter sent to zuko, flattened, in call order. */
const filtersSent = () =>
  calls.flatMap((c) =>
    ((c.args.filter_groups as { filters: Record<string, unknown>[] }[]) ?? []).flatMap(
      (g) => g.filters,
    ),
  );

describe('scope', () => {
  it('turns each condition into the operator zuko expects', async () => {
    const metric: Metric = {
      name: 'Shapes',
      object: 'prospect',
      needs: ['status'],
      scope: [
        { field: 'campaigns', op: 'present' },
        { field: 'status', op: 'in', values: ['active', 'paused'] },
        { field: 'source', op: 'not', value: 'Apollo saved data import' },
        { field: 'email', op: 'absent' },
      ],
    };
    replies = [{ count: 100 }, { count: 10 }];

    await run(metric, { reader });

    expect(filtersSent().slice(0, 4)).toEqual([
      { field_path: 'campaigns', operator: 'IS_NOT_NULL' },
      { field_path: 'status', operator: 'IN', values: ['active', 'paused'] },
      {
        field_path: 'source',
        operator: 'NOT_EQUALS',
        value: 'Apollo saved data import',
      },
      { field_path: 'email', operator: 'IS_NULL' },
    ]);
  });

  it('sends conditions as one AND group, because separate groups are ORed', async () => {
    const metric: Metric = {
      name: 'Two conditions',
      object: 'prospect',
      needs: ['status'],
      scope: [
        { field: 'campaigns', op: 'present' },
        { field: 'status', op: 'in', values: ['new'] },
      ],
    };
    replies = [{ count: 10 }, { count: 0 }];

    await run(metric, { reader });

    // The first call is the schema lookup that resolves field labels.
    const counted = calls.find((c) => c.name === 'count')!;
    const groups = counted.args.filter_groups as {
      logical_operator: string;
    }[];
    expect(groups).toHaveLength(1);
    expect(groups[0]!.logical_operator).toBe('AND');
  });
});

describe('coverage', () => {
  it('measures the field inside the scope, not across the whole object', async () => {
    // This read 1% beside a task that said 43%: the same field, measured
    // against two different denominators.
    const metric: Metric = {
      name: 'Engaged vs closed-out prospects',
      object: 'prospect',
      needs: ['status'],
      scope: [{ field: 'reverse:task_prospect', op: 'present' }],
      scopeLabel: "prospects we're working",
      dimension: { kind: 'value', field: 'status' },
    };
    replies = [
      { count: 100 }, // in scope
      { count: 57 }, // of those, no status
      { results: [{ value: 'contacted', count: 34 }] },
    ];

    const result = await run(metric, { reader });

    expect(result.population).toEqual({
      count: 100,
      label: "prospects we're working",
    });
    expect(result.coverage).toBe(43);
    expect(result.verdict).toBe('weak');
    expect(result.caveat).toContain('43%');
  });

  it('judges a metric on its weakest field, not the average of them', async () => {
    const metric: Metric = {
      name: 'Two fields',
      object: 'campaign',
      needs: ['name', 'start_date'],
    };
    replies = [{ count: 100 }, { count: 0 }, { count: 60 }];

    const result = await run(metric, { reader });

    expect(result.coverage).toBe(40);
    expect(result.caveat).toContain('start date');
  });

  it('calls a metric with nothing filled in impossible, and draws nothing', async () => {
    const metric: Metric = {
      name: 'Empty',
      object: 'campaign',
      needs: ['start_date'],
      dimension: { kind: 'month', field: 'start_date' },
    };
    replies = [{ count: 19 }, { count: 19 }];

    const result = await run(metric, { reader });

    expect(result.verdict).toBe('impossible');
    expect(result.rows).toEqual([]);
    expect(result.blockedBy).toBe('no record has a start date');
  });
});

describe('months', () => {
  it('runs oldest first and covers whole months', () => {
    const months = monthsBack(3, new Date('2026-12-11T00:00:00Z'));

    expect(months.map((m) => m.label)).toEqual(['Oct 2026', 'Nov 2026', 'Dec 2026']);
    expect(months[1]).toMatchObject({
      from: '2026-11-01',
      to: '2026-11-30',
      month: '2026-11',
    });
  });

  it('crosses a year boundary', () => {
    const months = monthsBack(2, new Date('2027-01-15T00:00:00Z'));

    expect(months.map((m) => m.month)).toEqual(['2026-12', '2027-01']);
  });

  it('includes the last day of the month', async () => {
    // A bare end date means midnight, so "1 Nov to 30 Nov" stopped at the
    // first instant of the 30th. Sixteen prospects were missing from November.
    const metric: Metric = {
      name: 'Created',
      object: 'prospect',
      needs: ['created_at'],
      dimension: { kind: 'month', field: 'created_at', months: 1 },
    };
    replies = [{ count: 300 }, { count: 0 }, { count: 87 }];

    await run(metric, { reader });

    const span = filtersSent().find((f) => f.operator === 'BETWEEN') as {
      values: [string, string];
    };
    expect(span.values[1]).toMatch(/T23:59:59\.999Z$/);
  });
});

describe('grouping by value', () => {
  it('refuses a truncated count rather than drawing a short list', async () => {
    // count_by_field caps its list. It once reported 999 populated emails out
    // of 9,561 prospects, and the chart looked complete.
    const metric: Metric = {
      name: 'Per campaign',
      object: 'prospect',
      needs: ['campaigns'],
      dimension: { kind: 'value', field: 'campaigns' },
    };
    replies = [{ count: 882 }, { count: 0 }, { results: [], truncated: true }];

    await expect(run(metric, { reader })).rejects.toThrow(/too many distinct values/);
  });

  it('labels a link by its name, not its id', async () => {
    const metric: Metric = {
      name: 'Per campaign',
      object: 'prospect',
      needs: ['campaigns'],
      dimension: { kind: 'value', field: 'campaigns' },
      measure: 'Prospects',
    };
    replies = [
      { count: 882 },
      { count: 0 },
      { results: [{ value: '368', label: 'Fintech series 1', count: 362 }] },
    ];

    const result = await run(metric, { reader });

    expect(result.rows[0]!.label).toBe('Fintech series 1');
  });

  it('drops the empty bucket, which is a gap rather than a value', async () => {
    const metric: Metric = {
      name: 'By status',
      object: 'prospect',
      needs: ['status'],
      dimension: { kind: 'value', field: 'status' },
    };
    replies = [
      { count: 125 },
      { count: 82 },
      {
        results: [
          { value: null, count: 82 },
          { value: 'contacted', count: 34 },
        ],
      },
    ];

    const result = await run(metric, { reader });

    expect(result.rows.map((r) => r.label)).toEqual(['contacted']);
  });
});

describe('the definition line', () => {
  it('does not name the records twice when the scope already does', () => {
    // Read as "prospects prospects with at least one task" on the page.
    const metric: Metric = {
      name: 'Connection type per month',
      object: 'prospect',
      needs: ['connection_type'],
      scope: [{ field: 'tasks', op: 'present', as: 'prospects with at least one task' }],
      dimension: { kind: 'month', field: 'created_at' },
    };

    expect(definitionOf(metric)).toBe(
      'prospects with at least one task, by created at per month',
    );
  });

  it('states the scope in words a reader can check', () => {
    const metric: Metric = {
      name: 'Campaigns run per month',
      object: 'campaign',
      needs: ['start_date'],
      scope: [
        {
          field: 'status',
          op: 'in',
          values: ['active', 'completed', 'paused'],
        },
      ],
      dimension: { kind: 'month', field: 'start_date' },
      series: { field: 'status' },
    };

    expect(definitionOf(metric)).toBe(
      'campaigns whose status is active, completed, paused, by start date per month, split by status',
    );
  });

  it("uses a condition's own wording for a field path nobody can read", () => {
    const metric: Metric = {
      name: 'Worked',
      object: 'prospect',
      needs: ['status'],
      scope: [
        {
          field: 'reverse:task_prospect',
          op: 'present',
          as: 'someone has a task on',
        },
      ],
      dimension: { kind: 'value', field: 'status' },
    };

    expect(definitionOf(metric)).toBe('prospects someone has a task on, grouped by status');
  });
});

describe('splitting a grouped chart', () => {
  it('counts each series separately, since zuko groups by one field per call', async () => {
    // "engaged vs closed-out, by campaign": the dimension is the campaign, the
    // series is the status.
    const metric: Metric = {
      name: 'By campaign and status',
      object: 'prospect',
      needs: ['status'],
      dimension: { kind: 'value', field: 'campaigns' },
      series: { field: 'status' },
    };
    replies = [
      { count: 125 },
      { count: 82 },
      { results: [{ value: '1', label: 'Fintech series 1', count: 20 }] },
      { results: [{ value: '1', label: 'Fintech series 1', count: 3 }] },
    ];
    schema = [
      {
        name: 'status',
        type: 'ENUM',
        config: { options: ['contacted', 'engaged'] },
      },
    ];

    const result = await run(metric, { reader });

    expect(result.rows).toEqual([
      { series: 'contacted', label: 'Fintech series 1', value: 20 },
      { series: 'engaged', label: 'Fintech series 1', value: 3 },
    ]);
  });

  it('leaves out buckets a series has none of', async () => {
    const metric: Metric = {
      name: 'By campaign and status',
      object: 'prospect',
      needs: ['status'],
      dimension: { kind: 'value', field: 'campaigns' },
      series: { field: 'status' },
    };
    replies = [
      { count: 125 },
      { count: 0 },
      { results: [{ value: '1', label: 'BTS', count: 7 }] },
      { results: [{ value: '1', label: 'BTS', count: 0 }] },
    ];
    schema = [
      {
        name: 'status',
        type: 'ENUM',
        config: { options: ['contacted', 'engaged'] },
      },
    ];

    const result = await run(metric, { reader });

    expect(result.rows).toEqual([{ series: 'contacted', label: 'BTS', value: 7 }]);
  });
});

describe('what may be an axis', () => {
  it('refuses a field that holds one value per person', async () => {
    // Grouping by email is not a chart -- it is 9,500 bars -- and it would
    // send every address to the model that lays the dashboard out.
    const metric: Metric = {
      name: 'By email',
      object: 'prospect',
      needs: ['email'],
      dimension: { kind: 'value', field: 'email' },
    };
    schema = [{ name: 'email', type: 'EMAIL' }];
    replies = [{ count: 9500 }, { count: 0 }];

    await expect(run(metric, { reader })).rejects.toThrow(/one value per person/);
  });

  it('refuses free text with too many values to be an axis', async () => {
    const metric: Metric = {
      name: 'By job title',
      object: 'prospect',
      needs: ['job_title'],
      dimension: { kind: 'value', field: 'job_title' },
    };
    schema = [{ name: 'job_title', type: 'TEXT' }];
    replies = [
      { count: 9500 },
      { count: 0 },
      {
        results: Array.from({ length: 61 }, (_, i) => ({
          value: `title ${i}`,
          count: 1,
        })),
      },
    ];

    await expect(run(metric, { reader })).rejects.toThrow(/too many for one axis/);
  });

  it('allows free text that has few values, such as an industry', async () => {
    const metric: Metric = {
      name: 'Companies by sector',
      object: 'company',
      needs: ['industry'],
      dimension: { kind: 'value', field: 'industry' },
      measure: 'Companies',
    };
    schema = [{ name: 'industry', type: 'TEXT' }];
    replies = [
      { count: 75 },
      { count: 74 },
      { results: [{ value: 'Pressure die casting', count: 1 }] },
    ];

    const result = await run(metric, { reader });

    expect(result.rows).toEqual([{ series: 'companies', label: 'Pressure die casting', value: 1 }]);
  });
});

describe('a filtered month chart', () => {
  it('shows only the months the filter asked for', async () => {
    // The chart said "Current month" above an axis running Jul to Dec,
    // because the buckets were always the last six regardless of the filter.
    const metric: Metric = {
      name: 'Prospects created per month',
      object: 'prospect',
      needs: ['created_at'],
      period: { field: 'created_at' },
      dimension: { kind: 'month', field: 'created_at' },
    };
    replies = [{ count: 217 }, { count: 0 }, { count: 0 }, { count: 217 }];

    const result = await run(metric, {
      reader,
      period: { from: '2026-12', to: '2026-12' },
    });

    expect(result.rows.map((r) => r.label)).toEqual(['Dec 2026']);
  });

  it('spans a range across months', async () => {
    const metric: Metric = {
      name: 'Prospects created per month',
      object: 'prospect',
      needs: ['created_at'],
      period: { field: 'created_at' },
      dimension: { kind: 'month', field: 'created_at' },
    };
    replies = [
      { count: 304 },
      { count: 0 },
      { count: 0 },
      { count: 0 },
      { count: 87 },
      { count: 217 },
    ];

    const result = await run(metric, {
      reader,
      period: { from: '2026-10', to: '2026-12' },
    });

    expect(result.rows.map((r) => r.label)).toEqual(['Oct 2026', 'Nov 2026', 'Dec 2026']);
  });
});

describe('records a date filter cannot show', () => {
  it('counts the ones with no date and says so in the caveat', async () => {
    // Filtering by month is a BETWEEN, so records with no date drop out before
    // coverage is measured: the field read as 100% complete and the caveat vanished
    // exactly when the filter was narrowest.
    schema = [{ name: 'start_date', label: 'start date', type: 'DATE' }];
    const metric: Metric = {
      name: 'Campaigns run per month',
      object: 'campaign',
      needs: ['start_date'],
      period: { field: 'start_date' },
      dimension: { kind: 'month', field: 'start_date' },
    };
    // in scope for December, then 3 with no start date at all, none missing, 1 in Dec.
    replies = [{ count: 1 }, { count: 3 }, { count: 0 }, { count: 1 }];

    const result = await run(metric, {
      reader,
      period: { from: '2026-12', to: '2026-12' },
    });

    expect(result.coverage).toBe(100);
    expect(result.caveat).toBe('3 campaigns have no start date and appear in no month.');
  });

  it('says nothing extra when every record has a date', async () => {
    schema = [{ name: 'start_date', label: 'start date', type: 'DATE' }];
    const metric: Metric = {
      name: 'Campaigns run per month',
      object: 'campaign',
      needs: ['start_date'],
      period: { field: 'start_date' },
      dimension: { kind: 'month', field: 'start_date' },
    };
    replies = [{ count: 4 }, { count: 0 }, { count: 0 }, { count: 4 }];

    const result = await run(metric, { reader, period: { from: '2026-12', to: '2026-12' } });

    expect(result.caveat).toBeNull();
  });
});

describe('the schema it reads', () => {
  const monthly: Metric = {
    name: 'Prospects created per month',
    object: 'prospect',
    needs: ['created_at'],
    period: { field: 'created_at' },
    dimension: { kind: 'month', field: 'created_at' },
  };

  it('describes each object once within a run', async () => {
    schema = [{ name: 'created_at', label: 'Created at', type: 'DATE' }];
    replies = [{ count: 10 }, { count: 0 }, { count: 10 }];

    await run(monthly, { reader, period: { from: '2026-12', to: '2026-12' } });

    expect(calls.filter((c) => c.name === 'describe')).toHaveLength(1);
  });

  it('does not carry one run’s schema into the next', async () => {
    // The cache was a module global keyed by object name, so an organization whose
    // prospects lack a field was drawn against whichever schema was read first.
    const scoped: Metric = { ...monthly, needs: ['created_at', 'connection_type'] };

    schema = [
      { name: 'created_at', label: 'Created at', type: 'DATE' },
      { name: 'connection_type', label: 'Connection type', type: 'ENUM' },
    ];
    replies = [{ count: 10 }, { count: 0 }, { count: 0 }, { count: 10 }];
    const first = await run(scoped, { reader, period: { from: '2026-12', to: '2026-12' } });
    expect(first.verdict).not.toBe('no field');

    // A second organization that never added connection_type to its prospects.
    schema = [{ name: 'created_at', label: 'Created at', type: 'DATE' }];
    replies = [];
    const second = await run(scoped, { reader, period: { from: '2026-12', to: '2026-12' } });

    expect(second.verdict).toBe('no field');
    expect(second.blockedBy).toBe('prospects have no connection type field yet');
  });

  it('says so when a range is longer than it can draw', async () => {
    schema = [{ name: 'created_at', label: 'Created at', type: 'DATE' }];
    replies = [{ count: 500 }, { count: 0 }];

    const result = await run(monthly, { reader, period: { from: '2020-01', to: '2026-12' } });

    expect(result.truncated).toBe('2020-01 to 2026-12 is 84 months; only the first 24 are drawn.');
    expect(result.rows).toHaveLength(24);
  });
});
