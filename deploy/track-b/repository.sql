-- Run after the reviewed proposal in the dedicated synthetic database only.
begin;
do $$
begin
  if current_database() <> 'atoz_track_b_mvp' then
    raise exception 'Track B staging database required';
  end if;
end $$;

alter table growth_integrations_private.connections
  drop constraint connections_provider_check,
  add check (provider in ('seo','googleAds','analytics','searchConsole','business'));
alter table growth_integrations_private.asset_grants
  drop constraint asset_grants_asset_kind_check,
  add check (asset_kind in ('account','property','site','location','website','googleAccount',
    'analyticsAccount','analyticsProperty','searchSite','businessAccount','businessLocation','adsCustomer'));

grant usage on schema growth_integrations_private to track_b_runtime;
grant select, insert on growth_integrations_private.credential_envelopes to track_b_runtime;
grant select, insert on growth_integrations_private.connections to track_b_runtime;
grant update (stage, revision, expires_at, credential_ref) on growth_integrations_private.connections to track_b_runtime;
grant select, insert on growth_integrations_private.asset_grants to track_b_runtime;
grant update (granted_revision) on growth_integrations_private.asset_grants to track_b_runtime;
grant select, insert, update, delete on growth_integrations_private.refresh_leases to track_b_runtime;
grant insert on growth_integrations_private.audit_events to track_b_runtime;

do $$
declare relation_name text;
begin
  foreach relation_name in array array['connections','credential_envelopes','asset_grants','refresh_leases','audit_events']
  loop
    execute format('create policy stage_owner on growth_integrations_private.%I to track_b_runtime
      using (owner_id = nullif(current_setting(''track_b.owner'', true), '''')::uuid)
      with check (owner_id = nullif(current_setting(''track_b.owner'', true), '''')::uuid)', relation_name);
  end loop;
end $$;
commit;
