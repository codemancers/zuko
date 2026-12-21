import { render, screen } from '@testing-library/react';
import { Leaderboard, ranked } from './leaderboard';
import type { MetricRow } from './kpi';

const rows: MetricRow[] = [
  { series: 'Leads', label: 'Priya', value: 86, previous: 74 },
  { series: 'Leads', label: 'Sam', value: 71, previous: 78 },
  { series: 'Leads', label: 'Mei', value: 64, previous: 52 },
  { series: 'Leads', label: 'Unassigned', value: null },
  { series: 'Leads', label: 'Diego', value: 48, previous: 51 },
];

describe('ranked', () => {
  it('puts the biggest first', () => {
    expect(ranked(rows, null).map((row) => row.label)).toEqual([
      'Priya',
      'Sam',
      'Mei',
      'Diego',
      'Unassigned',
    ]);
  });

  it('keeps rows with no value at the bottom, below every number', () => {
    expect(ranked(rows, null).at(-1)?.label).toBe('Unassigned');
  });

  it('cuts to the limit', () => {
    expect(ranked(rows, 2).map((row) => row.label)).toEqual(['Priya', 'Sam']);
  });

  it('shows everything when there is no limit', () => expect(ranked(rows, null)).toHaveLength(5));

  it('leaves what it was given alone', () => {
    const order = rows.map((row) => row.label);
    ranked(rows, 3);
    expect(rows.map((row) => row.label)).toEqual(order);
  });
});

describe('Leaderboard', () => {
  it('lists the top rows with their change', () => {
    render(<Leaderboard results={rows} limit={3} />);
    expect(screen.getByText('Priya')).toBeTruthy();
    expect(screen.getByText('86')).toBeTruthy();
    expect(screen.queryByText('Diego')).toBeNull();
    // Sam fell, which is bad news for a count that should grow.
    expect(screen.getByText('−9%').getAttribute('data-tone')).toBe('bad');
    expect(screen.getByText('+16.2%').getAttribute('data-tone')).toBe('good');
  });

  it('measures each bar against the row at the top', () => {
    const { container } = render(<Leaderboard results={rows} limit={3} />);
    const bars = [...container.querySelectorAll('[style*="width"]')].map(
      (bar) => (bar as HTMLElement).style.width,
    );
    expect(bars[0]).toBe('100%');
    expect(bars[1]).toBe(`${(71 / 86) * 100}%`);
  });

  it('says so when there is nothing to rank', () => {
    render(<Leaderboard results={[]} limit={5} />);
    expect(screen.getByText('No data')).toBeTruthy();
  });
});
