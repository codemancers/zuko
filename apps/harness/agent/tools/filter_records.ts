import { defineTool } from 'eve/tools';
import * as z from 'zod';
import { object, filterGroups, ownedBy } from '../lib/schemas';
import { crmRequest, recordsPath, crmOutput } from '../lib/backend';

export default defineTool({
  description:
    'Find records with filters (equals, ranges, IN, null checks, contains/starts/ends with), sorting and paging. Only filterable fields can be used.',
  inputSchema: z.object({
    object,
    filter_groups: filterGroups,
    pagination: z
      .object({
        page: z.number().int().min(1).optional(),
        page_size: z.number().int().min(1).max(100).optional(),
      })
      .optional(),
    sort: z
      .object({ field: z.string(), direction: z.enum(['ASC', 'DESC', 'asc', 'desc']) })
      .optional(),
    assigned_to: z
      .string()
      .optional()
      .describe('Only records this member is assigned to, in any role: "me" for yourself, or a user id from list_members. Use it to find your tasks.'),
    owned_by: ownedBy,
    include_links: z
      .boolean()
      .optional()
      .describe('Also return who each record is linked to, by kind.'),
  }),
  execute: (input, ctx) =>
    crmRequest(ctx, 'POST', recordsPath(input.object) + '/filter', {
      filter_groups: input.filter_groups,
      assigned_to: input.assigned_to,
      owned_by: input.owned_by,
      pagination: input.pagination,
      sort: input.sort,
      include: input.include_links ? ['associations'] : [],
    }),
  toModelOutput: crmOutput,
});
