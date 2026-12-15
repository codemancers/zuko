import { OpenUIApiError, ToolExecutionError } from '@openuidev/server';

/**
 * Where a refusal is fixed, by OpenUI's own `code` rather than the status: every
 * billing refusal is a 429, so the status alone sends the reader to the wrong page.
 * OpenUI's message already says which limit was hit and when it resets, so it is
 * passed through as it is and this only adds where to go.
 */
const WHERE = {
  limit_exceeded: 'https://console.thesys.dev/limits',
  promotion_blocked: 'https://console.thesys.dev/credits',
  insufficient_balance: 'https://console.thesys.dev/credits',
  org_blocked: 'https://console.thesys.dev/credits',
  org_inactive: 'https://console.thesys.dev/credits',
  enrollment_incomplete: 'https://console.thesys.dev/credits',
  invalid_api_key: 'https://console.thesys.dev/keys',
  authentication_error: 'https://console.thesys.dev/keys',
  permission_error: 'https://console.thesys.dev/keys',
  byok_key_rejected: 'https://console.thesys.dev/byok',
  byok_access_denied: 'https://console.thesys.dev/byok',
  byok_no_credit: 'https://console.thesys.dev/byok',
} satisfies Record<string, string>;

export type Failure = { error: { code: string; message: string; fix?: string } };

/** The body and status for a failed report call, in the shape the renderer reads. */
export function failed(failure: unknown, fallback: string): { body: Failure; status: number } {
  const known = failure instanceof OpenUIApiError || failure instanceof ToolExecutionError;
  const code = known ? failure.code : 'internal_error';
  return {
    body: {
      error: {
        code,
        message: failure instanceof Error ? failure.message : fallback,
        ...(code in WHERE ? { fix: WHERE[code as keyof typeof WHERE] } : {}),
      },
    },
    status: known ? (failure.status ?? 502) : 502,
  };
}
