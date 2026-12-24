import {
  chartColor,
  highest,
  niceTicks,
  periodFormatter,
  pivot,
  seriesKey,
  wrapLabel,
} from './series';

const month = (label: string, value: number | null) => ({ series: 'Leads', label, value });

describe('pivot', () => {
  it('turns a row per label into a row per label with a column per series', () => {
    expect(
      pivot([
        { name: 'Leads', results: [month('2026-10', 231), month('2026-11', 248)] },
        { name: 'Won', results: [month('2026-10', 29), month('2026-11', 34)] },
      ]),
    ).toEqual([
      { label: '2026-10', leads: 231, won: 29 },
      { label: '2026-11', leads: 248, won: 34 },
    ]);
  });

  it('keeps labels in the order they first appear', () => {
    const rows = pivot([
      { name: 'Leads', results: [month('March', 1), month('January', 2)] },
      { name: 'Won', results: [month('February', 3)] },
    ]);
    expect(rows.map((row) => row.label)).toEqual(['March', 'January', 'February']);
  });

  it('gives every series a column at every label, null where it has nothing', () => {
    const rows = pivot([
      { name: 'Leads', results: [month('2026-10', 231)] },
      { name: 'Won', results: [month('2026-11', 34)] },
    ]);
    expect(rows).toEqual([
      { label: '2026-10', leads: 231, won: null },
      { label: '2026-11', leads: null, won: 34 },
    ]);
  });

  it('keeps a null value as a gap rather than a zero', () => {
    expect(pivot([{ name: 'Leads', results: [month('2026-12', null)] }])).toEqual([
      { label: '2026-12', leads: null },
    ]);
  });

  it('has nothing to draw when there are no series', () => expect(pivot([])).toEqual([]));
});

describe('chartColor', () => {
  it('walks the theme palette', () => {
    expect(chartColor(0)).toBe('var(--chart-1)');
    expect(chartColor(4)).toBe('var(--chart-5)');
  });
  it('starts again after five, so a sixth series still has a colour', () =>
    expect(chartColor(5)).toBe('var(--chart-1)'));
});

describe('seriesKey', () => {
  it('is a name a CSS variable can be built from', () => {
    // "--color-Deals won" is not a variable the browser keeps, so the series would lose its colour.
    expect(seriesKey('Deals won')).toBe('deals-won');
    expect(seriesKey('Leads')).toBe('leads');
    expect(seriesKey('Time to first reply (days)')).toBe('time-to-first-reply-days');
  });
  it('always gives something back', () => expect(seriesKey('???')).toBe('series'));
});

describe('periodFormatter', () => {
  it('writes a month as its name inside one year', () => {
    const write = periodFormatter(['2026-07', '2026-08', '2026-12']);
    expect(write('2026-07')).toBe('Jul');
    expect(write('2026-12')).toBe('Dec');
  });

  it('carries the year once the range crosses one', () => {
    const write = periodFormatter(['2026-11', '2026-12', '2027-01']);
    expect(write('2026-12')).toBe('Dec 2026');
    expect(write('2027-01')).toBe('Jan 2027');
  });

  it('leaves a label that is not a month exactly as the metric wrote it', () => {
    const write = periodFormatter(['Qualifying', 'Discovery']);
    expect(write('Qualifying')).toBe('Qualifying');
  });
});

describe('niceTicks', () => {
  it('climbs in round steps rather than stopping at the data', () => {
    // 231 would otherwise give ticks like 0, 58, 116.
    expect(niceTicks(231).ticks).toEqual([0, 50, 100, 150, 200, 250]);
    expect(niceTicks(231).top).toBe(250);
  });

  it('keeps the steps round at any size', () => {
    expect(niceTicks(9).ticks).toEqual([0, 2, 4, 6, 8, 10]);
    expect(niceTicks(4800).ticks).toEqual([0, 1000, 2000, 3000, 4000, 5000]);
  });

  it('reaches past the largest value, never short of it', () => {
    for (const max of [1, 7, 23, 99, 101, 1234]) {
      expect(niceTicks(max).top).toBeGreaterThanOrEqual(max);
    }
  });

  it('has something to draw with no data at all', () => expect(niceTicks(0).ticks).toEqual([0, 1]));
});

describe('highest', () => {
  it('is the largest number drawn, across every series', () => {
    const rows = pivot([
      { name: 'Leads', results: [month('a', 231), month('b', 248)] },
      { name: 'Won', results: [month('a', 29), month('b', 300)] },
    ]);
    expect(highest(rows, ['leads', 'won'])).toBe(300);
  });
  it('ignores the ones with no value', () => {
    const rows = pivot([{ name: 'Leads', results: [month('a', null)] }]);
    expect(highest(rows, ['leads'])).toBe(0);
  });
});

describe('wrapLabel', () => {
  it('leaves a label that fits on one line', () => {
    expect(wrapLabel('Referral')).toEqual(['Referral']);
  });

  it('breaks between words rather than through them', () => {
    expect(wrapLabel('Paid search')).toEqual(['Paid', 'search']);
  });

  it('says with an ellipsis that there was more than two lines of it', () => {
    const lines = wrapLabel('Outbound and partner referrals');
    expect(lines).toHaveLength(2);
    expect(lines.at(-1)?.endsWith('…')).toBe(true);
  });

  it('cuts a single word too long for a line', () => {
    expect(wrapLabel('Recommendations')).toEqual(['Recommend…']);
  });

  it('takes the line length and count it is given', () => {
    expect(wrapLabel('Referral partners and events', 20, 1)).toEqual(['Referral partners…']);
  });
});
