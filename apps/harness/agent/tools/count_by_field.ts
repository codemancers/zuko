import { defineTool } from 'eve/tools';
import * as z from 'zod';
import { object, filterGroups, ownedBy } from '../lib/schemas';
import { crmRequest, recordsPath, crmOutput } from '../lib/backend';

export default defineTool({
  description:
    'Count records grouped by the values of one field, e.g. tasks per status, deals per stage, prospects per campaign. Returns each value with how many of the matching records have it (a null value is the records with none). Use it for "how many of each?" questions. Takes the same filters as filter_records.',
  inputSchema: z.object({
    object,
    field: z
      .string()
      .describe('A filterable field, a link field, or "reverse:<link name>" from the other side of a link, to group by the records it links to (each comes back with its name as `label`), or a member field that holds several (each member counted once per record), or one of "assignee" (who is assigned, in any role; a record with several is counted under each, and one with nobody under a null value), "owner_id", "created_by" or "updated_by" to count per person (each comes back with the member\'s name as `label`; use it for workload questions such as "how many tasks per person?"). See describe_object_type.'),
    filter_groups: filterGroups,
    assigned_to: z
      .string()
      .optional()
      .describe('Only records this member is assigned to, in any role: "me" for yourself, or a user id from list_members.'),
    owned_by: ownedBy,
  }),
  execute: (input, ctx) =>
    crmRequest(ctx, 'POST', recordsPath(input.object) + '/facets', {
      field: input.field,
      filter_groups: input.filter_groups,
      assigned_to: input.assigned_to,
      owned_by: input.owned_by,
    }),
  toModelOutput: crmOutput,
});
