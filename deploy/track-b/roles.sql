-- Run only in the newly created stage database using the cluster bootstrap identity.
begin;
do $$
begin
  if current_database() <> 'atoz_track_b_mvp' or session_user <> 'trackb-mvp-pg' then
    raise exception 'New Track B cluster bootstrap identity required';
  end if;
end $$;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create role track_b_migration nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
create role track_b_runtime login nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
revoke all on database atoz_track_b_mvp from public;
grant connect on database atoz_track_b_mvp to track_b_runtime;
grant create on database atoz_track_b_mvp to track_b_migration;
commit;
