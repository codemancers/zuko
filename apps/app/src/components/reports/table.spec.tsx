import { fireEvent, render, screen } from '@testing-library/react';
import { Table } from './table';
import type { Column } from '@/lib/reports/table';

const row = (label: string, value: number | null) => ({ series: 'Leads', label, value });
const owners = ['Priya', 'Sam', 'Mei', 'Diego', 'Ada', 'Kofi'];

const columns: Column[] = [
  { label: 'Owner', kind: 'person', values: owners.map((name, i) => row(name, 60 - i * 7)) },
  { label: 'Leads', kind: 'number', values: owners.map((name, i) => row(name, 60 - i * 7)) },
];

const names = () =>
  [...document.querySelectorAll('tbody tr')].map((line) => line.querySelector('td')?.textContent);

describe('Table', () => {
  it('shows a page of rows at a time', () => {
    render(<Table columns={columns} pageSize={2} />);
    expect(names()).toEqual(['Priya', 'Sam']);
    expect(screen.getByText('Page 1 of 3')).toBeTruthy();
  });

  it('holds ten rows a page when it is not told otherwise', () => {
    render(<Table columns={columns} pageSize={null} />);
    expect(names()).toHaveLength(6);
    // Six rows fit on one page, so there is nothing to page through.
    expect(screen.queryByLabelText('Next page')).toBeNull();
  });

  it('walks through the pages', () => {
    render(<Table columns={columns} pageSize={2} />);
    fireEvent.click(screen.getByLabelText('Next page'));
    expect(names()).toEqual(['Mei', 'Diego']);
    fireEvent.click(screen.getByLabelText('Previous page'));
    expect(names()).toEqual(['Priya', 'Sam']);
  });

  it('stops at the ends', () => {
    render(<Table columns={columns} pageSize={4} />);
    expect(screen.getByLabelText('Previous page')).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByLabelText('Next page'));
    expect(screen.getByLabelText('Next page')).toHaveProperty('disabled', true);
  });

  it('sorts by a column when its header is used, and turns round when used again', () => {
    render(<Table columns={columns} pageSize={3} />);

    // Numbers open at their largest, which is what a report is usually asked for.
    fireEvent.click(screen.getByRole('button', { name: /Leads/ }));
    expect(names()).toEqual(['Priya', 'Sam', 'Mei']);
    fireEvent.click(screen.getByRole('button', { name: /Leads/ }));
    expect(names()).toEqual(['Kofi', 'Ada', 'Diego']);
  });

  it('says which column it is sorted by, for anyone not looking at the arrow', () => {
    render(<Table columns={columns} pageSize={3} />);
    fireEvent.click(screen.getByRole('button', { name: /Owner/ }));
    const header = screen.getByRole('columnheader', { name: /Owner/ });
    expect(header.getAttribute('aria-sort')).toBe('ascending');
    expect(screen.getByRole('columnheader', { name: /Leads/ }).getAttribute('aria-sort')).toBe(
      'none',
    );
  });

  it('goes back to the first page when the sort changes', () => {
    render(<Table columns={columns} pageSize={2} />);
    fireEvent.click(screen.getByLabelText('Next page'));
    expect(screen.getByText('Page 2 of 3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Leads/ }));
    expect(screen.getByText('Page 1 of 3')).toBeTruthy();
  });

  it('says so when there is nothing to show', () => {
    render(<Table columns={[]} pageSize={10} />);
    expect(screen.getByText('No data')).toBeTruthy();
  });
});

describe('Table, drawing records', () => {
  const records = [
    { name: 'Northwind renewal', owner: 'Priya', stage: 'Closed won', closed: '2026-12-18', amount: 48000 },
    { name: 'Globex pilot', owner: 'Mei', stage: 'Qualifying', closed: null, amount: 12000 },
  ];
  const fields: Column[] = [
    { label: 'Deal', kind: 'primary', field: 'name' },
    { label: 'Owner', kind: 'person', field: 'owner' },
    { label: 'Stage', kind: 'badge', field: 'stage' },
    { label: 'Closed', kind: 'date', field: 'closed' },
    { label: 'Amount', kind: 'number', field: 'amount' },
  ];

  it('draws every kind of column from the field it names', () => {
    render(<Table columns={fields} records={records} pageSize={10} />);

    // primary and person read as text, each styled its own way.
    expect(screen.getByText('Northwind renewal').className).toContain('font-medium');
    expect(screen.getByText('Priya')).toBeTruthy();
    // A badge is a badge.
    expect(screen.getByText('Qualifying').getAttribute('data-slot')).toBe('badge');
    // A date carries the day it holds, whatever the reader's locale shows.
    expect(screen.getByText(new Date('2026-12-18').toLocaleDateString()).closest('time')).toBeTruthy();
    expect(screen.getByText('48,000')).toBeTruthy();
  });

  it('shows a dash where a record has nothing', () => {
    render(<Table columns={fields} records={records} pageSize={10} />);
    expect(screen.getAllByText('—')).toHaveLength(1);
  });

  it('sorts records by a column, numbers largest first and names from A', () => {
    render(<Table columns={fields} records={records} pageSize={10} />);

    fireEvent.click(screen.getByRole('button', { name: /Amount/ }));
    expect(names()).toEqual(['Northwind renewal', 'Globex pilot']);

    fireEvent.click(screen.getByRole('button', { name: /Deal/ }));
    expect(names()).toEqual(['Globex pilot', 'Northwind renewal']);
  });
});
