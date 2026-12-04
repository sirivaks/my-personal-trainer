-- Run only against a disposable, seeded local database: psql -v ON_ERROR_STOP=1 -f ...
-- PostgreSQL roles + the JWT subject claim, not an HTTP/GoTrue sign-in test.
begin;
set local role anon;
do $$
begin
  begin perform id from public.meal_logs; raise exception 'anon read unexpectedly allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.activate_weekly_plan('61111111-1111-4111-8111-111111111111');
    raise exception 'anon activation unexpectedly allowed';
  exception when insufficient_privilege then null; end;
end $$;

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
declare n integer;
begin
  if (select count(*) from public.steps_logs) <> 1 then raise exception 'own steps isolation failed'; end if;
  insert into public.meal_logs (id,local_date,meal_name,calories) values
    ('81111111-1111-4111-8111-111111111111','2026-12-07','Fixture A',0)
    on conflict (id) do nothing;
  insert into public.meal_logs (id,local_date,meal_name,calories) values
    ('81111111-1111-4111-8111-111111111111','2026-12-07','Fixture A',0)
    on conflict (id) do nothing;
  if (select count(*) from public.meal_logs) <> 1 then raise exception 'retry duplicated'; end if;
  insert into public.workout_templates(id,name,exercises) values
    ('91111111-1111-4111-8111-111111111111','Fixture routine','["chair_squat","band_row"]');
  begin
    update public.workout_templates set exercises = '[1]' where id = '91111111-1111-4111-8111-111111111111';
    raise exception 'workout template accepted wrong shape';
  exception when check_violation then null; end;
  if not exists (select 1 from public.meal_logs where calories=0 and protein_g is null) then raise exception 'zero/null lost'; end if;
  begin
    insert into public.meal_logs (id,owner_id,local_date,meal_name) values
      ('83333333-3333-4333-8333-333333333333','22222222-2222-4222-8222-222222222222','2026-12-07','Not yours');
    raise exception 'wrong owner insert unexpectedly allowed';
  exception when insufficient_privilege then null; end;
  update public.steps_logs set steps = 1100 where id = '72222222-2222-4222-8222-222222222222';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'cross-account update allowed'; end if;
  begin
    update public.steps_logs set steps = -1 where id = '71111111-1111-4111-8111-111111111111';
    raise exception 'negative steps accepted';
  exception when check_violation then null; end;
  begin
    update public.meal_logs set owner_id = '22222222-2222-4222-8222-222222222222';
    raise exception 'owner reassignment unexpectedly allowed';
  exception when insufficient_privilege then null; end;
end $$;

do $$
begin
  insert into public.scheduled_workouts (id,local_date,name,exercises,template_id) values
    ('91111111-1111-4111-8111-111111111112','2027-01-05','Fixture routine','["chair_squat","band_row"]','91111111-1111-4111-8111-111111111111');
  begin
    update public.scheduled_workouts set name='Rewritten';
    raise exception 'scheduled snapshot unexpectedly editable';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.scheduled_workouts (id,local_date,name,exercises,template_id) values
      ('91111111-1111-4111-8111-111111111113','2027-01-06','Wrong snapshot','["chair_squat"]','91111111-1111-4111-8111-111111111111');
    raise exception 'scheduled snapshot did not match template';
  exception when insufficient_privilege then null; end;
  update public.workout_templates set name='Fixture revised';
  delete from public.workout_templates where id='91111111-1111-4111-8111-111111111111';
  if not exists(select 1 from public.scheduled_workouts where name='Fixture routine') then
    raise exception 'scheduled copy changed after template correction or deletion';
  end if;
  insert into public.workout_templates(id,name,exercises) values
    ('91111111-1111-4111-8111-111111111119','Fixture second routine','["chair_squat"]');
  insert into public.workout_logs (id,local_date,workout_name,outcome) values
    ('91211111-1111-4111-8111-111111111111','2027-01-05','Fixture routine','stopped');
  begin
    update public.workout_logs set outcome='completed' where id='91211111-1111-4111-8111-111111111111';
    raise exception 'recorded stop unexpectedly edited';
  exception when check_violation then null; end;
  begin
    insert into public.workout_logs (id,local_date,workout_name,outcome) values
      ('91211111-1111-4111-8111-111111111112','2027-01-05','Fixture revised','completed');
    raise exception 'new completion after stop unexpectedly written';
  exception when check_violation then null; end;
