insert into growth_integrations_private.connections (owner_id, connection_id, provider, revision, stage)
values ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','analytics',1,'disconnected'),
       ('10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','analytics',1,'disconnected');

insert into growth_integrations_private.asset_grants (owner_id, connection_id, asset_key, asset_kind, granted_revision, permissions)
select owner_id, connection_id, 'properties/shared', 'property', 1, array['analytics.report']
from growth_integrations_private.connections;

insert into growth_integrations_private.credential_envelopes
  (owner_id, connection_id, credential_ref, credential_revision, key_id, envelope)
values ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
        '30000000-0000-4000-8000-000000000001',1,'fixture-key',decode(:'envelope','hex'));

do $$
begin
  if (select count(*) from growth_integrations_private.asset_grants where asset_key='properties/shared') <> 2 then
    raise exception 'shared asset IDs were not isolated';
  end if;
  begin
    insert into growth_integrations_private.asset_grants values
      ('10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','foreign','property',1,array['analytics.report']);
    raise exception 'foreign parent was accepted';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into growth_integrations_private.asset_grants
      select * from growth_integrations_private.asset_grants limit 1;
    raise exception 'duplicate scoped grant was accepted';
  exception when unique_violation then null;
  end;
  begin
    insert into growth_integrations_private.revocation_jobs
      (owner_id, connection_id, disconnected_revision, state)
    values ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',2,'running');
    raise exception 'an unleased, unreferenced running revocation was accepted';
  exception when check_violation then null;
  end;
  if exists (select from pg_class c join pg_namespace n on n.oid=c.relnamespace
             where n.nspname='growth_integrations_private' and c.relkind='r' and not c.relrowsecurity) then
    raise exception 'RLS missing';
  end if;
end $$;

set role authenticated;
do $$
begin
  begin
    perform 1 from growth_integrations_private.connections;
    raise exception 'authenticated role can read private connections';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Test-only policies. These are never included in the proposed migration.
create role track_b_fixture_reader nologin;
grant usage on schema growth_integrations_private to track_b_fixture_reader;
grant select on growth_integrations_private.connections, growth_integrations_private.asset_grants to track_b_fixture_reader;
grant update (revision) on growth_integrations_private.connections to track_b_fixture_reader;
create policy fixture_connection on growth_integrations_private.connections to track_b_fixture_reader
using (owner_id='10000000-0000-4000-8000-000000000001') with check (owner_id='10000000-0000-4000-8000-000000000001');
create policy fixture_asset on growth_integrations_private.asset_grants for select to track_b_fixture_reader
using (owner_id='10000000-0000-4000-8000-000000000001');

create role track_b_fixture_vault nologin;
grant usage on schema growth_integrations_private to track_b_fixture_vault;
grant select on growth_integrations_private.credential_envelopes to track_b_fixture_vault;
create policy fixture_vault on growth_integrations_private.credential_envelopes for select to track_b_fixture_vault
using (owner_id='10000000-0000-4000-8000-000000000001');

set role track_b_fixture_reader;
do $$
declare changed integer;
begin
  if (select count(*) from growth_integrations_private.connections) <> 1
    or (select count(*) from growth_integrations_private.asset_grants where asset_key='properties/shared') <> 1 then
    raise exception 'fixture restricted role crossed tenant boundaries';
  end if;
  update growth_integrations_private.connections set revision=revision+1
    where owner_id='10000000-0000-4000-8000-000000000002';
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'restricted role updated foreign tenant'; end if;
  begin
    perform 1 from growth_integrations_private.credential_envelopes;
    raise exception 'fixture reader obtained vault authority';
  exception when insufficient_privilege then null;
  end;
end $$;
begin;
update growth_integrations_private.connections set revision=999;
rollback;
do $$
begin
  if (select revision from growth_integrations_private.connections) <> 1 then
    raise exception 'revision rollback failed';
  end if;
end $$;
reset role;
