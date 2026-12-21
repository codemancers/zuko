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

  it('draws the sections and every card, and no report heading of its own', () => {
    expect(screen.getByRole('heading', { level: 2, name: 'Pipeline' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'People' })).toBeTruthy();
    // The report's title is the page header around this, not part of its content.
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(screen.getAllByText('No content yet')).toHaveLength(7);
  });

  it('gives each card the width its spec asks for', () => {
    expect(cardNamed('Leads over time').className).toContain('md:col-span-8');
    expect(cardNamed('Deals by stage').className).toContain('md:col-span-4');
    expect(cardNamed('Where leads come from').className).toContain('md:col-span-3');
    const full = cardNamed('Owner details').className;
    expect(full).toContain('col-span-12');
    expect(full).not.toContain('md:col-span');
  });

  it('gives a row the height its spec asks for, and only above the stacking width', () => {
    const row = cardNamed('Leads over time').parentElement;
    expect(row?.className).toContain('md:[&>*]:h-80');
  });

  it('stacks every card to the full width on a narrow screen', () => {
    for (const title of ['Leads over time', 'Leads by owner', 'Owner details']) {
      // No `md:` prefix: the span that applies below the md breakpoint.
      expect(cardNamed(title).className).toContain('col-span-12');
    }
  });
});
