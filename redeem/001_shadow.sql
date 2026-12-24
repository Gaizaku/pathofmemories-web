begin;
create table if not exists public.pom_sources (
  source_id text primary key,
  attempted_at timestamptz not null,
  succeeded_at timestamptz,
  failures integer not null default 0,
  last_error text,
  last_count integer
);
create table if not exists public.pom_evidence (
  code text not null check (code ~ '^[A-Z0-9]{3,50}$'),
  source_id text not null references public.pom_sources,
  ref text not null,
  state text not null check (state in ('candidate','active','expired')),
  listed_at timestamptz not null,
  expires_at timestamptz,
  first_seen timestamptz not null,
  last_seen timestamptz not null,
  baseline boolean not null,
  primary key (code,source_id,ref)
);
alter table public.pom_sources enable row level security;
alter table public.pom_evidence enable row level security;
revoke all on public.pom_sources, public.pom_evidence from public, anon, authenticated;
grant select,insert,update on public.pom_sources, public.pom_evidence to service_role;

create or replace function public.pom_scan(source_id text, started timestamptz,
  rows_in jsonb, failure text)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  first_run boolean;
  last_attempt timestamptz;
begin
  -- Serialize per source and ignore late delivery from an older scan.
  perform pg_advisory_xact_lock(hashtext($1));
  select s.attempted_at, s.succeeded_at is null into last_attempt, first_run
    from public.pom_sources s where s.source_id=$1;
  if last_attempt >= started then return; end if;
  insert into public.pom_sources as s values
    ($1,started,case when failure is null then started end,
     case when failure is null then 0 else 1 end,failure,
     case when failure is null then jsonb_array_length(rows_in) end)
  on conflict on constraint pom_sources_pkey do update set
    attempted_at=started, succeeded_at=coalesce(excluded.succeeded_at,s.succeeded_at),
    failures=case when failure is null then 0 else s.failures+1 end,
    last_error=failure, last_count=coalesce(excluded.last_count,s.last_count);
  if failure is not null then return; end if;
  insert into public.pom_evidence
    (code,source_id,ref,state,listed_at,expires_at,first_seen,last_seen,baseline)
  select v.code,$1,v.ref,v.state,v.listed_at,v.expires_at,started,started,coalesce(first_run,true)
    from jsonb_to_recordset(rows_in) v(code text,ref text,state text,
      listed_at timestamptz,expires_at timestamptz)
  on conflict on constraint pom_evidence_pkey do update set
    state=excluded.state, last_seen=started, listed_at=excluded.listed_at,
    expires_at=excluded.expires_at;
end $$;
revoke all on function public.pom_scan(text,timestamptz,jsonb,text) from public,anon,authenticated;
grant execute on function public.pom_scan(text,timestamptz,jsonb,text) to service_role;
commit;
