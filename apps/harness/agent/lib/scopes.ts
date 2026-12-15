/** OAuth scopes describe domain access; each tool requests only the resource it uses. */
export const toolScopes: Readonly<Record<string, string>> = {
  list_object_types: 'schema:read',
  describe_object_type: 'schema:read',
  list_members: 'directory:read',
  list_teams: 'directory:read',
  list_records: 'records:read',
  filter_records: 'records:read',
  count_records: 'records:read',
  count_by_field: 'records:read',
  get_record: 'records:read',
  get_record_history: 'records:read',
  get_sources: 'records:read',
  list_linked_records: 'records:read',
  list_assignments: 'records:read',
  list_comments: 'comments:read',
  get_record_activity: 'comments:read',
  add_comment: 'comments:write',
  update_comment: 'comments:write',
  delete_comment: 'comments:write',
  create_record: 'records:write',
  update_record: 'records:write',
  import_records: 'records:write',
  delete_record: 'records:delete',
  link_record: 'records:write',
  unlink_record: 'records:write',
  assign_record: 'records:write',
  unassign_record: 'records:write',
  // Files follow the record or comment they belong to, so these use the record scopes.
  get_file: 'records:read',
  save_file: 'records:write',
  request_file_upload: 'records:write',
  list_record_files: 'records:read',
  // Enrichment writes to the record, so it needs the write scope (and the backend checks the role may enrich).
  enrich_record: 'records:write',
};

/** Not in toolScopes: auth.ts checks the `agent_*` prefix instead of a per-tool entry. */
export const AGENT_SCOPE = 'agent:invoke';

/** What the protected-resource metadata advertises. Derived from toolScopes so a new tool's
 * scope is discoverable the moment it is added here, instead of drifting the way the old
 * hardcoded ['records:read'] did while five more scopes went live under it. */
export const ADVERTISED_SCOPES = [...new Set(Object.values(toolScopes)), AGENT_SCOPE];
