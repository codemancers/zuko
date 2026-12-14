//@ts-check

const { PHASE_DEVELOPMENT_SERVER } = require('next/constants');

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Keep the development overlay from covering account controls in the sidebar.
  devIndicators: false,
  serverExternalPackages: ['workflow', '@workflow/world-postgres'],
  // Self-contained server bundle (apps/app/.next/standalone), so the image copies build output
  // instead of shipping the workspace and node_modules. Only used by `next build`.
  output: 'standalone',
};

const pageExtensions = ['js', 'jsx', 'ts', 'tsx'];

/**
 * Dev-only pages are named `page.dev.tsx` (e.g. /design-system). The `dev.tsx`
 * extension is only registered for `next dev`, so `next build` never sees them
 * as routes: they are not compiled, not bundled, and 404 in production.
 *
 * @param {string} phase
 * @returns {import('next').NextConfig}
 */
const zukoConfig = (phase) => ({
  ...nextConfig,
  pageExtensions:
    phase === PHASE_DEVELOPMENT_SERVER ? ['dev.tsx', ...pageExtensions] : pageExtensions,
});

module.exports = async (phase, context) => {
  // Production image: the agent is its own Deployment, so proxy /eve/v1/* to it instead of
  // starting it. The standalone server.js embeds this config and never runs withEve's
  // production hook, and rewrites are baked into .next/routes-manifest.json at build time:
  // changing ZUKO_AGENT_ORIGIN needs a rebuild, not a restart. withEve's own
  // EVE_NEXT_PRODUCTION_ORIGIN is not used because it appends /_eve_internal/eve, which a
  // standalone `eve start` server does not serve. /.well-known/workflow/ is deliberately not
  // proxied: the Postgres world delivers jobs to the agent itself.
  const agentOrigin = process.env.ZUKO_AGENT_ORIGIN;
  if (agentOrigin && phase !== PHASE_DEVELOPMENT_SERVER) {
    return {
      ...zukoConfig(phase),
      async rewrites() {
        return {
          beforeFiles: [
            {
              source: '/eve/v1/:path+',
              destination: `${new URL(agentOrigin).origin}/eve/v1/:path+`,
            },
          ],
          afterFiles: [],
          fallback: [],
        };
      },
    };
  }
  const { withEve } = await import('eve/next');
  return withEve(zukoConfig, { eveRoot: '../harness' })(phase, context);
};
