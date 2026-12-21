import { render, waitFor } from '@testing-library/react';
import { TimeSeries } from './time-series';
import type { Series } from '@/lib/reports/series';
import { sizeCharts } from '@/test/size-charts';

const series: Series[] = [
  {
    name: 'Leads',
    results: [
      { series: 'Leads', label: '2026-11', value: 248 },
      { series: 'Leads', label: '2026-12', value: 173 },
    ],
  },
  {
    name: 'Deals won',
    results: [
      { series: 'Deals won', label: '2026-11', value: 29 },
      { series: 'Deals won', label: '2026-12', value: 34 },
    ],
  },
];

describe('TimeSeries', () => {
  sizeCharts();

  it('draws a line per series', async () => {
    const { container } = render(<TimeSeries series={series} type="line" />);
    await waitFor(() => expect(container.querySelectorAll('.recharts-line')).toHaveLength(2));
  });

  it('gives every series a colour the browser will keep', async () => {
    const { container } = render(<TimeSeries series={series} type="line" />);
    await waitFor(() => expect(container.querySelector('.recharts-line')).toBeTruthy());
    const style = container.querySelector('style')?.textContent ?? '';
    // A series named "Deals won" must not become "--color-Deals won", which is no variable at all.
    expect(style).toContain('--color-leads: var(--chart-1)');
    expect(style).toContain('--color-deals-won: var(--chart-2)');
    expect(style).not.toContain('--color-Deals won');

    const strokes = [...container.querySelectorAll('.recharts-line-curve')].map((line) =>
      line.getAttribute('stroke'),
    );
    expect(strokes).toEqual(['var(--color-leads)', 'var(--color-deals-won)']);
  });

  it('draws a bar per series when asked for bars', async () => {
    const { container } = render(<TimeSeries series={series} type="bar" />);
    await waitFor(() => expect(container.querySelectorAll('.recharts-bar')).toHaveLength(2));
  });

  it('says so when there is nothing to draw', () => {
    const { getByText } = render(<TimeSeries series={[]} type="line" />);
    expect(getByText('No data')).toBeTruthy();
  });
});
