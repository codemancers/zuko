import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChoiceFilterControl } from './choice-filter';
import { PeopleFilterControl } from './people-filter';
import {
  DateFilterControl,
  FileFilterControl,
  NumberFilterControl,
  TextFilterControl,
} from './range-filter';

afterEach(cleanup);

const noop = () => {};

/** A stand-in for a sheet column: the filter value it holds, and what was set. */
function column(value?: unknown) {
  const set = vi.fn<(value: unknown) => void>();
  return { set, column: { getFilterValue: () => value, setFilterValue: set } };
}

describe('number filter', () => {
  it('applies a lowest and highest value, and closes', () => {
    const { column: col, set } = column();
    const close = vi.fn<() => void>();
    render(<NumberFilterControl column={col} label="Score" close={close} />);
    fireEvent.change(screen.getByLabelText('Lowest Score'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Highest Score'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(set).toHaveBeenCalledWith({ min: '3', max: '8' });
    expect(close).toHaveBeenCalled();
  });

  it('will not apply a lowest value above the highest', () => {
    const { column: col, set } = column();
    render(<NumberFilterControl column={col} label="Score" close={noop} />);
    fireEvent.change(screen.getByLabelText('Lowest Score'), { target: { value: '9' } });
    fireEvent.change(screen.getByLabelText('Highest Score'), { target: { value: '2' } });
    expect(screen.getByRole('alert').textContent).toMatch(/above/);
    expect((screen.getByRole('button', { name: 'Apply' }) as HTMLButtonElement).disabled).toBe(true);
    expect(set).not.toHaveBeenCalled();
  });

  it('starts from the range already set, and offers empty and not empty', () => {
    const { column: col, set } = column({ min: '3' });
    render(<NumberFilterControl column={col} label="Score" close={noop} />);
    expect((screen.getByLabelText('Lowest Score') as HTMLInputElement).value).toBe('3');
    fireEvent.click(screen.getByRole('button', { name: 'Is empty' }));
    expect(set).toHaveBeenCalledWith({ empty: 'null' });
    fireEvent.click(screen.getByRole('button', { name: 'Has a value' }));
    expect(set).toHaveBeenLastCalledWith({ empty: 'notnull' });
  });
});

describe('date filter', () => {
  it('fixes a quick choice to actual days when picked', () => {
    const { column: col, set } = column();
    render(<DateFilterControl column={col} label="Due" close={noop} />);
    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    const { min, max } = set.mock.calls[0][0] as { min: string; max: string };
    expect(new Date(min).getTime()).toBeLessThanOrEqual(Date.now());
    expect(new Date(max).getTime()).toBeGreaterThanOrEqual(Date.now());
    expect(Number.isNaN(Date.parse(min))).toBe(false);
  });

  it('applies a first and last day, covering both whole days', () => {
    const { column: col, set } = column();
    render(<DateFilterControl column={col} label="Due" close={noop} />);
    fireEvent.change(screen.getByLabelText('Due from'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('Due to'), { target: { value: '2026-12-03' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    const { min, max } = set.mock.calls[0][0] as { min: string; max: string };
    expect(min).toBe(new Date(2026, 11, 1).toISOString());
    expect(max).toBe(new Date(2026, 11, 3, 23, 59, 59, 999).toISOString());
  });

  it('will not apply a first day after the last', () => {
    const { column: col, set } = column();
    render(<DateFilterControl column={col} label="Due" close={noop} />);
    fireEvent.change(screen.getByLabelText('Due from'), { target: { value: '2026-12-09' } });
    fireEvent.change(screen.getByLabelText('Due to'), { target: { value: '2026-12-01' } });
    expect((screen.getByRole('button', { name: 'Apply' }) as HTMLButtonElement).disabled).toBe(true);
    expect(set).not.toHaveBeenCalled();
  });
});

describe('people filter', () => {
  const options = [
    { value: '1', label: 'Zed' },
    { value: '2', label: 'Ada' },
    { value: '3', label: 'Me Myself' },
  ];

  it('lists me first, then none, then everyone else in order', () => {
    const { column: col } = column();
    render(
      <PeopleFilterControl column={col} label="Owner" close={noop} options={options} none="No owner" me="3" />,
    );
    expect(screen.getAllByRole('checkbox').map((box) => box.closest('label')?.textContent)).toEqual([
      'Me',
      'No owner',
      'Ada',
      'Zed',
    ]);
  });

  it('ticks and unticks at once, with null for none, and clears when none are left', () => {
    const picked = { current: undefined as unknown };
    const set = vi.fn<(value: unknown) => void>((value) => {
      picked.current = value;
    });
    const col = { getFilterValue: () => picked.current, setFilterValue: set };
    const { rerender } = render(
      <PeopleFilterControl column={col} label="Owner" close={noop} options={options} none="No owner" />,
    );
    fireEvent.click(screen.getByLabelText('Ada'));
    expect(set).toHaveBeenLastCalledWith(['2']);
    rerender(
      <PeopleFilterControl column={col} label="Owner" close={noop} options={options} none="No owner" />,
    );
    fireEvent.click(screen.getByLabelText('No owner'));
    expect(set).toHaveBeenLastCalledWith(['2', null]);
    rerender(
      <PeopleFilterControl column={col} label="Owner" close={noop} options={options} none="No owner" />,
    );
    fireEvent.click(screen.getByLabelText('Ada'));
    expect(set).toHaveBeenLastCalledWith([null]);
    rerender(
      <PeopleFilterControl column={col} label="Owner" close={noop} options={options} none="No owner" />,
    );
    fireEvent.click(screen.getByLabelText('No owner'));
    expect(set).toHaveBeenLastCalledWith(undefined);
  });

  it('searches a long list', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: `Person ${i + 1}` }));
    const { column: col } = column();
    render(<PeopleFilterControl column={col} label="Owner" close={noop} options={many} none="Nobody" />);
    fireEvent.change(screen.getByLabelText('Search Owner'), { target: { value: 'person 12' } });
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Search Owner'), { target: { value: 'zzz' } });
    expect(screen.getByText('No match')).toBeTruthy();
  });
});

describe('file filter', () => {
  it('asks for a file or none, and closes', () => {
    const { column: col, set } = column();
    const close = vi.fn<() => void>();
    render(<FileFilterControl column={col} label="Contract" close={close} />);
    fireEvent.click(screen.getByRole('button', { name: 'Has a file' }));
    expect(set).toHaveBeenLastCalledWith({ empty: 'notnull' });
    fireEvent.click(screen.getByRole('button', { name: 'No file' }));
    expect(set).toHaveBeenLastCalledWith({ empty: 'null' });
    expect(close).toHaveBeenCalledTimes(2);
  });
});

describe('text filter', () => {
  it('filters as it is typed, and offers empty', () => {
    const { column: col, set } = column();
    render(<TextFilterControl column={col} label="Name" close={noop} />);
    fireEvent.change(screen.getByLabelText('Name contains'), { target: { value: 'ad' } });
    expect(set).toHaveBeenLastCalledWith('ad');
    fireEvent.click(screen.getByRole('button', { name: 'Is empty' }));
    expect(set).toHaveBeenLastCalledWith({ empty: 'null' });
  });

  it('shows an empty box while the filter is empty-or-not', () => {
    const { column: col } = column({ empty: 'null' });
    render(<TextFilterControl column={col} label="Name" close={noop} />);
    expect((screen.getByLabelText('Name contains') as HTMLInputElement).value).toBe('');
  });
});

describe('choice filter', () => {
  const counts = new Map<unknown, number>([
    ['won', 3],
    ['lost', 1],
    [null, 2],
  ]);

  it('lists the choices with counts, blank last by name, and ticks them at once', () => {
    const set = vi.fn<(value: unknown) => void>();
    const col = { getFilterValue: () => undefined, setFilterValue: set, getFacetedUniqueValues: () => counts };
    render(<ChoiceFilterControl column={col} label="Stage" close={noop} colors={{ won: 'green' }} />);
    expect(screen.getAllByRole('checkbox').map((box) => box.closest('label')?.textContent)).toEqual([
      '(Blank)2',
      'lost1',
      'won3',
    ]);
    fireEvent.click(screen.getByLabelText(/won/));
    expect(set).toHaveBeenLastCalledWith(['won']);
    fireEvent.click(screen.getByLabelText(/Blank/));
    expect(set).toHaveBeenLastCalledWith([null]);
  });

  it('keeps a ticked choice listed with none when the other filters hide it', () => {
    const col = {
      getFilterValue: () => ['ghost'],
      setFilterValue: vi.fn<(value: unknown) => void>(),
      getFacetedUniqueValues: () => new Map<unknown, number>(),
    };
    render(<ChoiceFilterControl column={col} label="Stage" close={noop} colors={undefined} />);
    expect(screen.getByLabelText(/ghost/)).toBeTruthy();
    expect((screen.getByLabelText(/ghost/) as HTMLInputElement).checked).toBe(true);
  });
});
