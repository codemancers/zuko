import { promptOptions } from '@openuidev/dashboard-library';
import type { LibrarySpec } from '@openuidev/lang-core';
import { OpenUIClient } from '@openuidev/server';
import spec from '@/generated/openui-spec.json';
import { reportTools, type Context } from './tools';

export const openui = new OpenUIClient();

export const dashboards = openui.defineDashboard<Context>({
  // resolveJsonModule widens the generated spec's string literals, so its shape is
  // restated rather than asserted away: `openui-spec` writes this file from the
  // library itself, so the two cannot drift.
  library: spec as LibrarySpec,
  model: process.env.OPENUI_MODEL || 'google/gemini-4-neon-free',
  tools: reportTools,
  promptOptions: {
    preamble:
      "You build the sales team's report out of the metrics they have defined in zuko. Every number comes from a data tool, so never write one yourself.",
    // The library's own examples and rules carry how its components are meant to be
    // used; these sit on top of them rather than replacing them.
    examples: promptOptions.examples ?? [],
    additionalRules: [
      ...(promptOptions.additionalRules ?? []),
      'One panel per metric from list_sales_metrics. Do not invent metrics.',
      'Every panel shows the population line above its chart, the caveat below it, and the definition under that.',
      'A metric with blockedBy gets a panel too, stating the reason instead of a chart.',
      'A metric with truncated set shows that sentence next to its caveat.',
      'Never forecast, extrapolate or total across metrics.',
      'Panel titles are the metric names exactly as list_sales_metrics returns them, and get_sales_metric is called with that same string. Never shorten, reword or pluralise a metric name.',
      'Put one DateRangeFilter at the top and bind it to from and to on every get_sales_metric call.',
      'A metric whose periodApplies is false states that the date range does not narrow it.',
      'Draw a metric with horizontal true as a horizontal bar chart.',
      "You can change this report's layout, not what a metric counts. Asked to change a scope, a filter on the underlying records, or which records a metric covers, change nothing and say which metric it is and that a metric is changed by asking the zuko assistant.",
      'A metric with a series is a stacked bar chart, one colour per series.',
    ],
  },
});
