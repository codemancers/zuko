import { metricSchema, withNeeds } from '@zuko/metrics';
import { defineTool } from 'eve/tools';
import { crmOutput, crmRequest, recordsPath } from '../lib/backend';

const METRIC_OBJECT = 'sales_metric';
const records = recordsPath(METRIC_OBJECT);

type Stored = { results?: { id: string; properties?: { name?: string } }[] };

export default defineTool({
  description:
    'Define a sales metric for the reports page, or change one that exists. Every field named in needs, scope, dimension, series and period must be a real field of the object it reads: check with describe_object_type first. A metric with the same name is replaced.',
  inputSchema: metricSchema,
  execute: async (input, ctx) => {
    const metric = withNeeds(input);
    const stored = await crmRequest(ctx, 'POST', `${records}/filter`, {
      pagination: { page: 1, page_size: 200 },
    });
    if (stored && typeof stored === 'object' && 'zuko_error' in stored) return stored;

    const match = ((stored as Stored).results ?? []).find(
      (row) => row.properties?.name?.toLowerCase() === metric.name.trim().toLowerCase(),
    );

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
