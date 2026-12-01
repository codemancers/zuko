import { defineTool } from 'eve/tools';
import * as z from 'zod';
import { object, recordId, assignee, sourceInput, restrictionsInput } from '../lib/schemas';
import { crmRequest, recordsPath, segment, crmOutput } from '../lib/backend';

export default defineTool({
  description:
    'Change some properties of a record; fields not mentioned stay as they are, and null clears an optional field. With source, the payload is attached to this record (kept beside earlier ones); the properties then only fill empty fields.',
  inputSchema: z.object({
    object,
    id: recordId,
    properties: z.record(z.string(), z.unknown()).optional(),
    owner_id: assignee,
    team_id: assignee,
    source: sourceInput,
    restrictions: restrictionsInput,
  }),
  execute: (input, ctx) =>
    crmRequest(ctx, 'PATCH', `${recordsPath(input.object)}/${segment(input.id)}`, {
      properties: input.properties,
      owner_id: input.owner_id,
      team_id: input.team_id,
      source: input.source,
      restrictions: input.restrictions,
    }),
  toModelOutput: crmOutput,
});
