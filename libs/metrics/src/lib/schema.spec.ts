import { describe, expect, it } from 'vitest';
import { metricSchema, parseMetric, problemsOf, withNeeds } from './schema.js';

describe('metricSchema', () => {
  const perCampaign = {
    name: 'Engaged vs closed-out by campaign',
    object: 'prospect',
    needs: ['status'],
    scope: [
      { field: 'reverse:task_prospect', op: 'present', as: 'someone has a task on' },
      { field: 'campaigns', op: 'present' },
    ],
    scopeLabel: "prospects we're working, in a campaign",
    dimension: { kind: 'value', field: 'campaigns' },
    series: { field: 'status' },
    period: { field: 'created_at' },
    measure: 'Prospects',
    horizontal: true,
  };

  it('accepts a metric with every part filled in', () => {
    expect(metricSchema.safeParse(perCampaign).success).toBe(true);
  });

  it('refuses a definition with no dimension', () => {
    const result = parseMetric({ name: 'No bars', object: 'prospect', measure: 'Prospects' });
    const problems = result.success ? [] : problemsOf(result.error);

    expect(result.success).toBe(false);
    expect(problems.join()).toContain('dimension');
  });

  it('refuses an unknown scope operator', () => {
    const result = parseMetric({ ...perCampaign, scope: [{ field: 'status', op: 'maybe' }] });

    expect(result.success).toBe(false);
  });

  it('parses back to the same metric it was given', () => {
    const result = parseMetric(JSON.parse(JSON.stringify(perCampaign)));

    expect(result.success && result.data).toEqual(withNeeds(perCampaign));
  });

  it('measures coverage on the fields the bars come from, even when needs is empty', () => {
    const thin = {
      name: 'Prospects created per month',
      object: 'prospect',
      needs: [],
      dimension: { kind: 'value' as const, field: 'domain' },
      series: { field: 'status' },
      measure: 'Prospects',
    };

    expect(withNeeds(thin).needs).toEqual(['domain', 'status']);
  });

  it('leaves a reverse link out of needs, since no record stores it', () => {
    const metric = {
      name: 'Worked prospects',
      object: 'prospect',
      needs: [],
      dimension: { kind: 'value' as const, field: 'reverse:task_prospect' },
      measure: 'Prospects',
    };

    expect(withNeeds(metric).needs).toEqual([]);
  });
});

describe('system fields', () => {
  it('never counts a system column as a field the object is missing', () => {
    const monthly = {
      name: 'Prospects created per month',
      object: 'prospect',
      needs: [],
      dimension: { kind: 'month' as const, field: 'created_at' },
      measure: 'Prospects',
    };

    expect(withNeeds(monthly).needs).toEqual([]);
  });
});
