import { render, screen } from '@testing-library/react';
import { ReportView } from './report-view';
import { salesOverviewSpec, salesOverviewState } from '@/lib/reports/samples/sales-overview';

/** The card whose title is `title`, as the renderer drew it. */
function cardNamed(title: string): HTMLElement {
  const heading = screen.getByText(title);
  const card = heading.closest('[data-slot="card"]');
  if (!card) throw new Error(`no card around "${title}"`);
  return card as HTMLElement;
}

describe('the sample report', () => {
  beforeEach(() => render(<ReportView spec={salesOverviewSpec} state={salesOverviewState} />));

  it('draws the dashboard, its sections and every card', () => {
    expect(screen.getByRole('heading', { level: 1, name: 'Sales overview' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Pipeline' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'People' })).toBeTruthy();
    expect(screen.getAllByText('No content yet')).toHaveLength(6);
  });

  it('gives each card the width its spec asks for', () => {
    expect(cardNamed('Leads over time').className).toContain('md:col-span-6');
    expect(cardNamed('Leads by owner').className).toContain('md:col-span-4');
    const full = cardNamed('Owner details').className;
    expect(full).toContain('col-span-12');
    expect(full).not.toContain('md:col-span');
  });

  it('stacks every card to the full width on a narrow screen', () => {
    for (const title of ['Leads over time', 'Leads by owner', 'Owner details']) {
      // No `md:` prefix: the span that applies below the md breakpoint.
      expect(cardNamed(title).className).toContain('col-span-12');
    }
  });
});
