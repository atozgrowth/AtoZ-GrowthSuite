#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/track-b-release-permissions.sh"
scratch=$(mktemp -d /tmp/track-b-permissions-test.XXXXXXXX)
trap 'rm -rf -- "$scratch"' EXIT
build=$scratch/build
umask 022
mkdir -p "$build"/{backend/{dist,node_modules},frontend/dist,deploy/track-b,docs/track-b}
for file in REVISION backend/package.json backend/dist/server.js frontend/dist/index.html docs/track-b/provider-persistence-proposal.sql; do
  printf '%s\n' "$file" > "$build/$file"
done
ln -s ../dist/server.js "$build/backend/node_modules/server"
tar -C "$build" -czf "$scratch/legacy.tar.gz" REVISION backend/package.json backend/dist backend/node_modules frontend/dist deploy/track-b docs/track-b/provider-persistence-proposal.sql
umask 077
mkdir "$scratch/legacy" "$scratch/fixed"
tar -xzf "$scratch/legacy.tar.gz" -C "$scratch/legacy" --no-same-owner --same-permissions
test "$(stat -c %a "$scratch/legacy/backend")" = 700
test "$(stat -c %a "$scratch/legacy/frontend")" = 700
track_b_install_app_parents "$scratch/legacy" /usr/bin/install
test "$(stat -c %a "$scratch/legacy/backend")" = 750
test "$(stat -c %a "$scratch/legacy/frontend")" = 750
track_b_write_release_archive "$build" "$scratch/fixed.tar.gz"
tar -xzf "$scratch/fixed.tar.gz" -C "$scratch/fixed" --no-same-owner --same-permissions
test "$(stat -c %a "$scratch/fixed/backend")" = 750
test "$(stat -c %a "$scratch/fixed/frontend")" = 750
test "$(stat -c %a "$scratch/fixed/backend/dist/server.js")" = 644
test "$(readlink "$scratch/fixed/backend/node_modules/server")" = ../dist/server.js
cmp "$build/backend/dist/server.js" "$scratch/fixed/backend/dist/server.js"
printf '%s\n' 'PASS: legacy umask 077 regression, explicit archive parents, scoped install correction and unchanged nested file/link'
