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
