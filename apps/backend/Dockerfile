# The NestJS backend as a copy-only image. `nx build` runs first (on the host or in the build
# job), so nothing here compiles:
#
#   pnpm nx run-many -t build prune -p @zuko/backend    # emits apps/backend/dist
#   docker build -f apps/backend/Dockerfile apps/backend  # context = apps/backend
#
# dist/ holds main.js (Prisma client bundled in), the Workflow bundles under dist/workflows, a
# pruned package.json + lockfile, and the workspace libs under workspace_modules. Only
# production dependencies are installed; `prisma` is one of them on purpose, because the
# Deployment's init container runs `prisma migrate deploy` from this same image.
FROM node:24-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && npm install --global pnpm@10.17.1

ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000

WORKDIR /app
COPY --chown=node:node dist .
# Migrations and the config that points the CLI at them. Not part of dist: the bundle never
# reads them, only the init container does.
COPY --chown=node:node prisma ./prisma
COPY --chown=node:node prisma.config.ts ./prisma.config.ts

# --shamefully-hoist: dependencies webpack leaves external must be reachable from
# /app/node_modules, not only as nested deps of the workspace packages.
RUN pnpm install --prod --frozen-lockfile --shamefully-hoist \
  && chown -R node:node /app

# Files are written under FILES_DIR (apps/backend/src/files/storage.ts). The Deployment mounts
# a volume here; without one an upload is lost with the pod.
ENV FILES_DIR=/data/files
RUN mkdir -p /data/files && chown node:node /data/files

USER node
EXPOSE 3000
CMD ["node", "main.js"]
