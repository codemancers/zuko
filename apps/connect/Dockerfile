# Copy-only Kosha image. Nothing is installed here: the `stage` nx target (a
# dependency of `nx docker:build @zuko/connect`) runs `pnpm deploy --prod` into
# ./stage, and the build context is this directory, as for the other apps.
#
#   pnpm nx docker:build @zuko/connect
FROM node:22-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --chown=node:node stage /app

ENV NODE_ENV=production
ENV PATH="/app/node_modules/.bin:$PATH"

USER node
EXPOSE 3333

# Migrations run on every start; `kosha migrate deploy` is idempotent. That makes a rollback
# a forward-only affair, the same as the backend's.
CMD ["sh", "-c", "kosha migrate deploy && exec kosha start"]
