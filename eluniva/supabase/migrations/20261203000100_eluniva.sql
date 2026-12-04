begin;

create table public.weekly_plans (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  time_zone text not null check (char_length(time_zone) between 1 and 100),
  revision integer not null check (revision > 0),
  days jsonb not null check (jsonb_typeof(days) = 'array' and jsonb_array_length(days) = 7),
  status text not null default 'draft' check (status in ('draft','active','superseded')),
  created_at timestamptz not null default now(),
  unique (owner_id, week_start, revision)
);
create unique index weekly_plans_one_active on public.weekly_plans (owner_id, week_start)
  where status = 'active';
create index weekly_plans_by_owner_date on public.weekly_plans(owner_id, week_start desc);

create table public.workout_logs (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  local_date date not null,
  workout_name text not null check (char_length(btrim(workout_name)) between 1 and 120),
  outcome text not null check (outcome in ('completed','modified','skipped','recovery_chosen','stopped')),
  load_kg numeric(7,2) check (load_kg between 0 and 500),
  exercises jsonb not null default '[]'::jsonb check (
    jsonb_typeof(exercises) = 'array' and jsonb_array_length(exercises) <= 50
    and not jsonb_path_exists(exercises, '$[*] ? (@.type() != "object")')
  ),
  created_at timestamptz not null default now()
);

create table public.meal_logs (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  local_date date not null,
  meal_name text not null check (char_length(btrim(meal_name)) between 1 and 120),
  portion text check (char_length(portion) <= 100),
  calories numeric(8,2) check (calories between 0 and 20000),
  protein_g numeric(7,2) check (protein_g between 0 and 1000),
  carbs_g numeric(7,2) check (carbs_g between 0 and 1000),
  fat_g numeric(7,2) check (fat_g between 0 and 1000),
  fibre_g numeric(7,2) check (fibre_g between 0 and 500),
  created_at timestamptz not null default now()
);

create table public.workout_templates (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  exercises jsonb not null check (
    jsonb_typeof(exercises) = 'array' and jsonb_array_length(exercises) between 1 and 50 and
    not jsonb_path_exists(exercises, '$[*] ? (@.type() != "string" || @ == "")')
  ),
  created_at timestamptz not null default now()
);
create index workout_templates_by_owner on public.workout_templates(owner_id);

create table public.scheduled_workouts (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  local_date date not null,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  exercises jsonb not null check (
    jsonb_typeof(exercises) = 'array' and jsonb_array_length(exercises) between 1 and 50 and
    not jsonb_path_exists(exercises, '$[*] ? (@.type() != "string" || @ == "")')
  ),
  template_id uuid not null,
  created_at timestamptz not null default now(),
  unique(owner_id,local_date)
);

create table public.steps_logs (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  local_date date not null,
  steps integer not null check (steps between 0 and 100000),
  created_at timestamptz not null default now(),
  unique(owner_id, local_date)
);

create index workout_logs_by_owner_date on public.workout_logs(owner_id, local_date desc);
create index meal_logs_by_owner_date on public.meal_logs(owner_id, local_date desc);

revoke all on public.weekly_plans, public.workout_logs, public.meal_logs, public.steps_logs, public.workout_templates, public.scheduled_workouts from public, anon, authenticated;
grant select on public.weekly_plans, public.workout_logs, public.meal_logs, public.steps_logs, public.workout_templates, public.scheduled_workouts to authenticated;
grant insert (id,owner_id,week_start,time_zone,revision,days), update (days,time_zone), delete on public.weekly_plans to authenticated;
grant insert (id,owner_id,local_date,workout_name,outcome,load_kg,exercises), update (workout_name,outcome,load_kg,exercises), delete on public.workout_logs to authenticated;
grant insert (id,owner_id,local_date,meal_name,portion,calories,protein_g,carbs_g,fat_g,fibre_g), update (meal_name,portion,calories,protein_g,carbs_g,fat_g,fibre_g), delete on public.meal_logs to authenticated;
grant insert (id,owner_id,name,exercises), update (name,exercises), delete on public.workout_templates to authenticated;
grant insert (id,owner_id,local_date,steps), update (steps), delete on public.steps_logs to authenticated;

