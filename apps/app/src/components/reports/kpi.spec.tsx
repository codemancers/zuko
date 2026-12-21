import { render, screen } from '@testing-library/react';
import { Kpi, type MetricRow } from './kpi';

const row = (value: number | null, previous?: number | null): MetricRow[] => [
  { series: 'Leads', label: 'This month', value, previous },
];

describe('Kpi', () => {
  it('shows the number and how far it has moved', () => {
    render(<Kpi label="Leads" results={row(150, 100)} format="number" goodWhen="up" />);
    expect(screen.getByText('150')).toBeTruthy();
    expect(screen.getByText('50%')).toBeTruthy();
  });

  it('reads fractions as percentages, and their change in points', () => {
    const { container } = render(
      <Kpi label="Win rate" results={row(0.263, 0.241)} format="percent" goodWhen="up" />,
    );
    expect(screen.getByText('26.3%')).toBeTruthy();
    // Points, not the 9.1% a relative change would read.
    expect(screen.getByText('2.2 pts')).toBeTruthy();
    expect(container.querySelector('[data-tone]')?.getAttribute('data-tone')).toBe('good');
  });

  it('shows a dash and says there is no data when there is no value', () => {
    render(<Kpi label="Meetings booked" results={row(null)} format="number" goodWhen="up" />);
    expect(screen.getByText('—')).toBeTruthy();
    expect(screen.getByText('No data')).toBeTruthy();
  });

  it('says so when there is nothing to compare against', () => {
    render(<Kpi label="Leads" results={row(150)} format="number" goodWhen="up" />);
    expect(screen.getByText('150')).toBeTruthy();
    expect(screen.getByText('No earlier period')).toBeTruthy();
  });

  const toneOf = (container: HTMLElement) =>
    container.querySelector('[data-tone]')?.getAttribute('data-tone');

  it('reads a rise as good news when the number should grow, bad when it should fall', () => {
    const up = render(<Kpi label="Leads" results={row(150, 100)} format="number" goodWhen="up" />);
    expect(toneOf(up.container)).toBe('good');
    expect(up.container.querySelector('[data-tone]')?.className).toContain('text-green-700');
    up.unmount();

    const down = render(
      <Kpi label="Days to close" results={row(30, 20)} format="number" goodWhen="down" />,
    );
    expect(toneOf(down.container)).toBe('bad');
    expect(down.container.querySelector('[data-tone]')?.className).toContain('text-red-700');
  });

  it('reads a fall as good news when the number should fall', () => {
    const { container } = render(
      <Kpi label="Days to close" results={row(20, 30)} format="number" goodWhen="down" />,
    );
    expect(toneOf(container)).toBe('good');
    expect(screen.getByText('33.3%')).toBeTruthy();
  });

  it('reads an empty result as no data rather than breaking', () => {
    render(<Kpi label="Leads" results={[]} format="number" goodWhen="up" />);
    expect(screen.getByText('—')).toBeTruthy();
    expect(screen.getByText('No data')).toBeTruthy();
  });
});
