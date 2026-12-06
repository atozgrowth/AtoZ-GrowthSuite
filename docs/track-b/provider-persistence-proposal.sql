-- Proposed migration for disposable review. This file is outside every deployment migration path.
begin;
create schema growth_integrations_private;
revoke all on schema growth_integrations_private from public, anon, authenticated, service_role;

create table growth_integrations_private.connections (
  owner_id uuid not null,
  connection_id uuid not null,
  provider text not null check (provider in ('googleAds','analytics','searchConsole','business')),
  provider_account_id text,
  revision bigint not null check (revision > 0),
  stage text not null check (stage in ('sign_in','exchanging','select_assets','connected','refreshing','reauthorize','disconnected')),
  billing_evidence text check (billing_evidence in ('customer_verified','nonbillable_verified')),
  scopes text[] not null default '{}',
  credential_ref uuid,
  expires_at timestamptz,
  primary key (owner_id, connection_id),
  unique (owner_id, provider),
  check (provider <> 'googleAds' or billing_evidence is distinct from 'nonbillable_verified'),
  check (stage <> 'connected' or (provider_account_id is not null and billing_evidence is not null and
    expires_at is not null and cardinality(scopes) > 0 and credential_ref is not null))
);

create table growth_integrations_private.credential_envelopes (
  owner_id uuid not null,
  connection_id uuid not null,
  credential_ref uuid not null,
  credential_revision bigint not null check (credential_revision > 0),
  key_id text not null,
  envelope bytea not null check (octet_length(envelope) between 1 and 32768),
  primary key (owner_id, connection_id, credential_ref),
  foreign key (owner_id, connection_id) references growth_integrations_private.connections (owner_id, connection_id)
);

alter table growth_integrations_private.connections
  add foreign key (owner_id, connection_id, credential_ref)
  references growth_integrations_private.credential_envelopes (owner_id, connection_id, credential_ref)
  deferrable initially deferred;

create table growth_integrations_private.oauth_attempts (
  owner_id uuid not null,
  connection_id uuid not null,
  connection_revision bigint not null check (connection_revision > 0),
  state_digest bytea not null unique check (octet_length(state_digest) = 32),
  client_context_digest bytea not null check (octet_length(client_context_digest) = 32),
  verifier_envelope bytea not null check (octet_length(verifier_envelope) between 1 and 4096),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  primary key (owner_id, connection_id),
  foreign key (owner_id, connection_id) references growth_integrations_private.connections (owner_id, connection_id)
);

create table growth_integrations_private.asset_grants (
  owner_id uuid not null,
  connection_id uuid not null,
  asset_key text not null check (length(asset_key) between 1 and 200),
  asset_kind text not null check (asset_kind in ('account','property','site','location')),
  granted_revision bigint not null check (granted_revision > 0),
  permissions text[] not null check (cardinality(permissions) between 1 and 19),
  primary key (owner_id, connection_id, asset_key),
  foreign key (owner_id, connection_id) references growth_integrations_private.connections (owner_id, connection_id)
);

-- Active claim is fenced by connection revision, with expiry for recovery.
create table growth_integrations_private.refresh_leases (
  owner_id uuid not null,
  connection_id uuid not null,
  connection_revision bigint not null check (connection_revision > 0),
  lease_id uuid not null unique,
  expires_at timestamptz not null,
  primary key (owner_id, connection_id),
  foreign key (owner_id, connection_id) references growth_integrations_private.connections (owner_id, connection_id)
);

-- The vault reference remains available to a dedicated revocation worker only.
create table growth_integrations_private.revocation_jobs (
  owner_id uuid not null,
  connection_id uuid not null,
  disconnected_revision bigint not null check (disconnected_revision > 0),
  credential_ref uuid,
  state text not null check (state in ('pending','running','confirmed','unconfirmed')),
  lease_id uuid,
  lease_expires_at timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 5),
  primary key (owner_id, connection_id, disconnected_revision),
  foreign key (owner_id, connection_id) references growth_integrations_private.connections (owner_id, connection_id),
  foreign key (owner_id, connection_id, credential_ref)
    references growth_integrations_private.credential_envelopes (owner_id, connection_id, credential_ref),
  check ((state in ('pending','running')) = (credential_ref is not null)),
  check ((state = 'running' and lease_id is not null and lease_expires_at is not null) or
         (state <> 'running' and lease_id is null and lease_expires_at is null))
);

create table growth_integrations_private.support_grants (
  owner_id uuid not null,
  request_id uuid not null,
  staff_id uuid,
  revision bigint not null check (revision > 0),
  area text not null check (area in ('setup','billing','permissions')),
  stage text not null check (stage in ('requested','authorized','revoked','completed')),
  expires_at timestamptz,
  primary key (owner_id, request_id),
  check ((stage = 'authorized' and staff_id is not null and expires_at is not null) or
         (stage <> 'authorized' and staff_id is null and expires_at is null))
);

create table growth_integrations_private.audit_events (
  owner_id uuid not null,
  subject_id uuid not null,
  revision bigint not null check (revision > 0),
  actor_id uuid not null,
  event text not null check (event in ('sign_in','exchanging','select_assets','connected','refreshing',
    'reauthorize','disconnected','revoked','revoke_unconfirmed','requested','authorized','completed')),
  occurred_at timestamptz not null default now(),
  primary key (owner_id, subject_id, revision)
);

alter table growth_integrations_private.connections enable row level security;
alter table growth_integrations_private.credential_envelopes enable row level security;
alter table growth_integrations_private.oauth_attempts enable row level security;
alter table growth_integrations_private.asset_grants enable row level security;
alter table growth_integrations_private.refresh_leases enable row level security;
alter table growth_integrations_private.revocation_jobs enable row level security;
alter table growth_integrations_private.support_grants enable row level security;
alter table growth_integrations_private.audit_events enable row level security;

revoke all privileges on all tables in schema growth_integrations_private from public, anon, authenticated, service_role;

-- Add scoped policies and worker privileges only against a separately verified role.
commit;