grant insert (id,owner_id,local_date,name,exercises,template_id) on public.scheduled_workouts to authenticated;
alter table public.scheduled_workouts enable row level security;
create policy schedule_read_own on public.scheduled_workouts for select to authenticated using (owner_id = (select auth.uid()));
create policy schedule_insert_own on public.scheduled_workouts for insert to authenticated with check (
  owner_id = (select auth.uid()) and exists(
    select 1 from public.workout_templates t where t.id=template_id and t.owner_id=(select auth.uid())
      and t.name=scheduled_workouts.name and t.exercises=scheduled_workouts.exercises
  ) and not exists(
    select 1 from public.workout_logs l where l.owner_id=(select auth.uid()) and l.local_date=scheduled_workouts.local_date
  )
);
alter table public.weekly_plans enable row level security;
create policy plans_read_own on public.weekly_plans for select to authenticated using (owner_id = (select auth.uid()));
create policy plans_insert_own_draft on public.weekly_plans for insert to authenticated with check (owner_id = (select auth.uid()) and status = 'draft');
create policy plans_edit_own_draft on public.weekly_plans for update to authenticated using (owner_id = (select auth.uid()) and status = 'draft') with check (owner_id = (select auth.uid()) and status = 'draft');
create policy plans_delete_own_draft on public.weekly_plans for delete to authenticated using (owner_id = (select auth.uid()) and status = 'draft');

do $$
declare rel text;
begin
  foreach rel in array array['workout_logs','meal_logs','steps_logs','workout_templates'] loop
    execute format('alter table public.%I enable row level security', rel);
    execute format('create policy owner_select on public.%I for select to authenticated using (owner_id = (select auth.uid()))', rel);
    execute format('create policy owner_insert on public.%I for insert to authenticated with check (owner_id = (select auth.uid()))', rel);
    execute format('create policy owner_update on public.%I for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', rel);
    execute format('create policy owner_delete on public.%I for delete to authenticated using (owner_id = (select auth.uid()))', rel);
  end loop;
end $$;

-- A safety stop is not editable. A present stop blocks later exercise records on the same date.
create function public.guard_workout_safety()
returns trigger language plpgsql
set search_path=''
as $$
begin
  if tg_op='UPDATE' and old.outcome='stopped' then
    raise exception 'A safety stop is immutable' using errcode='23514';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.owner_id::text || ':' || new.local_date::text, 1));
  if new.outcome <> 'stopped' and exists (
    select 1 from public.workout_logs l where l.owner_id=new.owner_id and l.local_date=new.local_date and l.outcome='stopped'
  ) then
    raise exception 'This date has a safety stop' using errcode='23514';
  end if;
  return new;
end $$;
revoke all on function public.guard_workout_safety() from public, anon, authenticated;
create trigger workout_safety_guard before insert or update on public.workout_logs
for each row execute function public.guard_workout_safety();

create function public.activate_weekly_plan(p_plan_id uuid)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  target public.weekly_plans%rowtype;
begin
  if caller is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(caller::text, 0));
  select * into target from public.weekly_plans where id = p_plan_id and owner_id = caller for update;
  if not found then raise exception 'Plan unavailable' using errcode = '42501'; end if;
  if target.status = 'active' then return target.id; end if;
  if target.status <> 'draft' or exists (
    select 1 from public.weekly_plans p where p.owner_id = caller and p.week_start = target.week_start
      and p.status in ('active','superseded') and p.revision >= target.revision
  ) then raise exception 'Plan revision is stale' using errcode = '23514'; end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = target.time_zone) or exists (
    select 1 from pg_catalog.generate_series(0,6) i(n) where
      (select count(*) from pg_catalog.jsonb_array_elements(target.days) day(element)
       where jsonb_typeof(day.element) = 'object' and coalesce(day.element->>'local_date',day.element->>'date') = (target.week_start + i.n)::text) <> 1
  ) then raise exception 'Plan requires a valid time zone and seven distinct local dates' using errcode = '23514'; end if;
  update public.weekly_plans set status = 'superseded'
    where owner_id = caller and week_start = target.week_start and status = 'active';
  update public.weekly_plans set status = 'active' where id = target.id and owner_id = caller;
  return target.id;
end $$;
revoke all on function public.activate_weekly_plan(uuid) from public, anon, authenticated;
grant execute on function public.activate_weekly_plan(uuid) to authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('private-exports','private-exports',false,5242880,array['application/json'])
on conflict (id) do nothing;
create policy elu_export_select on storage.objects for select to authenticated
using (bucket_id = 'private-exports' and (storage.foldername(name))[1] = (select auth.uid())::text and owner_id = (select auth.uid())::text);
create policy elu_export_insert on storage.objects for insert to authenticated
with check (bucket_id = 'private-exports' and (storage.foldername(name))[1] = (select auth.uid())::text and owner_id = (select auth.uid())::text);
create policy elu_export_delete on storage.objects for delete to authenticated
using (bucket_id = 'private-exports' and (storage.foldername(name))[1] = (select auth.uid())::text and owner_id = (select auth.uid())::text);

commit;
