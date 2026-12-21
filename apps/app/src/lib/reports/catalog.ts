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
      props: z.object({
        title: z.string(),
        subtitle: z.string().nullable(),
      }),
      slots: ['filters', 'default'],
      description:
        'The root of a report. Put one FilterBar in the filters slot (optional) and one or ' +
        'more Sections in the default slot. Nothing else belongs at the root.',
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
      props: z.object({}),
      slots: ['default'],
      description:
        'A band of Cards side by side on a twelve-column grid. Holds Cards only; their widths ' +
        'should add up to twelve, and they stack on a narrow screen.',
    },

    Card: {
      props: z.object({
        title: z.string(),
        subtitle: z.string().nullable(),
        width: z.enum(['third', 'half', 'full']),
      }),
      slots: ['default'],
      description:
        'A titled frame around exactly one TimeSeries, Bars, Leaderboard or Table. width is how ' +
        'much of its Row it takes on a wide screen: third (4 columns), half (6) or full (12).',
    },
  },
  actions: {},
});
