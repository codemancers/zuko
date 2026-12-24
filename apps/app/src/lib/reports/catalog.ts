import { defineCatalog } from '@json-render/core';
import { schema } from '@json-render/react/schema';
import { z } from 'zod';

/**
 * The report catalog. Components never fetch data and never work numbers out: every number on a
 * report is one row of a metric's results, held in report state under `/results/<metric id>` and
 * bound into a component by path:
 *
 *   { "results": { "$state": "/results/leads_by_owner" } }
 *
 * Nesting is documented on each component rather than enforced: a catalog entry describes its own
 * props and slots, and children are element ids in a flat map, so no schema here can say which
 * types a slot accepts.
 */

/** One row of a metric's results: a measure, what it is broken down by, and the two values. */
export const metricResult = z.object({
  /** Which measure the row counts, e.g. "Leads". */
  series: z.string(),
  /** The category or period the row covers, e.g. "Priya" or "2026-11". */
  label: z.string(),
  /** The value for the report period; null means no data and reads as a dash. */
  value: z.number().nullable(),
  /** The same measure one period earlier, when the report compares periods. */
  previous: z.number().nullable().optional(),
});

/** Rows as a component receives them, once the renderer has resolved the state path. */
export const metricResults = z.array(metricResult);

/**
 * One record as a report reads it: a flat row of fields, held in state under `/records/<id>`.
 * A metric only ever counts, so this is where a name, a person, a stage or a date comes from.
 */
export const recordRow = z.record(z.string(), z.union([z.string(), z.number(), z.null()]));

export const recordRows = z.array(recordRow);

