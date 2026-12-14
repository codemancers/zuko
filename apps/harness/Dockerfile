# The eve agent as a copy-only image. `nx build @zuko/harness` (eve build + tools/stage-migrator.sh)
# runs first and emits a self-contained Nitro bundle under .output that needs no install:
#
#   docker build -f apps/harness/Dockerfile apps/harness     # context = apps/harness
#
# Debian-based, not Alpine: the Codex CLI ships a prebuilt glibc binary.
FROM node:24-bookworm-slim

ENV NODE_ENV=production

# The Codex CLI is the agent's MODEL credential (`chatgpt()` in agent/agent.ts spawns
# `codex app-server --stdio`): without it, or without a login, every turn fails while the pod
# stays Ready. Pinned so a rebuild cannot move to an untested protocol. `codex --version` fails
# the build if the platform-native package did not resolve (npm skips a missing optional
# dependency silently otherwise).
RUN npm install --global @openai/codex@0.149.1 && codex --version

WORKDIR /app
COPY --chown=node:node .output ./.output

# Fail HERE if the Workflow schema migrator was not staged (tools/stage-migrator.sh, part of
# `pnpm build`); the pod's init container runs it before the agent starts.
RUN test -f .output/server/node_modules/@workflow/world-postgres/dist/cli.js

# Codex reads and rewrites its login here on every refresh: mount a persistent volume at this
# path and run exactly ONE replica (refresh tokens are single use). /app/.eve is eve's scratch
# dir and must be writable by `node`.
ENV CODEX_HOME=/data/codex-home
RUN mkdir -p /data/codex-home /app/.eve && chown node:node /data/codex-home /app/.eve

# node:*-slim ships no CA bundle (/etc/ssl/certs does not exist). Node carries its own roots, so
# HTTPS from the agent works regardless, but the Codex CLI is Rust and reads the system store:
# `codex login --device-auth` and `codex app-server`'s token refresh both fail with "error
# sending request" until this is installed. Last on purpose, so the layers above (the 300MB
# Codex install and the bundle) stay cached and a rebuild pushes only this one.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && test -s /etc/ssl/certs/ca-certificates.crt

USER node
# Loopback by default; the manifest overrides HOST=0.0.0.0 so the Service can reach it. There is
# no public ingress, a NetworkPolicy limits callers, and eve's route auth gates everything but
# /eve/v1/health.
ENV PORT=4274 HOST=127.0.0.1
EXPOSE 4274
CMD ["node", ".output/server/index.mjs"]
