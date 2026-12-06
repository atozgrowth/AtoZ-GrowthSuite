#!/usr/bin/env bash
# Disposable real PostgreSQL application acceptance. No TCP or ambient database config.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
pg_bin=${TRACK_B_PG_BIN:?Verified PostgreSQL binaries required}
pg_share=${TRACK_B_PG_SHARE:?Verified PostgreSQL share directory required}
client=${TRACK_B_PSQL_BIN:-/usr/lib/postgresql/16/bin/psql}
superuser=$(id -un)
[[ $(id -u) != 0 && $superuser =~ ^[a-zA-Z_][a-zA-Z0-9_-]*$ ]]
umask 077
scratch=$(mktemp -d /tmp/track-b-stage-test.XXXXXXXX)
cleanup() {
  if [[ -f $scratch/data/postmaster.pid ]]; then "$pg_bin/pg_ctl" -D "$scratch/data" -m fast -w stop >/dev/null || return; fi
  rm -rf -- "$scratch"
}
trap cleanup EXIT
"$pg_bin/initdb" -D "$scratch/data" -L "$pg_share" --auth=peer --no-locale >/dev/null
cat > "$scratch/data/pg_hba.conf" <<HBA
local all track_b_runtime peer map=track_b_test
local all all peer
HBA
printf 'track_b_test %s track_b_runtime\n' "$superuser" > "$scratch/data/pg_ident.conf"
"$pg_bin/pg_ctl" -D "$scratch/data" -o "-c listen_addresses='' -c unix_socket_directories=$scratch -c unix_socket_permissions=0700" -l "$scratch/server.log" -w start >/dev/null
psql=(env -i PATH=/usr/bin:/bin LC_ALL=C "$client" -X -w -v ON_ERROR_STOP=1 -h "$scratch" -U "$superuser")
"${psql[@]}" -d postgres -q -c 'create database atoz_track_b_mvp;'
"${psql[@]}" -d atoz_track_b_mvp -q \
  -c 'create role anon nologin; create role authenticated nologin; create role service_role nologin; create role track_b_runtime login nobypassrls; create role track_b_migration nologin; grant create on database atoz_track_b_mvp to track_b_migration;' \
  -c 'set role track_b_migration;' -f "$root/docs/track-b/provider-persistence-proposal.sql" \
  -f "$root/deploy/track-b/repository.sql"
cd "$root/backend"
TRACK_B_TEST_SOCKET="$scratch" node --import tsx --test src/track-b-stage/stage.test.ts