export const reportCatalog = defineCatalog(schema, {
  components: {
    Dashboard: {
      props: z.object({}),
      slots: ['filters', 'default'],
      description:
        'The root of a report. Put one FilterBar in the filters slot (optional) and one or ' +
        'more Sections in the default slot. Nothing else belongs at the root. A report\'s ' +
        'title and description belong to the report itself, not to its content, so they are ' +
        'the page header around this, not props here.',
    },

    FilterBar: {
      props: z.object({}),
      description:
        'The filters a report is read through, kept in view as it is scrolled. Holds ' +
        'DateRangeFilters and SelectFilters, and sits in the Dashboard\'s filters slot. What a ' +
        'filter is set to is written into state; nothing reads it back yet.',
    },

    DateRangeFilter: {
      props: z.object({
        label: z.string(),
        /**
         * The period being read: a named span that follows time, or `{ min, max }` ISO
         * timestamps for days someone picked. Bind it with
         * `{ "$bindState": "/filters/<name>" }` so a choice is written back.
         */
        value: z
          .union([
            z.object({
              preset: z.enum(['today', 'yesterday', '7d', '30d', '90d', 'mtd', 'qtd', 'ytd']),
            }),
            z.object({ min: z.string(), max: z.string() }),
          ])
          .nullable(),
      }),
      description:
        'When a report is read over. Offers today, yesterday, the last 7, 30 or 90 days, and ' +
        'month, quarter or year to date, or any two days picked on a calendar. Bind value with ' +
        '{ "$bindState": "/filters/<name>" }. A chosen span is written by name — ' +
        '{ "preset": "qtd" } — and worked out into days whenever the report is read, so a saved ' +
        'report keeps following time. Days picked on the calendar are written as they were ' +
        'picked, { "min", "max" }, and stay there.',
    },

    SelectFilter: {
      props: z.object({
        label: z.string(),
        options: z.array(z.object({ value: z.string(), label: z.string() })),
        placeholder: z.string().nullable(),
        value: z.string().nullable(),
      }),
      description:
        'One choice out of a list — an owner, a stage, a source. Bind value with ' +
        '{ "$bindState": "/filters/<name>" } and the chosen value is written there.',
    },

    Section: {
      props: z.object({
        title: z.string(),
        description: z.string().nullable(),
      }),
      slots: ['default'],
      description:
        'One part of a report, under a heading. Holds Kpis and Rows, in the order they should ' +
        'be read. Sections sit in a Dashboard and nowhere else.',
    },

    Row: {
      props: z.object({
        height: z.enum(['240', '320', '400', '480', '560', '640']).nullable(),
      }),
      slots: ['default'],
      description:
        'A band of Cards side by side on a twelve-column grid. Holds Cards only; their widths ' +
        'should add up to twelve, and they stack on a narrow screen. height fixes how tall the ' +
        'cards are, in pixels; leave it out and the row is as tall as what is in it.',
    },

    Kpis: {
      props: z.object({}),
      slots: ['default'],
      description:
        'A band of headline numbers. Holds Kpis only, up to six across; they wrap on a narrow ' +
        'screen. Sits straight in a Section, above the Rows it summarises.',
    },

    Kpi: {
      props: z.object({
        label: z.string(),
        results: metricResults,
        format: z.enum(['number', 'percent']),
        goodWhen: z.enum(['up', 'down']),
      }),
      description:
        'One headline number: bind results to a metric with no breakdown, e.g. ' +
        '{ "$state": "/results/leads_total" }, and the first row is the number. It shows the ' +
        'change against that row\'s previous value, coloured by goodWhen — up for numbers that ' +
        'should grow, down for ones that should fall. A null value reads as a dash.',
    },

    TimeSeries: {
      props: z.object({
        series: z.array(
          z.object({
            name: z.string(),
            results: metricResults,
          }),
        ),
        type: z.enum(['line', 'bar']),
      }),
      description:
        'One or more measures over time. Each series is a name and the rows it draws, bound ' +
        'with { "$state": "/results/<id>" }; a measure with nothing for a period is a gap, not ' +
        'a zero. type is line for the shape of a trend, bar for periods read one against another.',
    },

    Bars: {
      props: z.object({
        results: metricResults,
        orientation: z.enum(['horizontal', 'vertical']).nullable(),
      }),
      description:
        'A metric broken down by a value (stage, source, owner), as bars. Bind results to ' +
        '{ "$state": "/results/<id>" }. orientation defaults to horizontal: bars grow to the ' +
        'right with their labels down the side, which is what named categories want, and what a ' +
        'narrow card (quarter or third width) needs. Use vertical for short labels in a wide ' +
        'card, where bars growing upwards read as a shape: there the labels wrap onto two lines.',
    },

    Table: {
      props: z.object({
        columns: z.array(
          z.object({
            label: z.string(),
            kind: z.enum(['text', 'primary', 'number', 'date', 'person', 'badge']),
            /** For a summary table: the metric whose rows this column draws. */
            values: metricResults.nullable(),
            /** For a table of records: the field in each record this column reads. */
            field: z.string().nullable(),
            /** A number column reads plain unless it is money. */
            format: z.enum(['plain', 'currency']).nullable(),
            /** The ISO code an amount is in, e.g. USD. */
            currency: z.string().nullable(),
          }),
        ),
        records: recordRows.nullable(),
        pageSize: z.number().int().positive().nullable(),
        defaultSort: z
          .object({
            /** The column to open sorted by, named by its field or its label. */
            field: z.string(),
            direction: z.enum(['asc', 'desc']),
          })
          .nullable(),
      }),
      description:
        'Rows in full, sortable by any column and read a page at a time (pageSize, ten by ' +
        'default). A table draws one of two things. Records: bind records to ' +
        '{ "$state": "/records/<id>" } and give each column the field it reads — this is where ' +
        'a name, a person, a stage or a date comes from. Or a summary of metrics: leave records ' +
        'out and bind each column\'s values to { "$state": "/results/<id>" }, where a number ' +
        'column shows that metric\'s numbers and any other kind shows what it is broken down by. ' +
        'defaultSort opens the table on a column of its choosing; without it the rows arrive in ' +
        'the order the data came back.',
    },

    Leaderboard: {
      props: z.object({
        results: metricResults,
        limit: z.number().int().positive().nullable(),
      }),
      description:
        'A ranking: who is ahead on a metric broken down by a value (owner, source, stage), ' +
        'biggest first, with each row\'s change against the period before. Bind results to ' +
        '{ "$state": "/results/<id>" }. limit cuts the list; left out, it shows every row. ' +
        'Rows with no value sit at the bottom.',
    },

    Card: {
      props: z.object({
        title: z.string(),
        subtitle: z.string().nullable(),
        width: z
          .enum(['quarter', 'third', 'half', 'two-thirds', 'three-quarters', 'full'])
          .nullable(),
      }),
      slots: ['controls', 'default'],
      description:
        'A titled frame around one visual: a TimeSeries, Bars, Leaderboard or Table, with an ' +
        'optional Kpi before it to summarise what the visual shows. width is how much of its ' +
        'Row it takes on a wide screen — quarter (3 columns), third (4), half (6), two-thirds ' +
        '(8), three-quarters (9) or full (12) — and defaults to half. The controls slot takes ' +
        'one SelectFilter, shown in the header, for narrowing what this card shows.',
    },
  },
  actions: {},
});
