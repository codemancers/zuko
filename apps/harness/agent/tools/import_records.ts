import { defineTool } from 'eve/tools';
import * as z from 'zod';
import { object, recordId, assignee, sourceInput, sourceRef, restrictionsInput } from '../lib/schemas';
import { crmRequest, recordsPath, crmOutput } from '../lib/backend';

export default defineTool({
  description:
    "Save up to 200 records that came from another system (Apollo, ...), each with the system's ids and response. " +
    "Each record is found by those ids and reused if it exists, otherwise created, so sending the same items again never duplicates: an interrupted import is finished by sending it again. " +
    'The properties only fill fields that are empty (nothing a person entered is replaced), restrictions can only be turned on, a campaign is always left paused, and the response is kept beside earlier ones. ' +
    'An identity that matches more than one record, or a record that already has a different id from that system, is reported as conflicted and left alone. A name never matches; pass match.verified_email to reuse a record by an email the system has verified. ' +
    'It does no lookup in the other system and costs nothing. Import campaigns (sequences) before the people who link to them. ' +
    'One call at a time. The answer has one outcome per item (created, reused, updated, conflicted or error) with the record id, and a summary.',
  inputSchema: z.object({
    object,
    items: z
      .array(
        z.object({
          source: sourceInput,
          properties: z.record(z.string(), z.unknown()).describe("Fields to fill from the source, by field name (see describe_object_type)."),
          restrictions: restrictionsInput,
          owner_id: assignee,
          team_id: assignee,
          record_id: recordId.optional().describe('Attach the source to this record instead of finding one by its ids.'),
          links: z
            .array(
              z.object({
                association: z.string().describe('The link name, e.g. "prospect_campaign".'),
                target: z
                  .union([z.object({ record_id: recordId }), z.object({ source: sourceRef })])
                  .describe('The record to link to, by id or by the source system\'s id.'),
                meta: z.record(z.string(), z.unknown()).optional().describe("What the source said about the link (status, dates)."),
              }),
            )
            .max(50)
            .optional(),
        }),
      )
      .min(1)
      .max(200),
  }),
  execute: (input, ctx) => crmRequest(ctx, 'POST', `${recordsPath(input.object)}/batch`, { items: input.items }),
  toModelOutput: crmOutput,
});
