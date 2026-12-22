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
    // Every card holds its visual now.
    expect(screen.queryByText('No content yet')).toBeNull();
  });

  it('gives each card the width its spec asks for', () => {
    expect(cardNamed('Leads over time').className).toContain('md:col-span-8');
    expect(cardNamed('Deals by stage').className).toContain('md:col-span-4');
    expect(cardNamed('Where leads come from').className).toContain('md:col-span-3');
    const full = cardNamed('Owner details').className;
    expect(full).toContain('col-span-12');
    expect(full).not.toContain('md:col-span');
  });

  it('keeps the filters it is read through at the top', () => {
    // A period and two choices, with the period showing the span the report opens on.
    expect(screen.getByText('Period')).toBeTruthy();
    expect(screen.getByRole('button', { name: /–/ })).toBeTruthy();
    expect(screen.getAllByRole('combobox')).toHaveLength(2);
  });

  it('draws the headline numbers the spec binds to metric results', () => {
    // "Leads" is a headline number here and a table column further down.
    expect(screen.getAllByText('Leads').length).toBeGreaterThan(0);
    expect(screen.getByText('173')).toBeTruthy();
    // 173 against 248 the month before: down, and leads should grow, so bad news.
    expect(screen.getByText('30.2%').getAttribute('data-tone')).toBe('bad');
    // Deals won rose, which is what deals won should do.
    expect(screen.getByText('17.2%').getAttribute('data-tone')).toBe('good');
    // Deals lost rose from nothing: a change of 18, with no percentage it could be. Deals lost
    // rising is bad news, and the tile says so without claiming a share of nothing.
    const lost = screen.getByText('Deals lost').closest('[data-slot="card"]');
    const change = lost?.querySelector('[data-tone]');
    expect(change?.getAttribute('data-tone')).toBe('bad');
    expect(change?.textContent).toContain('+18');
    expect(change?.textContent).not.toContain('%');
    // Wherever a metric came back empty — the KPI, the unassigned row in the ranking, the
    // owners missing from a table column — it reads as a dash rather than a zero.
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('No data')).toBeTruthy();
  });

  it('ranks the owners inside their card, biggest first', () => {
    const card = cardNamed('Leads by owner');
    const names = [...card.querySelectorAll('li')].map((row) => row.textContent?.split(/\d|—/)[0]);
    expect(names).toEqual(['Priya Nair', 'Sam Okonkwo', 'Mei Tan', 'Diego Ramos', 'Unassigned']);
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
