#!/usr/bin/env bash
#
# Stages the Workflow schema migrator into the built output.
#
# WHY THIS EXISTS. `@workflow/world-postgres` is in `build.externalDependencies`
# (see agent/agent.ts), so eve traces it into `.output/server/node_modules`
# rather than bundling it -- but tracing keeps only what the RUNTIME imports.
# The migrator is not runtime code: `dist/cli.js`, its `dotenv` dependency and
# the whole of `src/drizzle/migrations` are pruned. Nothing in the image could
# then create or upgrade the schema the agent needs.
#
# So it is copied into the output eve already produces, and rides along inside
# the `.output` layer the image copies anyway. No new layer, no second install,
# and no second copy that could drift from the world the server loads -- the
# files come from the very package pnpm resolved.
#
# Derived content: regenerated on every build, never edited by hand. Runs from
# the `build` script in package.json, so `eve build` and this always agree.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
HARNESS="$ROOT/apps/harness"
TRACED="$HARNESS/.output/server/node_modules"
PKG='@workflow/world-postgres'

[[ -d "$TRACED/$PKG" ]] || {
  echo "error: $PKG was not traced into .output. Run eve build first." >&2
  exit 1
}

# Resolve through the symlink: pnpm puts a package's own dependencies beside it
# in the store, so `dotenv` is reachable from the real path and not from the
# `apps/harness/node_modules` link.
REAL="$(node -p "require('node:fs').realpathSync('$HARNESS/node_modules/$PKG')")"

# The migrator itself, and the SQL it applies. `dist/cli.js` reads the
# migrations at `../src/drizzle/migrations` relative to itself, so the layout
# has to be preserved rather than flattened.
install -m 644 "$REAL/dist/cli.js" "$TRACED/$PKG/dist/cli.js"
rm -rf "${TRACED:?}/$PKG/src"
mkdir -p "$TRACED/$PKG/src/drizzle"
cp -R "$REAL/src/drizzle/migrations" "$TRACED/$PKG/src/drizzle/migrations"

# drizzle's migrator is pruned for the same reason the CLI is: the runtime
# queries through drizzle but never migrates with it. The closure is two files
# -- node-postgres/migrator.js imports ../migrator.js, which imports only node
# builtins -- so this stages a few KB rather than the package's full size.
DRIZZLE="$(node -e "
  const { createRequire } = require('node:module');
  const path = require('node:path');
  const req = createRequire('$REAL/dist/cli.js');
  console.log(path.dirname(path.dirname(req.resolve('drizzle-orm/node-postgres'))));
")"
install -m 644 "$DRIZZLE/migrator.js" "$TRACED/drizzle-orm/migrator.js"
install -m 644 "$DRIZZLE/node-postgres/migrator.js" \
  "$TRACED/drizzle-orm/node-postgres/migrator.js"

# cli.js calls dotenv's `config()` before reading WORKFLOW_POSTGRES_URL. There
# is no .env in the image, so it is a no-op there -- but an unresolvable import
# is a crash, and stubbing it would be a lie about which code is running.
DOTENV="$(node -e "
  const { createRequire } = require('node:module');
  const path = require('node:path');
  const req = createRequire('$REAL/dist/cli.js');
  console.log(path.dirname(path.dirname(req.resolve('dotenv'))));
")"
rm -rf "${TRACED:?}/dotenv"
cp -R "$DOTENV" "$TRACED/dotenv"

echo "staged migrator into .output: $(du -sh "$TRACED/$PKG/src" | cut -f1) SQL," \
     "$(du -sh "$TRACED/dotenv" | cut -f1) dotenv, drizzle migrator"
