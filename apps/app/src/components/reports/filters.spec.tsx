import { fireEvent, render, screen } from '@testing-library/react';
import { StateProvider, useStateStore } from '@json-render/react';
import { DateRangeFilter, spanOf } from './date-range-filter';
import { SelectFilter } from './select-filter';
import { periodLabel, resolvePeriod, spanDays, type DateSpan } from '@/lib/date-ranges';

/** What report state holds, so a test can see what a filter wrote. */
function Watch({ path, children }: { path: string; children: React.ReactNode }) {
  return (
    <StateProvider initialState={{ filters: {} }}>
      {children}
      <Written path={path} />
    </StateProvider>
  );
}

function Written({ path }: { path: string }) {
  const store = useStateStore();
  return <output data-testid="written">{JSON.stringify(store.get(path) ?? null)}</output>;
}

const written = () => JSON.parse(screen.getByTestId('written').textContent || 'null');

const resolveNow = (key: 'qtd') => resolvePeriod({ preset: key })!;

/** A filter always renders inside a report's state, so a test gives it one. */
const inState = (ui: React.ReactNode) =>
  render(<StateProvider initialState={{ filters: {} }}>{ui}</StateProvider>);

describe('spanOf', () => {
  it('is the whole of the days picked, from first moment to last', () => {
    const span = spanOf({ from: new Date(2026, 11, 1, 9), to: new Date(2026, 11, 5, 16) });
    expect(span).toEqual({
      min: new Date(2026, 11, 1).toISOString(),
      max: new Date(2026, 11, 5, 23, 59, 59, 999).toISOString(),
    });
  });

  it('is the whole of one day when only one was picked', () => {
    const span = spanOf({ from: new Date(2026, 11, 1, 9) });
    expect(span).toEqual({
      min: new Date(2026, 11, 1).toISOString(),
      max: new Date(2026, 11, 1, 23, 59, 59, 999).toISOString(),
    });
  });

  it('is nothing until a day is picked', () => {
    expect(spanOf(undefined)).toBeNull();
    expect(spanOf({ from: undefined })).toBeNull();
  });
});

describe('DateRangeFilter', () => {
  it('writes a chosen span by name, so a saved report keeps following time', () => {
    render(
      <Watch path="/filters/period">
        <DateRangeFilter label="Period" value={null} binding="/filters/period" />
      </Watch>,
    );
    expect(written()).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Any time/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Year to date' }));

    // The name, not the days it happens to cover today.
    expect(written()).toEqual({ preset: 'ytd' });
  });

  it('says which span is chosen, and what it comes out as today', () => {
    inState(<DateRangeFilter label="Period" value={{ preset: 'qtd' }} />);
    const button = screen.getByRole('button', { name: /Quarter to date/ });
    expect(button.textContent).toContain('Quarter to date');
    // The days are underneath, and on the button as a tooltip.
    expect(button.textContent).toContain(spanDays(resolveNow('qtd')));
    expect(button.getAttribute('title')).toBe(spanDays(resolveNow('qtd')));
  });

  it('marks the chosen span in the list', () => {
    inState(<DateRangeFilter label="Period" value={{ preset: 'qtd' }} />);
    fireEvent.click(screen.getByRole('button', { name: /Quarter to date/ }));
    const chosen = screen.getByRole('button', { name: 'Quarter to date', pressed: true });
    expect(chosen).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Today' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
  });

  it('writes days picked on the calendar as they were picked', () => {
    render(
      <Watch path="/filters/period">
        <DateRangeFilter
          label="Period"
          value={{ min: new Date(2026, 5, 1).toISOString(), max: new Date(2026, 5, 2).toISOString() }}
          binding="/filters/period"
        />
      </Watch>,
    );
    // A picked span shows its days, not a name.
    expect(screen.getByRole('button', { name: /–/ })).toBeTruthy();
  });

  it('offers every period a report is read over', () => {
    inState(<DateRangeFilter label="Period" value={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Any time/ }));
    for (const preset of [
      'Today',
      'Yesterday',
      'Last 7 days',
      'Last 30 days',
      'Last 90 days',
      'Month to date',
      'Quarter to date',
      'Year to date',
    ]) {
      expect(screen.getByRole('button', { name: preset })).toBeTruthy();
    }
  });

  it('shows the days of a span someone picked', () => {
    const span: DateSpan = {
      min: new Date(2026, 9, 1).toISOString(),
      max: new Date(2026, 11, 31, 23, 59, 59, 999).toISOString(),
    };
    inState(<DateRangeFilter label="Period" value={span} />);
    expect(screen.getByRole('button', { name: new RegExp(periodLabel(span)) })).toBeTruthy();
  });

  it('offers no day in the future, because a report has no data from one', () => {
    inState(<DateRangeFilter label="Period" value={{ preset: 'mtd' }} />);
    fireEvent.click(screen.getByRole('button', { name: /Month to date/ }));
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const day = screen.queryByRole('button', {
      name: new RegExp(new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long' }).format(tomorrow)),
    });
    expect(day === null || day.getAttribute('disabled') !== null || day.getAttribute('aria-disabled') === 'true').toBe(true);
  });
});

describe('SelectFilter', () => {
  const options = [
    { value: 'all', label: 'Everyone' },
    { value: 'priya', label: 'Priya Nair' },
  ];

  it('shows what it is set to', () => {
    inState(<SelectFilter label="Owner" options={options} placeholder={null} value="priya" />);
    expect(screen.getByText('Priya Nair')).toBeTruthy();
  });

  it('shows its placeholder when nothing is chosen', () => {
    inState(<SelectFilter label="Owner" options={options} placeholder="Everyone" value={null} />);
    expect(screen.getByText('Everyone')).toBeTruthy();
  });

  it('writes the chosen value into state', () => {
    render(
      <Watch path="/filters/owner">
        <SelectFilter
          label="Owner"
          options={options}
          placeholder="Everyone"
          value={null}
          binding="/filters/owner"
        />
      </Watch>,
    );
    expect(written()).toBeNull();

    fireEvent.click(screen.getByRole('combobox'));
    fireEvent.click(screen.getByRole('option', { name: 'Priya Nair' }));
    expect(written()).toBe('priya');
  });
});
