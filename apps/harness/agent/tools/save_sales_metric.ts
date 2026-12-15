import { metricSchema, withNeeds } from '@zuko/metrics';
import { defineTool } from 'eve/tools';
import { crmOutput, crmRequest, recordsPath } from '../lib/backend';

const METRIC_OBJECT = 'sales_metric';
const records = recordsPath(METRIC_OBJECT);
const PAGE_SIZE = 200;
const MAX_PAGES = 100;

type Stored = { results?: { id: string; properties?: { name?: string } }[] };

export default defineTool({
  description:
    'Define a sales metric for the reports page, or change one that exists. Every field named in needs, scope, dimension, series and period must be a real field of the object it reads: check with describe_object_type first. A metric with the same name is replaced.',
  inputSchema: metricSchema,
  execute: async (input, ctx) => {
    const metric = withNeeds(input);
    const wanted = metric.name.trim().toLowerCase();

    // Walk every page: a name found on page two is still the same metric, and missing it
    // would quietly leave the team with two metrics of the same name.
    let match: { id: string } | undefined;
    for (let page = 1; !match && page <= MAX_PAGES; page++) {
      const stored = await crmRequest(ctx, 'POST', `${records}/filter`, {
        pagination: { page, page_size: PAGE_SIZE },
      });
      if (stored && typeof stored === 'object' && 'zuko_error' in stored) return stored;

      const rows = (stored as Stored).results ?? [];
      match = rows.find((row) => row.properties?.name?.toLowerCase() === wanted);
      if (rows.length < PAGE_SIZE) break;
    }

    const properties = {
      name: metric.name,
      reads: metric.object,
      definition: JSON.stringify(metric, null, 2),
    };

    return match
      ? crmRequest(ctx, 'PATCH', `${records}/${match.id}`, { properties })
      : crmRequest(ctx, 'POST', records, { properties });
  },
  toModelOutput: crmOutput,
});
