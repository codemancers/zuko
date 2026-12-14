import { defineAgent } from 'eve';
import { chatgpt } from 'eve/models/openai';

export default defineAgent({
  // The ChatGPT subscription, not the AI Gateway: `chatgpt()` signs requests with a login that
  // `codex app-server --stdio` reads from CODEX_HOME, so `codex` on PATH and a `codex login`
  // are runtime dependencies of every turn (see apps/harness/Dockerfile).
  // A bare native slug, not the Gateway's "openai/" form. The slug is not validated at build
  // time: the account decides per call, and a rejection is HTTP 400 "not supported when using
  // Codex with a ChatGPT account". Prove it with a real turn after any change.
  model: chatgpt('gpt-6-luna-fast'),
  reasoning: 'medium',
  limits: {
    sessionUsage: ({ window }) =>
      window.inputTokens - window.cacheReadTokens >= 250_000 ||
      window.outputTokens >= 30_000 ||
      (window.costUsd ?? 0) >= 5,
    sessionTimeoutMs: 14 * 24 * 60 * 60 * 1_000,
  },
  // Durable state in Postgres (WORKFLOW_POSTGRES_URL) instead of the local world on disk, which a
  // pod loses. External so eve traces it into .output rather than bundling it; the migrator is
  // staged back in by tools/stage-migrator.sh.
  experimental: { workflow: { world: '@workflow/world-postgres' } },
  build: { externalDependencies: ['@workflow/world-postgres'] },
});
