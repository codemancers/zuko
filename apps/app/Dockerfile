# Next.js app image. Copy-only: `nx build @zuko/app` runs first, on the host or in the build
# job, with NEXT_PUBLIC_BACKEND_URL and ZUKO_AGENT_ORIGIN set (both are baked in at build time;
# apps/app/.build.env sets them).
#
#   docker build -f apps/app/Dockerfile apps/app      # context = apps/app
#
# Does NOT contain the eve agent. Standalone's server.js embeds the Next config and never runs
# withEve's production hook, so nothing here starts the agent: it is its own Deployment
# (apps/harness/Dockerfile) and /eve/v1/* is rewritten to it (see next.config.js).
FROM node:24-bookworm-slim

ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

# `output: 'standalone'` is rooted at the workspace root, so server.js lands at
# apps/app/server.js. static/ and public/ are not part of that tree.
COPY --chown=node:node .next/standalone ./
COPY --chown=node:node .next/static ./apps/app/.next/static
COPY --chown=node:node public ./apps/app/public

USER node
WORKDIR /app/apps/app
EXPOSE 3000
ENV PORT=3000 HOSTNAME=0.0.0.0
# Plain node: no pnpm or corepack at runtime.
CMD ["node", "server.js"]