end $$;

do $$
declare owner_days jsonb;
begin
  select jsonb_agg(jsonb_build_object('date', ('2027-01-04'::date + n)::text) order by n)
    into owner_days from generate_series(0,6) g(n);
  insert into public.weekly_plans (id,week_start,time_zone,revision,days) values
    ('61111111-1111-4111-8111-111111111111','2027-01-04','Asia/Kolkata',1,owner_days),
    ('61111111-1111-4111-8111-111111111112','2027-01-04','Asia/Kolkata',2,owner_days),
    ('61111111-1111-4111-8111-111111111113','2027-01-04','Asia/Kolkata',3,'[{},{},{},{},{},{},{}]'),
    ('61111111-1111-4111-8111-111111111114','2027-01-11','Asia/Kolkata',1,
      '[{"date":"2027-01-11"},{"date":"2027-01-12"},{"date":"2027-01-13"},{"date":"2027-01-14"},{"date":"2027-01-15"},{"date":"2027-01-16"},{"date":"2027-01-17"}]');
  begin
    update public.weekly_plans set status='active' where id = '61111111-1111-4111-8111-111111111111';
    raise exception 'direct plan activation unexpectedly allowed';
  exception when insufficient_privilege then null; end;
  perform public.activate_weekly_plan('61111111-1111-4111-8111-111111111111');
  perform public.activate_weekly_plan('61111111-1111-4111-8111-111111111111');
  perform public.activate_weekly_plan('61111111-1111-4111-8111-111111111112');
  begin perform public.activate_weekly_plan('61111111-1111-4111-8111-111111111113');
    raise exception 'invalid coverage activated';
  exception when check_violation then null; end;
  perform public.activate_weekly_plan('61111111-1111-4111-8111-111111111114');
  if (select count(*) from public.weekly_plans where status='active' and week_start >= '2027-01-04') <> 2 or
     (select status from public.weekly_plans where id='61111111-1111-4111-8111-111111111111') <> 'superseded' or
     (select status from public.weekly_plans where id='61111111-1111-4111-8111-111111111112') <> 'active' then
    raise exception 'revision activation/reconciliation failed';
  end if;
  begin perform public.activate_weekly_plan('61111111-1111-4111-8111-111111111111');
    raise exception 'old revision reactivated';
  exception when check_violation then null; end;
end $$;

insert into storage.objects (bucket_id,name,owner_id) values
 ('private-exports','11111111-1111-4111-8111-111111111111/fixture.json','11111111-1111-4111-8111-111111111111');
do $$
begin
  begin
    insert into storage.objects (bucket_id,name,owner_id) values
     ('private-exports','22222222-2222-4222-8222-222222222222/fixture.json','11111111-1111-4111-8111-111111111111');
    raise exception 'other storage folder unexpectedly writable';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$
declare n integer;
begin
  if (select count(*) from public.steps_logs) <> 1 or exists(select 1 from public.meal_logs)
    or exists(select 1 from public.weekly_plans where week_start >= '2027-01-04') or exists(select 1 from public.workout_templates) or exists(select 1 from public.scheduled_workouts) then raise exception 'account B isolation failed'; end if;
  if exists(select 1 from storage.objects where bucket_id='private-exports') then raise exception 'account B storage disclosure'; end if;
  begin perform public.activate_weekly_plan('61111111-1111-4111-8111-111111111112');
    raise exception 'cross-account activation unexpectedly allowed';
  exception when insufficient_privilege then null; end;
  delete from public.meal_logs where id='81111111-1111-4111-8111-111111111111';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'cross-account delete allowed'; end if;
end $$;
rollback;
