import { defineTool } from 'eve/tools';
import * as z from 'zod';
import { object, recordId } from '../lib/schemas';
import { crmRequest, recordsPath, segment, crmOutput } from '../lib/backend';

export default defineTool({
  description:
    'Who is assigned to a record, with each member’s role. To find the records assigned to someone instead, use filter_records with assigned_to.',
  inputSchema: z.object({ object, id: recordId }),
  execute: (input, ctx) => crmRequest(ctx, 'GET', `${recordsPath(input.object)}/${segment(input.id)}/assignments`),
  toModelOutput: crmOutput,
});
