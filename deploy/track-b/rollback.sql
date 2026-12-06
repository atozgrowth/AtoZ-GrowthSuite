-- Stops application access while preserving synthetic data and audit for review.
begin;
do $$
begin
  if current_database() <> 'atoz_track_b_mvp' or session_user <> 'trackb-mvp-pg' then
    raise exception 'Track B stage bootstrap identity required';
  end if;
end $$;
alter role track_b_runtime nologin;
revoke connect on database atoz_track_b_mvp from track_b_runtime;
commit;
