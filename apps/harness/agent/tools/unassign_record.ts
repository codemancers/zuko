import { defineTool } from 'eve/tools';
import * as z from 'zod';
import { object, recordId } from '../lib/schemas';
import { crmRequest, recordsPath, segment, crmOutput } from '../lib/backend';

export default defineTool({
  description:
    'Take a member off a record. The record stays and the others stay assigned; the member loses the access that being assigned gave them, unless their role or a share still gives it. Needs the right to change the record.',
  inputSchema: z.object({
    object,
    id: recordId,
    user_id: z.string().describe('The member to remove: a user id from list_assignments or list_members.'),
  }),
  execute: (input, ctx) =>
    crmRequest(ctx, 'DELETE', `${recordsPath(input.object)}/${segment(input.id)}/assignments/${segment(input.user_id)}`),
  toModelOutput: crmOutput,
});
