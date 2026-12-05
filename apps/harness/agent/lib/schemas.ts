import * as z from 'zod';

export const OPERATORS = [
  'EQUALS',
  'NOT_EQUALS',
  'GREATER_THAN',
  'LESS_THAN',
  'GREATER_THAN_OR_EQUAL_TO',
  'LESS_THAN_OR_EQUAL_TO',
  'BETWEEN',
  'IN',
  'NOT_IN',
  'IS_NULL',
  'IS_NOT_NULL',
  'CONTAINS',
  'STARTS_WITH',
  'ENDS_WITH',
] as const;
export const object = z
  .string()
  .describe('Singular object type name, e.g. "deal". See list_object_types.');
export const recordId = z.string().describe('Record id (a string of digits).');
export const commentId = z
  .string()
  .describe('Comment id (a string of digits), from list_comments or get_record_activity.');
export const commentBody = z
  .string()
  .min(1)
  .max(10000)
  .describe('The comment, in markdown, at most 10,000 characters.');
export const mentions = z
  .array(z.string())
  .max(20)
  .optional()
  .describe(
    'Member user ids from list_members to mention. Each must be able to see the record, or the call is refused.',
  );
export const pageBefore = z
  .string()
  .optional()
  .describe('The next_before value of the previous page, to read the items before it.');
export const pageLimit = z
  .number()
  .int()
  .min(1)
  .max(100)
  .optional()
  .describe('Items per page (default 50).');
export const link = z
  .string()
  .describe(
    'The link\'s name, from the "associations" in describe_object_type, e.g. "contact_company" or "deal_primary_contact".',
  );
export const sortParam = z
  .string()
  .optional()
  .describe('"field,asc" or "field,desc"; created_at, updated_at or a filterable field.');
export const assignee = z
  .string()
  .nullable()
  .optional()
  .describe('Member user id from list_members; null leaves it unassigned.');

export const ownedBy = z
  .string()
  .optional()
  .describe(
    'Only records this member owns: "me" for yourself, or a user id from list_members. The owner is who the record belongs to (the creator, unless changed), which is different from being assigned to it.',
  );

export const filterGroups = z
  .array(
    z.object({
      logical_operator: z
        .enum(['AND', 'OR'])
        .optional()
        .describe('How filters in this group combine (default AND). Groups combine with OR.'),
      filters: z.array(
        z.object({
          field_path: z
            .string()
            .describe(
              'A filterable field; a link field (filter by the linked records\' ids with IN, EQUALS, IS_NULL or IS_NOT_NULL, e.g. prospects by campaign), or from the other side of a link "reverse:<link name>" (e.g. the deals that name a contact); a member field that holds several (IN with member ids, or IS_NULL for none); a file field (IS_NOT_NULL has a file, IS_NULL has none); "assignee" (IN with member user ids, any role; null among them means nobody); or id, owner_id, team_id, created_by, updated_by (member user ids), created_at, updated_at.',
            ),
          operator: z.enum(OPERATORS),
          value: z.unknown().optional().describe('For single-value operators.'),
          values: z
            .array(z.unknown())
            .optional()
            .describe('For IN, NOT_IN and BETWEEN (two values).'),
        }),
      ),
    }),
  )
  .optional();

export const fileId = z
  .string()
  .regex(/^[1-9]\d{0,18}$/, 'A file id is a string of digits')
  .describe(
    'File id (a string of digits) from save_file, a record\'s file field, or a comment\'s files. Never file contents or a link.',
  );
export const fileIds = z
  .array(fileId)
  .max(10)
  .optional()
  .describe('Files to attach, by id. Files are uploaded first (save_file, or the person attaches them); they are never sent inline.');

export const sourceInput = z
  .object({
    provider: z.string().describe('The system the data came from, lowercase, e.g. "apollo".'),
    subject: z
      .enum(['PERSON', 'ORGANIZATION', 'CAMPAIGN'])
      .describe('What it describes: PERSON for a prospect, lead or contact; ORGANIZATION for a company; CAMPAIGN for a campaign.'),
    id: z.string().describe("The provider's id for this record (an Apollo Contact id, or a Sequence id)."),
    secondary_id: z.string().optional().describe("The provider's second id for the same thing, when it has one (an Apollo person id). Leave it out when unknown."),
    payload: z.record(z.string(), z.unknown()).describe("The provider's response as it was received, up to 1 MB. Kept apart from the properties."),
    fetched_at: z.string().optional().describe('When the provider returned it (ISO 8601); defaults to now.'),
    match: z
      .object({ verified_email: z.string().optional() })
      .optional()
      .describe('An email the provider has verified, used to reuse an existing record that has none of the ids. A name never matches.'),
  })
  .describe("Where the record came from: the provider's ids and its response.");
export const sourceRef = z.object({
  provider: z.string(),
  subject: z.enum(['PERSON', 'ORGANIZATION', 'CAMPAIGN']),
  id: z.string().describe("The provider's id, primary or secondary."),
});
export const restrictionsInput = z
  .record(z.string(), z.literal(true))
  .optional()
  .describe('Boolean fields to turn on because the source says so (unsubscribed, do_not_call, bounced). They can only be set, never cleared; leave out anything the source does not say.');
