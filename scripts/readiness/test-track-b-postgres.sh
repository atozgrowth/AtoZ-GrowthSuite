#!/usr/bin/env bash
# Explicitly local, disposable fixture. Never reads hosted database environment or connection strings.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
bin=${TRACK_B_PG_BIN:-/usr/lib/postgresql/16/bin}
for tool in initdb postgres pg_ctl; do
  if [[ ! -x "$bin/$tool" ]]; then
    printf 'BLOCKED: local disposable PostgreSQL requires %s/%s\n' "$bin" "$tool" >&2
    exit 77
  fi
done
client=${TRACK_B_PSQL_BIN:-$bin/psql}
if [[ ! -x "$client" ]]; then
  printf 'BLOCKED: local PostgreSQL client missing at %s\n' "$client" >&2
  exit 77
fi
if [[ $(id -u) == 0 ]]; then
  printf 'BLOCKED: run the disposable cluster as a non-root user\n' >&2
  exit 77
fi
umask 077
scratch=$(mktemp -d /tmp/track-b-postgres.XXXXXX)
cleanup() {
  if [[ -e "$scratch/data/postmaster.pid" ]]; then
    "$bin/pg_ctl" -D "$scratch/data" -m fast -w stop >/dev/null || return
  fi
  rm -rf -- "$scratch"
}
trap cleanup EXIT
init=("$bin/initdb" -D "$scratch/data" --auth-local=trust --auth-host=reject --no-locale)
if [[ -n ${TRACK_B_PG_SHARE:-} ]]; then init+=(-L "$TRACK_B_PG_SHARE"); fi
"${init[@]}" >/dev/null
start_cluster() {
  if ! "$bin/pg_ctl" -D "$scratch/data" -o "-c listen_addresses='' -c unix_socket_directories=$scratch -c unix_socket_permissions=0700 -p 54904 -c jit=off" -l "$scratch/server.log" -w start >/dev/null; then
    tail -n 12 "$scratch/server.log" >&2
    return 1
  fi
}
start_cluster
touch "$scratch/empty-pgpass" "$scratch/empty-services"
psql=(env -i PATH=/usr/bin:/bin LC_ALL=C PGPASSFILE="$scratch/empty-pgpass" PGSERVICEFILE="$scratch/empty-services" "$client" -X -w -v ON_ERROR_STOP=1 -h "$scratch" -p 54904 -U "$(id -un)" -d postgres)
"${psql[@]}" -q -c 'create role anon; create role authenticated; create role service_role; create schema track_b_existing_fixture; create table track_b_existing_fixture.sentinel (value int); insert into track_b_existing_fixture.sentinel values (42);'
"${psql[@]}" -q -f "$root/docs/track-b/provider-persistence-proposal.sql"
vault=(node --import tsx test/track-b-postgres-vault.mjs)
envelope=$(cd "$root/backend" && "${vault[@]}" seal)
"${psql[@]}" -q -v envelope="$envelope" -f "$root/scripts/readiness/track-b-postgres-assertions.sql"
claim="set role track_b_fixture_reader; update growth_integrations_private.connections set revision=revision+1 where owner_id='10000000-0000-4000-8000-000000000001' and revision=1 returning revision;"
"${psql[@]}" -qtAX -c "$claim" > "$scratch/first" &
first=$!
"${psql[@]}" -qtAX -c "$claim" > "$scratch/second"
wait "$first"
[[ $(cat "$scratch/first" "$scratch/second") == 2 ]]
"${psql[@]}" -q -f "$root/scripts/readiness/track-b-postgres-revocation.sql"
claim_lease="set role track_b_fixture_worker; insert into growth_integrations_private.refresh_leases (owner_id,connection_id,connection_revision,lease_id,expires_at) select owner_id,connection_id,revision,gen_random_uuid(),now()+interval '1 minute' from growth_integrations_private.connections where revision=2 and stage='connected' on conflict (owner_id,connection_id) do nothing returning connection_revision;"
"${psql[@]}" -qtAX -c "$claim_lease" > "$scratch/first-lease" &
first=$!
"${psql[@]}" -qtAX -c "$claim_lease" > "$scratch/second-lease"
wait "$first"
[[ $(cat "$scratch/first-lease" "$scratch/second-lease") == 2 ]]
"${psql[@]}" -q -f "$root/scripts/readiness/track-b-postgres-disconnect.sql"
"$bin/pg_ctl" -D "$scratch/data" -m fast -w stop >/dev/null
start_cluster
"${psql[@]}" -qtAX -c 'set role track_b_fixture_vault; select encode(envelope, $$hex$$) from growth_integrations_private.credential_envelopes;' |
  (cd "$root/backend" && "${vault[@]}" verify)
"${psql[@]}" -q -c 'begin; drop schema growth_integrations_private cascade; rollback;'
[[ $("${psql[@]}" -qtAX -c "select revision from growth_integrations_private.connections where owner_id='10000000-0000-4000-8000-000000000001'") == 3 ]]
"${psql[@]}" -q -c 'drop schema growth_integrations_private cascade;'
[[ $("${psql[@]}" -qtAX -c "select to_regnamespace('growth_integrations_private') is null") == t ]]
"${psql[@]}" -q -f "$root/docs/track-b/provider-persistence-proposal.sql"
[[ $("${psql[@]}" -qtAX -c 'select count(*) from growth_integrations_private.connections') == 0 ]]
[[ $("${psql[@]}" -qtAX -c 'select value from track_b_existing_fixture.sentinel') == 42 ]]
printf 'PASS: schema, restricted roles, scoped uniqueness, concurrent leases, fenced disconnect, rollback and encrypted reopen\n'
