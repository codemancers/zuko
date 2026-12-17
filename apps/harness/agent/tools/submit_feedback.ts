import { defineTool } from 'eve/tools';
import * as z from 'zod';
import { crmOutput, crmRequest } from '../lib/backend';

export default defineTool({
  description:
    'Tell the Zuko team about the product itself: a bug, a confusing screen, an idea, or praise. ' +
    'Use it only when the person is clearly directing something at Zuko, not when they are describing ' +
    'their own business or data. Never invent feedback the person did not say.',
  inputSchema: z.object({
    kind: z
      .enum(['bug', 'idea', 'confusing', 'praise', 'other'])
      .describe('bug: something broken. idea: a feature request. confusing: hard to understand or use. praise: positive. other: anything else.'),
    body: z.string().min(1).max(4000).describe('What the person said, in their own words where possible.'),
    context: z
      .string()
      .max(500)
      .optional()
      .describe('What they were doing when they said it (e.g. the screen or task), if known. Never guess.'),
  }),
  // session_id is the chat this came from (ctx.session.id, the same id /chat/s/<id> opens);
  // read here, never asked of the model, so it can't be omitted or made up.
  execute: (input, ctx) => crmRequest(ctx, 'POST', 'feedback', { ...input, session_id: ctx.session.id }),
  toModelOutput: crmOutput,
});
