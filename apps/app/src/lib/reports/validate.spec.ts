import { validateSpec } from '@json-render/core';
import type { Spec } from '@json-render/core';
import { validateReportSpec } from './validate';
import { salesOverviewSpec } from './samples/sales-overview';

const dashboard = (children: string[], slots?: Record<string, string[]>) => ({
  type: 'Dashboard',
  props: { title: 'Sales', subtitle: null },
  children,
  ...(slots ? { slots } : {}),
});
const card = (children: string[] = []) => ({
  type: 'Card',
  props: { title: 'A card', subtitle: null, width: 'full' },
  children,
});
const spec = (elements: Record<string, unknown>): Spec =>
  ({ root: 'dashboard', elements }) as unknown as Spec;

describe('validateReportSpec', () => {
  it('holds the sample report to the rules, which it breaks only by being unfinished', () => {
    // Every card in the sample is still empty: the charts and tables that fill them are T12 and
    // T13. Those are the only complaints, and they go away as those components land.
    const issues = validateReportSpec(salesOverviewSpec);
    expect(issues.map((issue) => issue.message)).toEqual(
      Array(6).fill('Card holds exactly one child, not 0.'),
    );
  });

  it('refuses a Card directly under a Dashboard', () => {
    const bad = spec({ dashboard: dashboard(['card']), card: card(['chart']), chart: { type: 'Bars', props: {}, children: [] } });
    expect(validateReportSpec(bad)).toEqual([
      { element: 'dashboard', message: 'Dashboard cannot hold Card; it holds Section.' },
    ]);
  });

  it('refuses a chart outside a Card', () => {
    const bad = spec({
      dashboard: dashboard(['section']),
      section: { type: 'Section', props: { title: 'S', description: null }, children: ['chart'] },
      chart: { type: 'TimeSeries', props: {}, children: [] },
    });
    expect(validateReportSpec(bad)).toEqual([
      { element: 'section', message: 'Section cannot hold TimeSeries; it holds Kpis, Row.' },
    ]);
  });

  it('refuses a Row holding anything but Cards', () => {
    const bad = spec({
      dashboard: dashboard(['section']),
      section: { type: 'Section', props: { title: 'S', description: null }, children: ['row'] },
      row: { type: 'Row', props: {}, children: ['kpis'] },
      kpis: { type: 'Kpis', props: {}, children: [] },
    });
    expect(validateReportSpec(bad)).toEqual([
      { element: 'row', message: 'Row cannot hold Kpis; it holds Card.' },
    ]);
  });

  it('insists a Card holds exactly one thing', () => {
    const empty = spec({
      dashboard: dashboard(['section']),
      section: { type: 'Section', props: { title: 'S', description: null }, children: ['row'] },
      row: { type: 'Row', props: {}, children: ['card'] },
      card: card([]),
    });
    expect(validateReportSpec(empty)).toEqual([
      { element: 'card', message: 'Card holds exactly one child, not 0.' },
    ]);

    const two = spec({
      dashboard: dashboard(['section']),
      section: { type: 'Section', props: { title: 'S', description: null }, children: ['row'] },
      row: { type: 'Row', props: {}, children: ['card'] },
      card: card(['a', 'b']),
      a: { type: 'Bars', props: {}, children: [] },
      b: { type: 'Table', props: {}, children: [] },
    });
    expect(validateReportSpec(two)).toEqual([
      { element: 'card', message: 'Card holds exactly one child, not 2.' },
    ]);
  });

  it('refuses a report that does not start at a Dashboard', () => {
    const bad = { root: 'section', elements: { section: { type: 'Section', props: { title: 'S', description: null }, children: [] } } } as unknown as Spec;
    expect(validateReportSpec(bad)).toEqual([
      { element: 'section', message: 'A report starts at a Dashboard, not a Section.' },
    ]);
  });

  it('allows a FilterBar in the filters slot and nothing else there', () => {
    const good = spec({
      dashboard: dashboard([], { filters: ['bar'] }),
      bar: { type: 'FilterBar', props: {}, children: [] },
    });
    expect(validateReportSpec(good)).toEqual([]);

    const bad = spec({
      dashboard: dashboard([], { filters: ['section'] }),
      section: { type: 'Section', props: { title: 'S', description: null }, children: [] },
    });
    expect(validateReportSpec(bad)).toEqual([
      {
        element: 'dashboard',
        message: 'The filters slot cannot hold Section; it holds FilterBar.',
      },
    ]);
  });

  it('leaves a dangling child to validateSpec, which is what catches it', () => {
    const dangling = spec({ dashboard: dashboard(['ghost']) });
    expect(validateReportSpec(dangling)).toEqual([]);
    expect(validateSpec(dangling).issues.map((issue) => issue.code)).toContain('missing_child');
  });
});
