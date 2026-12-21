import { render, waitFor } from '@testing-library/react';
import { Bars, CategoryTick } from './bars';
import { sizeCharts } from '@/test/size-charts';
import type { MetricRow } from './kpi';

const results: MetricRow[] = [
  { series: 'Leads', label: 'Referral', value: 74 },
  { series: 'Leads', label: 'Website', value: 52 },
  { series: 'Leads', label: 'Outbound and partners', value: 31 },
  { series: 'Leads', label: 'Events', value: 16 },
];

// jsdom measures no text, so recharts draws the axes without their labels: what a tick says is
// checked through `shorten` and `niceTicks` instead, and the chart through what it draws.
const ticks = (container: HTMLElement, axis: 'xAxis' | 'yAxis') =>
  container.querySelectorAll(`.recharts-${axis} .recharts-cartesian-axis-tick`).length;

describe('Bars', () => {
  sizeCharts();

  it('gives every category a bar and a tick of its own, however many there are', async () => {
    const { container } = render(<Bars results={results} orientation="vertical" />);
    await waitFor(() => expect(container.querySelector('.recharts-bar')).toBeTruthy());
    expect(container.querySelectorAll('.recharts-bar-rectangle')).toHaveLength(4);
    // interval={0}: four categories, four ticks, none dropped for want of room.
    expect(ticks(container, 'xAxis')).toBe(4);
  });

  it('runs its categories down the side when the bars grow sideways', async () => {
    const { container } = render(<Bars results={results} orientation="horizontal" />);
    await waitFor(() => expect(container.querySelector('.recharts-bar')).toBeTruthy());
    expect(ticks(container, 'yAxis')).toBe(4);
    // The value axis is the one along the bottom, and it climbs in round steps: 0, 20, 40, 60, 80.
    expect(ticks(container, 'xAxis')).toBe(5);
  });

  it('gives a crowded vertical chart a bar per category and room for every label', async () => {
    // What a quarter-width card holds: several categories, names too long to sit side by side.
    const crowded: MetricRow[] = [
      { series: 'Leads', label: 'Referral partners', value: 74 },
      { series: 'Leads', label: 'Website and blog', value: 52 },
      { series: 'Leads', label: 'Outbound email', value: 31 },
      { series: 'Leads', label: 'Conferences and events', value: 16 },
      { series: 'Leads', label: 'Recommendations', value: 9 },
    ];
    const { container } = render(<Bars results={crowded} orientation="vertical" />);
    await waitFor(() => expect(container.querySelector('.recharts-bar')).toBeTruthy());
    expect(container.querySelectorAll('.recharts-bar-rectangle')).toHaveLength(5);
    expect(ticks(container, 'xAxis')).toBe(5);
  });

  it('says so when there is nothing to draw', () => {
    const { getByText } = render(<Bars results={[]} orientation="horizontal" />);
    expect(getByText('No data')).toBeTruthy();
  });
});

/**
 * recharts draws no axis labels under jsdom, which measures no text, so the tick that does the
 * wrapping is checked on its own: this is what the crowded axis of a narrow card renders.
 */
describe('CategoryTick', () => {
  const draw = (label: string, room = 10) =>
    render(
      <svg>
        <CategoryTick x={10} y={10} payload={{ value: label }} room={room} />
      </svg>,
    );

  it('wraps a long name onto two lines rather than letting it run into its neighbour', () => {
    const { container } = draw('Referral partners');
    expect([...container.querySelectorAll('tspan')].map((line) => line.textContent)).toEqual([
      'Referral',
      'partners',
    ]);
  });

  it('never draws more than two lines, and marks whatever had to be cut', () => {
    const { container } = draw('Conferences and events');
    const lines = [...container.querySelectorAll('tspan')].map((line) => line.textContent ?? '');
    expect(lines).toEqual(['Conferenc…', 'and events']);
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(11);
  });

  it('ends in an ellipsis when a label has more words than two lines hold', () => {
    const { container } = draw('Referral partners and conference events');
    const lines = [...container.querySelectorAll('tspan')].map((line) => line.textContent ?? '');
    expect(lines).toHaveLength(2);
    expect(lines.at(-1)?.endsWith('…')).toBe(true);
  });

  it('keeps the whole name on hover, however much was cut', () => {
    const { container } = draw('Conferences and events');
    expect(container.querySelector('title')?.textContent).toBe('Conferences and events');
  });

  it('leaves a name that fits alone, on one line', () => {
    const { container } = draw('Events');
    expect([...container.querySelectorAll('tspan')].map((line) => line.textContent)).toEqual([
      'Events',
    ]);
  });
});
