import {
  firstDirection,
  page,
  pageCount,
  recordTableRows,
  sortRows,
  tableRows,
  type Column,
} from './table';

const owner = (label: string, value: number | null) => ({ series: 'Leads', label, value });

const columns: Column[] = [
  {
    label: 'Owner',
    kind: 'person',
    values: [owner('Priya', 86), owner('Sam', 71), owner('Mei', 64), owner('Unassigned', null)],
  },
  {
    label: 'Leads',
    kind: 'number',
    values: [owner('Priya', 86), owner('Sam', 71), owner('Mei', 64), owner('Unassigned', null)],
  },
  {
    label: 'Meetings',
    kind: 'number',
    values: [owner('Priya', 31), owner('Mei', 22)],
  },
];

describe('tableRows', () => {
  it('is a row per label with a cell per column', () => {
    const rows = tableRows(columns);
    expect(rows).toHaveLength(4);
    expect(rows[0].map((cell) => cell.text)).toEqual(['Priya', '86', '31']);
  });

  it('shows a dash where a column has nothing for that row', () => {
    // Sam is in Leads but not in Meetings.
    expect(tableRows(columns)[1].map((cell) => cell.text)).toEqual(['Sam', '71', '—']);
  });

  it('shows a dash for a number that came back empty', () => {
    expect(tableRows(columns)[3].map((cell) => cell.text)).toEqual(['Unassigned', '—', '—']);
  });

  it('keeps the order the metric returned until someone sorts it', () => {
    expect(tableRows(columns).map((row) => row[0].text)).toEqual([
      'Priya',
      'Sam',
      'Mei',
      'Unassigned',
    ]);
  });

  it('has nothing to show without columns', () => expect(tableRows([])).toEqual([]));
});

describe('sortRows', () => {
  const rows = tableRows(columns);

  it('sorts numbers by what they count', () => {
    expect(sortRows(rows, 1, 'desc', 'number').map((row) => row[0].text)).toEqual([
      'Priya',
      'Sam',
      'Mei',
      'Unassigned',
    ]);
    expect(sortRows(rows, 1, 'asc', 'number').map((row) => row[0].text)).toEqual([
      'Mei',
      'Sam',
      'Priya',
      'Unassigned',
    ]);
  });

  it('keeps an empty cell last whichever way the sort runs', () => {
    expect(sortRows(rows, 1, 'asc', 'number').at(-1)?.[0].text).toBe('Unassigned');
    expect(sortRows(rows, 1, 'desc', 'number').at(-1)?.[0].text).toBe('Unassigned');
    expect(sortRows(rows, 2, 'asc', 'number').at(-1)?.[0].text).toBe('Unassigned');
  });

  it('sorts text by what it says', () => {
    expect(sortRows(rows, 0, 'asc', 'person').map((row) => row[0].text)).toEqual([
      'Mei',
      'Priya',
      'Sam',
      'Unassigned',
    ]);
  });

  it('leaves what it was given alone', () => {
    const order = rows.map((row) => row[0].text);
    sortRows(rows, 1, 'asc', 'number');
    expect(rows.map((row) => row[0].text)).toEqual(order);
  });
});

describe('page', () => {
  const rows = tableRows(columns);

  it('cuts to the page asked for', () => {
    expect(page(rows, 0, 2).map((row) => row[0].text)).toEqual(['Priya', 'Sam']);
    expect(page(rows, 1, 2).map((row) => row[0].text)).toEqual(['Mei', 'Unassigned']);
  });

  it('runs out rather than wrapping', () => expect(page(rows, 5, 2)).toEqual([]));
});

describe('pageCount', () => {
  it('counts the pages a table takes', () => {
    expect(pageCount(4, 2)).toBe(2);
    expect(pageCount(5, 2)).toBe(3);
    expect(pageCount(10, 10)).toBe(1);
  });
  it('is one page even with nothing in it', () => expect(pageCount(0, 10)).toBe(1));
});

describe('recordTableRows', () => {
  const records = [
    { name: 'Northwind renewal', owner: 'Priya', stage: 'Closed won', closed: '2026-12-18', amount: 48000 },
    { name: 'Globex pilot', owner: 'Mei', stage: 'Closed won', closed: null, amount: 12000 },
  ];
  const fields: Column[] = [
    { label: 'Deal', kind: 'primary', field: 'name' },
    { label: 'Owner', kind: 'person', field: 'owner' },
    { label: 'Stage', kind: 'badge', field: 'stage' },
    { label: 'Closed', kind: 'date', field: 'closed' },
    { label: 'Amount', kind: 'number', field: 'amount' },
  ];

  it('is a row per record, reading the field each column names', () => {
    expect(recordTableRows(records, fields)[0].map((cell) => cell.text)).toEqual([
      'Northwind renewal',
      'Priya',
      'Closed won',
      '2026-12-18',
      '48,000',
    ]);
  });

  it('shows a dash for a field with nothing in it', () => {
    expect(recordTableRows(records, fields)[1].map((cell) => cell.text)).toEqual([
      'Globex pilot',
      'Mei',
      'Closed won',
      '—',
      '12,000',
    ]);
  });

  it('shows a dash for a field the record does not have at all', () => {
    const [row] = recordTableRows([{ name: 'A deal' }], fields);
    expect(row.map((cell) => cell.text)).toEqual(['A deal', '—', '—', '—', '—']);
  });

  it('keeps a number as a number, so the column sorts by size and not by spelling', () => {
    const rows = recordTableRows(
      [{ amount: 9 }, { amount: 48000 }, { amount: 100 }],
      [{ label: 'Amount', kind: 'number', field: 'amount' }],
    );
    expect(sortRows(rows, 0, 'desc', 'number').map((row) => row[0].text)).toEqual([
      '48,000',
      '100',
      '9',
    ]);
  });

  it('has nothing to show without records', () => expect(recordTableRows([], fields)).toEqual([]));
});

describe('firstDirection', () => {
  it('opens a number at its largest', () => expect(firstDirection('number')).toBe('desc'));
  it('opens a name at A', () => {
    for (const kind of ['text', 'primary', 'person', 'badge', 'date'] as const) {
      expect(firstDirection(kind)).toBe('asc');
    }
  });
});
