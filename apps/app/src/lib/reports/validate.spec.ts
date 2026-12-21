import { validateSpec } from '@json-render/core';
import type { Spec } from '@json-render/core';
import { validateReportSpec } from './validate';
import { salesOverviewSpec } from './samples/sales-overview';

const dashboard = (children: string[], slots?: Record<string, string[]>) => ({
  type: 'Dashboard',
  props: {},
  children,
  ...(slots ? { slots } : {}),
});
const card = (children: string[] = [], slots?: Record<string, string[]>) => ({
  type: 'Card',
  props: { title: 'A card', subtitle: null, width: 'full' },
  children,
  ...(slots ? { slots } : {}),
});
const bars = { type: 'Bars', props: {}, children: [] };
const kpi = { type: 'Kpi', props: {}, children: [] };
const spec = (elements: Record<string, unknown>): Spec =>
  ({ root: 'dashboard', elements }) as unknown as Spec;

describe('validateReportSpec', () => {
  it('holds the sample report to the rules, which it breaks only by being unfinished', () => {
    // Every card in the sample is still empty: the charts and tables that fill them are T12 and
    // T13. Those are the only complaints, and they go away as those components land.
    const issues = validateReportSpec(salesOverviewSpec);
    expect(issues.map((issue) => issue.message)).toEqual(
      Array(7).fill('Card shows one of TimeSeries, Bars, Leaderboard, Table, not 0.'),
    );
  });

  it('refuses a Card directly under a Dashboard', () => {
    const bad = spec({ dashboard: dashboard(['card']), card: card(['chart']), chart: bars });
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

  it('refuses a row whose cards do not fill its twelve columns', () => {
    const row = (widths: string[]) =>
      spec({
        dashboard: dashboard(['section']),
        section: { type: 'Section', props: { title: 'S', description: null }, children: ['row'] },
        row: {
          type: 'Row',
          props: { height: null },
          children: widths.map((_, i) => `card${i}`),
        },
        ...Object.fromEntries(
          widths.flatMap((width, i) => [
            [`card${i}`, { type: 'Card', props: { title: 'C', subtitle: null, width }, children: [`v${i}`] }],
            [`v${i}`, bars],
          ]),
        ),
      });

    // third + quarter + quarter + third: fourteen columns.
    expect(validateReportSpec(row(['third', 'quarter', 'quarter', 'third']))).toEqual([
      {
        element: 'row',
        message: 'The cards in this row span 14 of the twelve columns, not all of them.',
      },
    ]);

    // half + third: ten columns.
    expect(validateReportSpec(row(['half', 'third']))).toEqual([
      {
        element: 'row',
        message: 'The cards in this row span 10 of the twelve columns, not all of them.',
      },
    ]);

    // A card with no width takes half, so two of them fill the row.
    expect(validateReportSpec(row(['two-thirds', 'third']))).toEqual([]);
    expect(validateReportSpec(row(['three-quarters', 'quarter']))).toEqual([]);
    expect(validateReportSpec(row(['full']))).toEqual([]);
  });

  it('refuses a Row holding anything but Cards', () => {
    const bad = spec({
      dashboard: dashboard(['section']),
      section: { type: 'Section', props: { title: 'S', description: null }, children: ['row'] },
      row: { type: 'Row', props: { height: null }, children: ['kpis'] },
      kpis: { type: 'Kpis', props: {}, children: [] },
    });
    expect(validateReportSpec(bad)).toEqual([
      { element: 'row', message: 'Row cannot hold Kpis; it holds Card.' },
    ]);
  });

  const inACard = (card: unknown, extra: Record<string, unknown> = {}) =>
    spec({
      dashboard: dashboard(['section']),
      section: { type: 'Section', props: { title: 'S', description: null }, children: ['row'] },
      row: { type: 'Row', props: { height: null }, children: ['card'] },
      card,
      ...extra,
    });

  it('insists a Card shows exactly one visual', () => {
    expect(validateReportSpec(inACard(card([])))).toEqual([
      {
        element: 'card',
        message: 'Card shows one of TimeSeries, Bars, Leaderboard, Table, not 0.',
      },
    ]);

    const two = inACard(card(['a', 'b']), {
      a: bars,
      b: { type: 'Table', props: {}, children: [] },
    });
    expect(validateReportSpec(two)).toEqual([
      {
        element: 'card',
        message: 'Card shows one of TimeSeries, Bars, Leaderboard, Table, not 2.',
      },
    ]);
  });

  it('takes a Kpi before the visual, and only one', () => {
    expect(validateReportSpec(inACard(card(['k', 'v']), { k: kpi, v: bars }))).toEqual([]);

    expect(validateReportSpec(inACard(card(['v', 'k']), { k: kpi, v: bars }))).toEqual([
      { element: 'card', message: 'A Kpi summarises the visual, so it comes first.' },
    ]);

    const two = inACard(card(['k1', 'k2', 'v']), {
      k1: kpi,
      k2: { type: 'Kpi', props: {}, children: [] },
      v: bars,
    });
    expect(validateReportSpec(two)).toEqual([
      { element: 'card', message: 'Card takes one Kpi, not 2.' },
    ]);
  });

  it('takes a SelectFilter in the card controls slot and nothing else', () => {
    const good = inACard(card(['v'], { controls: ['pick'] }), {
      v: bars,
      pick: { type: 'SelectFilter', props: {}, children: [] },
    });
    expect(validateReportSpec(good)).toEqual([]);

    const bad = inACard(card(['v'], { controls: ['v2'] }), {
      v: bars,
      v2: { type: 'Table', props: {}, children: [] },
    });
    expect(validateReportSpec(bad)).toEqual([
      {
        element: 'card',
        message: 'The controls slot cannot hold Table; it holds SelectFilter.',
      },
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
