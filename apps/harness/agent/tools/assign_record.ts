import { defineTool } from 'eve/tools';
import * as z from 'zod';
import { object, recordId } from '../lib/schemas';
import { crmRequest, recordsPath, segment, crmOutput } from '../lib/backend';

export default defineTool({
  description:
    'Assign a member to a record, such as a task, deal or prospect. A record can have any number of assignees, each with a role: ASSIGNEE (does the work, the default), COLLABORATOR (helps), REVIEWER (checks the result) or OBSERVER (can only read). Being assigned opens the record to that member. Assigning someone who already holds a role changes their role. `user_id` comes from list_members. Needs the right to change the record.',
  inputSchema: z.object({
    object,
    id: recordId,
    user_id: z.string().describe('The member to assign: a user id from list_members.'),
    role: z.enum(['ASSIGNEE', 'COLLABORATOR', 'REVIEWER', 'OBSERVER']).optional(),
  }),
  execute: (input, ctx) =>
    crmRequest(ctx, 'POST', `${recordsPath(input.object)}/${segment(input.id)}/assignments`, {
      user_id: input.user_id,
      ...(input.role ? { role: input.role } : {}),
    }),
  toModelOutput: crmOutput,
});
