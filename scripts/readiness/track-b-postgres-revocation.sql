-- Synthetic end-to-end transaction checks. The proposed migration installs no worker role.
update growth_integrations_private.connections
set stage='connected', provider_account_id='fixture-account', billing_evidence='customer_verified',
    scopes=array['analytics.readonly'], expires_at=now()+interval '1 hour',
    credential_ref='30000000-0000-4000-8000-000000000001'
where owner_id='10000000-0000-4000-8000-000000000001' and revision=2;

create role track_b_fixture_worker nologin;
grant usage on schema growth_integrations_private to track_b_fixture_worker;
grant select on growth_integrations_private.connections, growth_integrations_private.refresh_leases,
    growth_integrations_private.revocation_jobs to track_b_fixture_worker;
grant update (stage, revision, credential_ref) on growth_integrations_private.connections to track_b_fixture_worker;
grant insert, delete on growth_integrations_private.refresh_leases to track_b_fixture_worker;
grant insert on growth_integrations_private.revocation_jobs to track_b_fixture_worker;
grant update (state, credential_ref) on growth_integrations_private.revocation_jobs to track_b_fixture_worker;
create policy worker_connection on growth_integrations_private.connections to track_b_fixture_worker
using (owner_id='10000000-0000-4000-8000-000000000001') with check (owner_id='10000000-0000-4000-8000-000000000001');
create policy worker_lease on growth_integrations_private.refresh_leases to track_b_fixture_worker
using (owner_id='10000000-0000-4000-8000-000000000001') with check (owner_id='10000000-0000-4000-8000-000000000001');
create policy worker_job on growth_integrations_private.revocation_jobs to track_b_fixture_worker
using (owner_id='10000000-0000-4000-8000-000000000001') with check (owner_id='10000000-0000-4000-8000-000000000001');
