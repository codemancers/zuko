import { defineTool } from 'eve/tools';
import * as z from 'zod';
import { object, filterGroups, ownedBy } from '../lib/schemas';
import { crmRequest, recordsPath, crmOutput } from '../lib/backend';

export default defineTool({
  description:
    'How many records of an object type match some filters, without listing them. Use it for "how many ...?" questions, never count the rows of a page. Takes the same filters as filter_records, and counts only what the user may see.',
  inputSchema: z.object({
    object,
    filter_groups: filterGroups,
    assigned_to: z
      .string()
      .optional()
      .describe('Only records this member is assigned to, in any role: "me" for yourself, or a user id from list_members. For example, "how many tasks are assigned to me?".'),
    owned_by: ownedBy,
  }),
  execute: async (input, ctx) => {
    const result = await crmRequest(ctx, 'POST', recordsPath(input.object) + '/filter', {
      filter_groups: input.filter_groups,
      assigned_to: input.assigned_to,
      owned_by: input.owned_by,
      pagination: { page: 1, page_size: 1 },
    });
    const total = (result as { metadata?: { total_elements?: unknown } } | null)?.metadata
      ?.total_elements;
    // An error, or anything that is not a count, goes back as it came.
    return typeof total === 'number' ? { object: input.object, count: total } : result;
  },
  toModelOutput: crmOutput,
});
