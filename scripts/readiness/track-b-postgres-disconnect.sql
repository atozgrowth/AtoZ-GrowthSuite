set role track_b_fixture_worker;
begin;

-- Lock the current connection, detach its credential and write the revocation job atomically.
with prior as (
  select owner_id,connection_id,revision,credential_ref
  from growth_integrations_private.connections where revision=2 and stage='connected' for update
), detached as (
  update growth_integrations_private.connections c
  set stage='disconnected', revision=c.revision+1, credential_ref=null
  from prior p where c.owner_id=p.owner_id and c.connection_id=p.connection_id and c.revision=p.revision
  returning c.owner_id,c.connection_id,c.revision,p.credential_ref
)
insert into growth_integrations_private.revocation_jobs
  (owner_id,connection_id,disconnected_revision,credential_ref,state)
select owner_id,connection_id,revision,credential_ref,'pending' from detached;

delete from growth_integrations_private.refresh_leases where connection_revision=2;

do $$
declare changed integer;
begin
  update growth_integrations_private.connections c set stage='connected'
  where c.revision=2 and exists (
    select 1 from growth_integrations_private.refresh_leases l
    where l.owner_id=c.owner_id and l.connection_id=c.connection_id and l.connection_revision=c.revision
      and l.expires_at>now()
  );
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'stale refresh overwritten disconnected connection'; end if;
  if not exists (select from growth_integrations_private.connections
                 where stage='disconnected' and revision=3 and credential_ref is null)
    or not exists (select from growth_integrations_private.revocation_jobs
                   where state='pending' and disconnected_revision=3 and credential_ref is not null) then
    raise exception 'disconnect and outbox write were not consistent';
  end if;
  update growth_integrations_private.revocation_jobs set state='unconfirmed', credential_ref=null where disconnected_revision=3;
end $$;

commit;
reset role;
