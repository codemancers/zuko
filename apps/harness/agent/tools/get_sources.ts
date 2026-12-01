import { defineTool } from 'eve/tools';
import * as z from 'zod';
import { recordId } from '../lib/schemas';
import { crmRequest, crmOutput } from '../lib/backend';

export default defineTool({
  description:
    "What outside systems (Apollo, ...) said about records: their ids and when each was fetched, newest first. Pass record_ids to see the sources of records, or sources to find the records that hold a provider's ids (the id crosswalk; ids no readable record holds come back in unmatched). The payloads are large, so they are left out unless include_payload is true; history adds every earlier response, not only the current one.",
  inputSchema: z.object({
    record_ids: z.array(recordId).min(1).max(200).optional(),
    sources: z
      .array(
        z.object({
          provider: z.string(),
          subject: z.enum(['PERSON', 'ORGANIZATION', 'CAMPAIGN']),
          id: z.string().describe("The provider's id, primary or secondary."),
        }),
      )
      .min(1)
      .max(200)
      .optional(),
    include_payload: z.boolean().optional(),
    history: z.boolean().optional(),
  }),
  execute: (input, ctx) => crmRequest(ctx, 'POST', 'sources/query', input),
  toModelOutput: crmOutput,
});
